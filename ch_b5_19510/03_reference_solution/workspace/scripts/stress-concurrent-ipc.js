#!/usr/bin/env node
'use strict';

/**
 * 并发 IPC 压测夹具（开发者复现用）。
 *
 * 启动真实 Electron 应用（隔离 userData），打开详情窗，对非归档种子工单
 * 依次发起“保存编辑 -> 25ms 后触发定时归档”，输出每次调用的 IPC 回执与
 * 落盘结果。初始缺陷版本会稳定出现 SQLITE_BUSY 与旧快照覆盖；修复后应
 * 全部成功且版本号递增。
 *
 * 用法：
 *   npm run stress:ipc
 *   node scripts/stress-concurrent-ipc.js --rounds 2
 */

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const root = path.resolve(__dirname, '..');
const electronBin = require(path.join(root, 'node_modules', 'electron'));

function parseArgs(argv) {
  const args = { rounds: 1, keep: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--rounds' && argv[i + 1]) args.rounds = Math.max(1, Number(argv[++i]) || 1);
    else if (argv[i] === '--keep') args.keep = true;
  }
  return args;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (err) { reject(err); }
      });
    });
    req.on('error', reject);
    req.setTimeout(1500, () => req.destroy(new Error('timeout')));
  });
}

async function connectCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(new Error('CDP connect error')), { once: true });
  });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result || {});
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception ? res.exceptionDetails.exception.description : res.exceptionDetails.text);
    }
    return res.result ? res.result.value : undefined;
  };
  return { send, evaluate, close: () => { try { ws.close(); } catch (_e) {} } };
}

async function waitForTarget(port, predicate, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const targets = await httpJson(`http://127.0.0.1:${port}/json/list`);
      const found = targets.find(predicate);
      if (found) return found;
    } catch (_err) { /* retry */ }
    await sleep(120);
  }
  throw new Error('等待窗口超时');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticketdesk-stress-'));
  const port = await getFreePort();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  env.TICKET_DESK_ARCHIVE_TICK_MS = '0';

  let command = electronBin;
  let spawnArgs = [
    root,
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${port}`,
    '--disable-gpu'
  ];
  if (process.platform === 'linux') {
    const extra = ['--no-sandbox', '--disable-dev-shm-usage'];
    if (!process.env.DISPLAY) {
      let xvfb = null;
      for (const candidate of ['/usr/bin/xvfb-run', '/usr/local/bin/xvfb-run']) {
        if (fs.existsSync(candidate)) { xvfb = candidate; break; }
      }
      if (xvfb) {
        command = xvfb;
        spawnArgs = ['-a', electronBin, ...extra, ...spawnArgs];
      } else {
        spawnArgs = [...extra, '--ozone-platform=headless', ...spawnArgs];
      }
    } else {
      spawnArgs = [...extra, ...spawnArgs];
    }
  }

  const viaXvfb = command !== electronBin;
  const child = spawn(command, spawnArgs, { cwd: root, env, detached: viaXvfb, stdio: ['ignore', 'pipe', 'pipe'] });

  let stderr = '';
  child.stderr.on('data', (c) => { stderr += c.toString(); });

  try {
    const listTarget = await waitForTarget(port, (t) => t.type === 'page' && /list\.html/.test(t.url));
    const list = await connectCdp(listTarget.webSocketDebuggerUrl);
    await sleep(300);

    const report = [];
    for (let round = 0; round < args.rounds; round++) {
      for (const ticketId of ['T-2024-0002', 'T-2024-0003']) {
        const open = await list.evaluate(`window.ticketDesk.tickets.openDetail(${JSON.stringify(ticketId)})`);
        if (!open || !open.ok) {
          report.push({ round, ticketId, error: `openDetail failed: ${JSON.stringify(open)}` });
          continue;
        }
        const detailTarget = await waitForTarget(port, (t) => t.type === 'page' && /detail\.html/.test(t.url) && t.url.includes(ticketId));
        const detail = await connectCdp(detailTarget.webSocketDebuggerUrl);
        await sleep(250);
        const outcome = await detail.evaluate(`(async () => {
          const latest = await window.ticketDesk.tickets.get(${JSON.stringify(ticketId)});
          const expectedVersion = latest.ticket.version;
          const savePromise = window.ticketDesk.tickets.save(${JSON.stringify(ticketId)}, {
            title: latest.ticket.title + '（压测修改）'
          }, expectedVersion);
          await new Promise((r) => setTimeout(r, 25));
          const archivePromise = window.ticketDesk.archive.run(${JSON.stringify(ticketId)});
          const [save, archive] = await Promise.all([savePromise, archivePromise]);
          return { expectedVersion, save, archive };
        })()`);
        await sleep(200);
        const after = await detail.evaluate(`window.ticketDesk.tickets.get(${JSON.stringify(ticketId)})`);
        report.push({
          round,
          ticketId,
          expectedVersion: outcome.expectedVersion,
          saveOk: !!(outcome.save && outcome.save.ok),
          archiveOk: !!(outcome.archive && outcome.archive.ok),
          saveCode: outcome.save && outcome.save.code,
          finalVersion: after && after.ticket && after.ticket.version,
          finalStatus: after && after.ticket && after.ticket.status,
          finalTitle: after && after.ticket && after.ticket.title,
          titlePreserved: !!(after && after.ticket && String(after.ticket.title).includes('压测修改'))
        });
        await detail.evaluate('window.close()').catch(() => {});
        detail.close();
        await sleep(250);
      }
    }
    list.close();
    console.log(JSON.stringify({ userDataDir, report }, null, 2));
    const failed = report.filter((r) => !r.saveOk || !r.archiveOk || r.saveCode === 'SQLITE_BUSY' || !r.titlePreserved);
    if (failed.length > 0) {
      console.error(`[stress] 检出 ${failed.length} 条并发异常（初始缺陷复现）`);
      process.exitCode = 1;
    } else {
      console.log('[stress] 全部并发操作通过');
    }
  } finally {
    if (child.pid) {
      const pid = viaXvfb ? -child.pid : child.pid;
      try {
        process.kill(pid, 'SIGTERM');
        await sleep(500);
        if (viaXvfb || (child.exitCode === null && !child.signalCode)) process.kill(pid, 'SIGKILL');
      } catch (err) {
        if (err.code !== 'ESRCH') throw err;
      }
    }
    if (!args.keep) {
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_err) { /* ignore */ }
    }
  }
}

main().catch((err) => {
  console.error('[stress] fatal:', err && err.stack ? err.stack : err);
  process.exit(1);
});
