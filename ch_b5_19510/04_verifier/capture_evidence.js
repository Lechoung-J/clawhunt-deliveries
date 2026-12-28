#!/usr/bin/env node
'use strict';

/**
 * 生成复现 vs 修复对比截图（evidence_screenshots）。
 *
 * 用法：
 *   node 04_verifier/capture_evidence.js \
 *     --starter 02_workspace_starter \
 *     --reference 03_reference_solution/workspace \
 *     --out evidence_screenshots
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { launchApp, makeTempUserData, resolveElectronBin, buildSpawnSpec, sleep } = require('./lib/electron');
const db = require('./lib/db');
const dom = require('./lib/dom');

const verifierDir = path.resolve(__dirname);
const repoRoot = path.resolve(verifierDir, '..');

function parseArgs(argv) {
  const args = {
    starter: path.join(repoRoot, '02_workspace_starter'),
    reference: path.join(repoRoot, '03_reference_solution', 'workspace'),
    out: path.join(repoRoot, 'evidence_screenshots'),
    electronBin: null
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--starter') args.starter = path.resolve(argv[++i]);
    else if (argv[i] === '--reference') args.reference = path.resolve(argv[++i]);
    else if (argv[i] === '--out') args.out = path.resolve(argv[++i]);
    else if (argv[i] === '--electron-bin') args.electronBin = path.resolve(argv[++i]);
  }
  return args;
}

async function waitFor(fn, { timeoutMs = 6000, intervalMs = 100, label = 'condition' } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      if (await fn()) return true;
    } catch (_err) { /* retry */ }
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function saveShot(dir, name, buf) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return file;
}

async function launchFor(workspace, electronBin, prepare) {
  const userDataDir = makeTempUserData('ticketdesk-evidence-');
  if (prepare) await prepare(userDataDir);
  return launchApp({ workspace, electronBin, userDataDir });
}

async function captureDefect1(workspace, electronBin, rawDir, variant) {
  const app = await launchFor(workspace, electronBin);
  try {
    const list = await app.listPage();
    await waitFor(async () => (await dom.getListRows(list)).length === 3, { label: 'list rows' });
    await dom.clickTicketAction(list, 'T-2024-0003', 'open-detail');
    const detail = await app.detailPage('T-2024-0003');
    await waitFor(async () => {
      const s = await dom.getDetailSnapshot(detail);
      return s.ticketId === 'T-2024-0003' && s.title === '离线补录批次差异核对单';
    }, { label: 'detail loaded' });
    await dom.setFieldValue(detail, '[data-testid="edit-title"]', '离线补录批次差异核对单（并发保存最新修改）');
    await dom.clickTestId(detail, 'save-ticket');
    await sleep(15);
    await dom.clickTicketAction(list, 'T-2024-0003', 'archive-ticket');
    await sleep(1100);
    const listShot = await list.screenshot();
    const detailShot = await detail.screenshot();
    const row = db.getTicket(app.userDataDir, 'T-2024-0003');
    console.log(`[evidence] defect1 ${variant}: DB version=${row.version} status=${row.status} title=${row.title}`);
    return {
      list: saveShot(rawDir, `defect1-${variant}-list.png`, listShot),
      detail: saveShot(rawDir, `defect1-${variant}-detail.png`, detailShot),
      row
    };
  } finally {
    await app.stop();
  }
}

async function captureDefect2(workspace, electronBin, rawDir, variant) {
  const app = await launchFor(workspace, electronBin);
  try {
    const list = await app.listPage();
    await waitFor(async () => (await dom.getListRows(list)).length === 3, { label: 'list rows' });
    await dom.clickTicketAction(list, 'T-2024-0002', 'open-detail');
    const detail = await app.detailPage('T-2024-0002');
    await waitFor(async () => {
      const s = await dom.getDetailSnapshot(detail);
      return s.ticketId === 'T-2024-0002' && s.title === '门禁控制器固件回滚核对';
    }, { label: 'detail loaded' });
    await dom.setFieldValue(detail, '[data-testid="edit-title"]', '未保存的脏草稿标题（强关前）');
    await waitFor(() => db.getDraftBuffers(app.userDataDir).some((d) => d.ticket_id === 'T-2024-0002'), { label: 'draft saved' });
    detail.fireAndForget('Page.crash');
    await sleep(500);
    await dom.clickTicketAction(list, 'T-2024-0002', 'open-detail');
    let detailShotPath = null;
    if (variant === 'fixed') {
      const reopened = await app.detailPage('T-2024-0002', { timeoutMs: 6000 });
      await waitFor(async () => {
        const s = await dom.getDetailSnapshot(reopened);
        return s.ticketId === 'T-2024-0002' && s.title === '门禁控制器固件回滚核对';
      }, { label: 'reopened detail' });
      await sleep(250);
      detailShotPath = saveShot(rawDir, `defect2-${variant}-detail.png`, await reopened.screenshot());
    } else {
      await sleep(800);
    }
    const listShotPath = saveShot(rawDir, `defect2-${variant}-list.png`, await list.screenshot());
    const locks = db.getDraftLocks(app.userDataDir);
    const listMessage = await list.evaluate(`document.querySelector('[data-testid="list-message"]').textContent`);
    console.log(`[evidence] defect2 ${variant}: locks=${JSON.stringify(locks)} listMessage=${listMessage}`);
    return { list: listShotPath, detail: detailShotPath };
  } finally {
    await app.stop();
  }
}

async function captureDefect3(workspace, electronBin, rawDir, variant) {
  const app = await launchFor(workspace, electronBin, (userDataDir) => db.createPressureDatabase(userDataDir, 500));
  try {
    const list = await app.listPage();
    await waitFor(async () => (await dom.getListRows(list)).length === 500, { timeoutMs: 10000, label: '500 rows' });
    await dom.clickTicketAction(list, 'EXP-0001', 'open-detail');
    const detail = await app.detailPage('EXP-0001');
    await waitFor(async () => {
      const s = await dom.getDetailSnapshot(detail);
      return s.ticketId === 'EXP-0001' && s.title === '归档压测工单 #0001';
    }, { label: 'detail loaded' });
    await dom.clickTestId(list, 'export-start');
    await waitFor(async () => {
      const st = await list.evaluate(`window.ticketDesk.exporter.status()`);
      return st && st.state && st.state.status === 'exporting' && st.state.processed > 0 && st.state.processed < st.state.total;
    }, { label: 'exporting midway' });
    await dom.clickTestId(list, 'export-cancel');
    if (variant === 'fixed') {
      await waitFor(async () => {
        const st = await list.evaluate(`window.ticketDesk.exporter.status()`);
        return st && st.state && st.state.status === 'idle' && st.state.lastResult === 'cancelled';
      }, { label: 'fixed idle' });
      await sleep(300);
    } else {
      await sleep(700);
    }
    const listShot = await list.screenshot();
    const detailShot = await detail.screenshot();
    const listState = await dom.getListExportState(list);
    const detailState = await dom.getDetailExportState(detail);
    const files = db.readExportsDir(app.userDataDir);
    console.log(`[evidence] defect3 ${variant}: list=${JSON.stringify(listState)} detail=${JSON.stringify(detailState)} files=${JSON.stringify(files)}`);
    return {
      list: saveShot(rawDir, `defect3-${variant}-list.png`, listShot),
      detail: saveShot(rawDir, `defect3-${variant}-detail.png`, detailShot)
    };
  } finally {
    await app.stop();
  }
}

async function captureDefect4(workspace, electronBin, rawDir, variant) {
  const app = await launchFor(workspace, electronBin);
  try {
    const list = await app.listPage();
    await waitFor(async () => (await dom.getListRows(list)).length === 3, { label: 'list rows' });
    await dom.setFieldValue(list, '[data-testid="search-input"]', 'T-2024-0002');
    await dom.clickTicketAction(list, 'T-2024-0002', 'open-detail');
    const detail = await app.detailPage('T-2024-0002');
    await waitFor(async () => {
      const s = await dom.getDetailSnapshot(detail);
      return s.ticketId === 'T-2024-0002' && s.version === 1 && s.status === 'in_progress';
    }, { label: 'detail loaded' });
    await dom.setFieldValue(detail, '[data-testid="edit-status"]', 'open');
    await waitFor(() => db.getTicket(app.userDataDir, 'T-2024-0002').version === 2, { label: 'status saved' });
    if (variant === 'fixed') {
      await waitFor(async () => {
        const rows = await dom.getListRows(list);
        const r = rows.find((x) => x.id === 'T-2024-0002');
        return r && r.status === 'open' && r.version === 2;
      }, { label: 'list synced' });
      await sleep(200);
    } else {
      await sleep(700);
    }
    const id = 'T-2024-0002';
    await dom.clickTestId(detail, 'close-detail');
    await app.waitForTargetGone(t => t.url.includes('detail.html') && t.url.includes(id));
    await dom.clickTicketAction(list, id, 'open-detail');
    const reopened = await app.detailPage(id);
    await waitFor(async () => (await dom.getDetailSnapshot(reopened)).version === 2, { label: 'reopened v2' });
    await dom.setFieldValue(reopened, '[data-testid="edit-status"]', 'in_progress');
    const fixed = variant === 'fixed';
    const version = fixed ? 3 : 4;
    await waitFor(async () => (await dom.getDetailSnapshot(reopened)).version === version, { label: 'second status' });
    await dom.clickTestId(reopened, 'toggle-attachment');
    const counts = () => ['status_update', 'attachment_verify'].map(action => db.countAudit(app.userDataDir, id, action));
    await waitFor(async () => {
      const snap = await dom.getDetailSnapshot(reopened);
      const row = (await dom.getListRows(list)).find(r => r.id === id);
      return snap.version === version && snap.attachments.some(a => a.verified) &&
        row.version === (fixed ? 3 : 1) && row.attachmentsVerified === Number(fixed) &&
        counts().join() === (fixed ? '2,1' : '3,2');
    }, { label: 'list, attachment and audit after reopening' });
    const listShot = await list.screenshot();
    const detailShot = await reopened.screenshot();
    console.log(`[evidence] defect4 ${variant}: detail=v${version} status_update,attachment_verify=${counts()} list=${JSON.stringify(await dom.getListRows(list))}`);
    return {
      list: saveShot(rawDir, `defect4-${variant}-list.png`, listShot),
      detail: saveShot(rawDir, `defect4-${variant}-detail.png`, detailShot)
    };
  } finally {
    await app.stop();
  }
}

function fileUrl(p) {
  return 'file://' + p.replace(/\\/g, '/').replace(/ /g, '%20');
}

function buildCompositeHtml(spec) {
  const renderSide = (side) => `
    <section class="side ${side.tone}">
      <h2>${side.title}</h2>
      ${side.items.map((item) => `
        <figure>
          <figcaption>${item.caption}</figcaption>
          <img src="${fileUrl(item.image)}">
        </figure>`).join('')}
    </section>`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #0f172a; color: #e2e8f0; font-family: -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif; }
    .page { padding: 26px 30px 30px; }
    .top { display: flex; gap: 8px; flex-direction: column; margin-bottom: 18px; }
    .top h1 { margin: 0; font-size: 26px; letter-spacing: 0.5px; }
    .top .meta { font-size: 13px; color: #94a3b8; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; }
    .side { border-radius: 16px; padding: 16px 16px 18px; background: #172033; border: 1px solid #334155; }
    .side.defect { border-color: #7f1d1d; background: #1f1720; }
    .side.fixed { border-color: #14532d; background: #14211b; }
    .side h2 { margin: 0 0 12px; font-size: 18px; padding-bottom: 10px; border-bottom: 1px solid #334155; }
    .side.defect h2 { color: #fca5a5; }
    .side.fixed h2 { color: #86efac; }
    figure { margin: 0 0 14px; }
    figure:last-child { margin-bottom: 0; }
    figcaption { font-size: 13px; color: #cbd5e1; margin-bottom: 7px; line-height: 1.45; }
    img { display: block; width: 100%; max-height: 390px; object-fit: contain; object-position: top left; background: #eef2f8; border-radius: 10px; border: 1px solid #475569; }
  </style></head><body><div class="page">
    <div class="top"><h1>${spec.title}</h1><div class="meta">${spec.meta}</div></div>
    <div class="grid">${renderSide(spec.left)}${renderSide(spec.right)}</div>
  </div></body></html>`;
}

async function compose(electronBin, spec, outFile, tempRoot) {
  const composeDir = path.join(tempRoot, `compose-${path.basename(outFile, '.png')}`);
  fs.mkdirSync(composeDir, { recursive: true });
  fs.writeFileSync(path.join(composeDir, 'package.json'), JSON.stringify({
    name: 'ticketdesk-evidence-composer',
    version: '1.0.0',
    private: true,
    main: 'main.js'
  }));
  const htmlPath = path.join(composeDir, 'composite.html');
  fs.writeFileSync(htmlPath, buildCompositeHtml(spec), 'utf8');
  const mainJs = `
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1720,
    height: ${spec.height || 1240},
    show: false,
    backgroundColor: '#0f172a',
    webPreferences: { offscreen: false }
  });
  await win.loadFile(${JSON.stringify(htmlPath)});
  await new Promise((resolve) => setTimeout(resolve, 900));
  const image = await win.webContents.capturePage();
  fs.writeFileSync(${JSON.stringify(outFile)}, image.toPNG());
  app.quit();
});
`;
  fs.writeFileSync(path.join(composeDir, 'main.js'), mainJs, 'utf8');

  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const specSpawn = buildSpawnSpec(electronBin, [`--user-data-dir=${path.join(composeDir, 'profile')}`, composeDir]);
  await new Promise((resolve, reject) => {
    const child = spawn(specSpawn.command, specSpawn.args, { cwd: composeDir, detached: specSpawn.viaXvfb, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (c) => { stderr += c.toString(); });
    const timer = setTimeout(() => {
      if (child.pid) {
        try { process.kill(specSpawn.viaXvfb ? -child.pid : child.pid, 'SIGKILL'); } catch (err) { if (err.code !== 'ESRCH') reject(err); }
      }
      reject(new Error(`compose timeout for ${outFile}: ${stderr.slice(-500)}`));
    }, 20000);
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(outFile)) resolve();
      else reject(new Error(`compose failed (${code}) for ${outFile}: ${stderr.slice(-500)}`));
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const electronBin = resolveElectronBin(args.starter, args.electronBin);
  const rawDir = path.join(args.out, 'raw');
  fs.mkdirSync(rawDir, { recursive: true });
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ticketdesk-compose-'));
  const meta = `Electron 41 · Node ${process.version} · 隔离 --user-data-dir · 原创合成测试数据`;

  try {
    const d1Starter = await captureDefect1(args.starter, electronBin, rawDir, 'defect');
    const d1Fixed = await captureDefect1(args.reference, electronBin, rawDir, 'fixed');
    await compose(electronBin, {
      title: '缺陷 1：并发保存与定时归档写竞态',
      meta,
      height: 1280,
      left: {
        tone: 'defect',
        title: '初始缺陷版本（复现）',
        items: [
          { image: d1Starter.list, caption: '列表窗：T-2024-0003 被归档但版本停在 v2，标题仍为旧值（最新编辑丢失）' },
          { image: d1Starter.detail, caption: '详情窗：保存返回 SQLITE_BUSY: database is locked，界面提示保存失败' }
        ]
      },
      right: {
        tone: 'fixed',
        title: '参考解（修复后）',
        items: [
          { image: d1Fixed.list, caption: '列表窗：状态为已归档、版本 v3、标题保留最新并发修改' },
          { image: d1Fixed.detail, caption: '详情窗：保存成功并随广播同步为已归档 v3' }
        ]
      }
    }, path.join(args.out, 'defect1_compare.png'), tempRoot);

    const d2Starter = await captureDefect2(args.starter, electronBin, rawDir, 'defect');
    const d2Fixed = await captureDefect2(args.reference, electronBin, rawDir, 'fixed');
    await compose(electronBin, {
      title: '缺陷 2：强关/崩溃详情窗后草稿锁残留与快照恢复失效',
      meta,
      height: 1280,
      left: {
        tone: 'defect',
        title: '初始缺陷版本（复现）',
        items: [
          { image: d2Starter.list, caption: '列表窗：渲染进程崩溃后草稿锁未释放，立即重开被拒绝（TICKET_LOCKED）' }
        ]
      },
      right: {
        tone: 'fixed',
        title: '参考解（修复后）',
        items: [
          { image: d2Fixed.list, caption: '列表窗：崩溃后自动释放草稿锁，可立即重新打开该工单' },
          { image: d2Fixed.detail, caption: '详情窗：重开恢复上次已持久化快照（非脏草稿），可继续编辑保存' }
        ]
      }
    }, path.join(args.out, 'defect2_compare.png'), tempRoot);

    const d3Starter = await captureDefect3(args.starter, electronBin, rawDir, 'defect');
    const d3Fixed = await captureDefect3(args.reference, electronBin, rawDir, 'fixed');
    await compose(electronBin, {
      title: '缺陷 3：500 条 CSV 导出中途取消后卡死与 .tmp 残留',
      meta,
      height: 1280,
      left: {
        tone: 'defect',
        title: '初始缺陷版本（复现）',
        items: [
          { image: d3Starter.list, caption: '列表窗：取消后仍停留在“导出中”，进度未归零，exports 下残留 .tmp' },
          { image: d3Starter.detail, caption: '详情窗：导出镜像未收到广播，仍显示空闲 0/0' }
        ]
      },
      right: {
        tone: 'fixed',
        title: '参考解（修复后）',
        items: [
          { image: d3Fixed.list, caption: '列表窗：状态复位 idle / 已取消，进度归零，全部 .tmp 已清理' },
          { image: d3Fixed.detail, caption: '详情窗：双窗口同步显示已取消 0/0，500 条工单数据零丢失' }
        ]
      }
    }, path.join(args.out, 'defect3_compare.png'), tempRoot);

    const d4Starter = await captureDefect4(args.starter, electronBin, rawDir, 'defect');
    const d4Fixed = await captureDefect4(args.reference, electronBin, rawDir, 'fixed');
    await compose(electronBin, {
      title: '缺陷 4：列表-详情 IPC 广播不同步与重复监听',
      meta,
      height: 1280,
      left: {
        tone: 'defect',
        title: '初始缺陷版本（复现）',
        items: [
          { image: d4Starter.list, caption: '列表窗仍显示处理中 v1，附件核验停在 0/1' },
          { image: d4Starter.detail, caption: '重开后改一次状态从 v2 跳到 v4，核验一次附件产生 2 条审计记录' }
        ]
      },
      right: {
        tone: 'fixed',
        title: '参考解（修复后）',
        items: [
          { image: d4Fixed.list, caption: '列表窗同步为处理中 v3，附件核验更新为 1/1' },
          { image: d4Fixed.detail, caption: '重开后改一次状态从 v2 升到 v3，核验一次附件产生 1 条审计记录' }
        ]
      }
    }, path.join(args.out, 'defect4_compare.png'), tempRoot);

    console.log(`[evidence] composites written to ${args.out}`);
  } finally {
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch (_err) { /* ignore */ }
  }
}

main().catch((err) => {
  console.error('[evidence] fatal:', err && err.stack ? err.stack : err);
  process.exit(1);
});
