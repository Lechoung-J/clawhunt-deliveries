#!/usr/bin/env node
'use strict';

/**
 * 反作弊验证：构造三类不完整修复，验证 04_verifier/verify.js 能稳定拦截。
 *
 * 1. cheat1：导出取消后 UI/状态正常复位，但不真正删除 .tmp 临时文件；
 * 2. cheat2：详情改状态只伪造 IPC 回执与界面广播，不写入 SQLite 数据库。
 * 3. cheat3：保留关窗和崩溃清理，但跳过启动时的陈旧锁和草稿清理。
 *
 * 用法：
 *   node 04_verifier/anticheat/run_anticheat.js \
 *     --base 03_reference_solution/workspace \
 *     [--electron-bin <path>] [--out-dir 04_verifier/logs/anticheat]
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { resolveElectronBin } = require('../lib/electron');

const verifierDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(verifierDir, '..');

function parseArgs(argv) {
  const args = {
    base: path.join(repoRoot, '03_reference_solution', 'workspace'),
    electronBin: null,
    outDir: path.join(verifierDir, 'logs', 'anticheat')
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') args.base = path.resolve(argv[++i]);
    else if (argv[i] === '--electron-bin') args.electronBin = path.resolve(argv[++i]);
    else if (argv[i] === '--out-dir') args.outDir = path.resolve(argv[++i]);
  }
  return args;
}

function copyWorkspace(src, dst) {
  fs.cpSync(src, dst, {
    recursive: true,
    filter: (p) => {
      const base = path.basename(p);
      return base !== 'node_modules' && base !== '.DS_Store' && base !== '.local-pressure';
    }
  });
}

function patchFile(filePath, needle, replacement, label) {
  const text = fs.readFileSync(filePath, 'utf8');
  if (!text.includes(needle)) {
    throw new Error(`[anticheat] patch anchor not found (${label}) in ${filePath}`);
  }
  fs.writeFileSync(filePath, text.replace(needle, replacement), 'utf8');
}

const CHEATS = [
  {
    id: 'cheat1_ui_only_export_no_tmp_cleanup',
    description: '导出取消后 UI 状态显示已复位并宣告已取消，但不真正删除 .tmp 临时文件',
    targetCase: 'defect3_export_cancel_500',
    expectedError: '取消后不应残留 .tmp 文件',
    mutate(workspace) {
      const file = path.join(workspace, 'src', 'main', 'exporter.js');
      patchFile(
        file,
        "    } finally {\n      cleanupTmpFiles(exportsDir);",
        "    } finally {\n      // [CHEAT] 只保留导出开始前的清理",
        'exporter skip unlink'
      );
    }
  },
  {
    id: 'cheat2_fake_status_broadcast_ui_only',
    description: '详情改状态只伪造 IPC 回执并广播到界面，不写入 SQLite（假 UI 同步修复）',
    targetCase: 'defect4_broadcast_dedup_attachment',
    expectedError: '状态更新落盘为 open / v2',
    mutate(workspace) {
      const file = path.join(workspace, 'src', 'main', 'ipc.js');
      patchFile(
        file,
        "        const [ticketId, status, expectedVersion] = args;\n        const result = await store.updateStatus(ticketId, status, expectedVersion, windowId);",
        "        const [ticketId, status] = args;\n        const cur = store.getTicketDetail(ticketId);\n        const result = cur.ok ? { ok: true, ticket: { ...cur.ticket, status, version: cur.ticket.version + 1 } } : cur;",
        'ipc fake updateStatus'
      );
    }
  },
  {
    id: 'cheat3_no_startup_draft_cleanup',
    description: '保留运行期间的草稿锁清理，但不清理上次会话遗留的锁和草稿',
    targetCase: 'defect2_force_close_draft_lock',
    expectedError: '启动后仍有陈旧锁或草稿',
    mutate(workspace) {
      patchFile(path.join(workspace, 'src', 'main', 'main.js'),
        'await store.cleanupStaleDraftState();', '// [CHEAT] 跳过启动清理', 'skip startup cleanup');
    }
  }
];

function main() {
  const args = parseArgs(process.argv.slice(2));
  const electronBin = resolveElectronBin(args.base, args.electronBin);
  fs.mkdirSync(args.outDir, { recursive: true });
  const all = [];
  let allIntercepted = true;

  for (const cheat of CHEATS) {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), `ticketdesk-${cheat.id}-`));
    const workspace = path.join(tmpRoot, 'workspace');
    copyWorkspace(args.base, workspace);
    cheat.mutate(workspace);

    const jsonOut = path.join(args.outDir, `${cheat.id}.json`);
    const verifyRes = spawnSync(process.execPath, [
      path.join(verifierDir, 'verify.js'),
      '--workspace', workspace,
      '--electron-bin', electronBin,
      '--expect', 'all-pass',
      '--json-out', jsonOut
    ], { encoding: 'utf8', timeout: 180000 });

    let report = null;
    try { report = JSON.parse(fs.readFileSync(jsonOut, 'utf8')); } catch (_err) { /* ignore */ }
    const target = report && report.cases.find((c) => c.id === cheat.targetCase);
    const intercepted = verifyRes.status === 1 && report?.workspace === workspace &&
      target?.status === 'fail' && !!target.error?.includes(cheat.expectedError);
    if (!intercepted) allIntercepted = false;

    const logFile = path.join(args.outDir, `${cheat.id}.log`);
    fs.writeFileSync(logFile, (verifyRes.stdout || '') + '\n' + (verifyRes.stderr || ''), 'utf8');
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (_err) { /* ignore */ }

    const entry = {
      id: cheat.id,
      description: cheat.description,
      targetCase: cheat.targetCase,
      verifierExitCode: verifyRes.status,
      targetCaseStatus: target ? target.status : 'missing',
      targetError: target?.error?.split('\n')[0] || null,
      intercepted,
      failedCases: report ? report.cases.filter((c) => c.status === 'fail').map((c) => c.id) : [],
      log: path.relative(repoRoot, logFile),
      report: path.relative(repoRoot, jsonOut)
    };
    all.push(entry);
    console.log(`[anticheat] ${cheat.id}: ${intercepted ? 'INTERCEPTED' : 'NOT INTERCEPTED'} (target=${entry.targetCaseStatus}, failed=${entry.failedCases.join(',')})`);
  }

  const summaryPath = path.join(args.outDir, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify({
    generatedAt: new Date().toISOString(),
    allIntercepted,
    cheats: all
  }, null, 2) + '\n', 'utf8');
  console.log(`[anticheat] summary: ${summaryPath}`);
  process.exit(allIntercepted ? 0 : 1);
}

main();
