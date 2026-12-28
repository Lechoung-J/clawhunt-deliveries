#!/usr/bin/env node
'use strict';

/**
 * 本地离线工单归档台 · 独立交叉验证器
 *
 * 用法：
 *   node 04_verifier/verify.js --workspace 02_workspace_starter --expect starter
 *   node 04_verifier/verify.js --workspace 03_reference_solution/workspace --expect all-pass
 *
 * 可选参数：
 *   --electron-bin <path>     显式指定 Electron 可执行文件
 *   --only <id,id>            只运行指定用例
 *   --suite <basic|defect|all>
 *   --json-out <path>         输出结构化结果 JSON
 *   --screenshots-dir <dir>   保存关键状态截图
 *   --keep-temp               保留临时 userData 目录便于排查
 */

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { launchApp, makeTempUserData, resolveElectronBin, sleep } = require('./lib/electron');

function parseArgs(argv) {
  const args = {
    workspace: path.resolve(__dirname, '..', '02_workspace_starter'),
    electronBin: null,
    expect: 'all-pass',
    only: null,
    suite: 'all',
    jsonOut: null,
    screenshotsDir: null,
    keepTemp: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--workspace') args.workspace = path.resolve(argv[++i]);
    else if (a === '--electron-bin') args.electronBin = path.resolve(argv[++i]);
    else if (a === '--expect') args.expect = argv[++i];
    else if (a === '--only') args.only = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--suite') args.suite = argv[++i];
    else if (a === '--json-out') args.jsonOut = path.resolve(argv[++i]);
    else if (a === '--screenshots-dir') args.screenshotsDir = path.resolve(argv[++i]);
    else if (a === '--keep-temp') args.keepTemp = true;
    else if (a === '--help' || a === '-h') {
      console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 22).join('\n'));
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return args;
}

function loadCases() {
  return [
    ...require('./cases/basic'),
    ...require('./cases/defect1'),
    ...require('./cases/defect2'),
    ...require('./cases/defect3'),
    ...require('./cases/defect4')
  ];
}

function createContext(args, caseId) {
  let currentApp = null;
  const ctx = {
    workspace: args.workspace,
    electronBin: args.electronBin,
    keepTemp: args.keepTemp,
    caseId,
    async launch(options = {}) {
      if (currentApp) throw new Error('A case can only launch one app session at a time');
      const userDataDir = makeTempUserData();
      if (typeof options.prepare === 'function') {
        await options.prepare(userDataDir);
      }
      currentApp = await launchApp({
        workspace: args.workspace,
        electronBin: args.electronBin,
        userDataDir,
        keepTemp: args.keepTemp,
        extraEnv: options.extraEnv || {}
      });
      return currentApp;
    },
    async cleanup() {
      if (currentApp) {
        const app = currentApp;
        currentApp = null;
        await app.stop();
      }
    },
    sleep,
    async waitFor(predicate, { label = 'condition', timeoutMs = 5000, intervalMs = 100, throwOnTimeout = true } = {}) {
      const started = Date.now();
      let lastError = null;
      while (Date.now() - started < timeoutMs) {
        try {
          const ok = await predicate();
          if (ok) return true;
        } catch (err) {
          lastError = err;
        }
        await sleep(intervalMs);
      }
      if (!throwOnTimeout) return false;
      const extra = lastError ? ` (last polling error: ${lastError.message})` : '';
      throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}${extra}`);
    },
    async shot(name, app, target = 'both') {
      if (!args.screenshotsDir) return;
      fs.mkdirSync(args.screenshotsDir, { recursive: true });
      const capture = async (label, client) => {
        try {
          const buf = await client.screenshot();
          const file = path.join(args.screenshotsDir, `${caseId}-${name}-${label}.png`);
          fs.writeFileSync(file, buf);
          return file;
        } catch (_err) {
          return null;
        }
      };
      try {
        if (target === 'list' || target === 'both') {
          const list = await app.listPage();
          await capture('list', list);
        }
        if (target === 'detail' || target === 'both') {
          const detailTargets = app.detailTargets();
          if (detailTargets.length > 0) {
            const detail = await app.connectTarget(detailTargets[0]);
            await capture('detail', detail);
          }
        }
      } catch (_err) {
        // 截图失败不影响判定
      }
    }
  };
  return ctx;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(path.join(args.workspace, 'package.json'))) {
    throw new Error(`Workspace not found or missing package.json: ${args.workspace}`);
  }
  const electronBin = resolveElectronBin(args.workspace, args.electronBin);
  args.electronBin = electronBin;

  let cases = loadCases();
  if (args.suite !== 'all') cases = cases.filter((c) => c.suite === args.suite);
  if (args.only && args.only.length > 0) {
    const wanted = new Set(args.only);
    cases = cases.filter((c) => wanted.has(c.id) || wanted.has(c.suite));
  }
  if (cases.length === 0) throw new Error('No test cases selected');

  const startedAt = new Date();
  const results = [];
  console.log(`[verify] workspace : ${args.workspace}`);
  console.log(`[verify] electron  : ${electronBin}`);
  console.log(`[verify] node      : ${process.version}`);
  console.log(`[verify] expect    : ${args.expect}`);
  console.log(`[verify] cases     : ${cases.map((c) => c.id).join(', ')}\n`);

  for (const testCase of cases) {
    const ctx = createContext(args, testCase.id);
    const t0 = Date.now();
    let status = 'pass';
    let error = null;
    try {
      await testCase.run(ctx);
    } catch (err) {
      status = 'fail';
      error = err && err.stack ? err.stack : String(err);
    } finally {
      await ctx.cleanup();
    }
    const durationMs = Date.now() - t0;
    results.push({
      id: testCase.id,
      suite: testCase.suite,
      title: testCase.title,
      status,
      durationMs,
      error
    });
    const icon = status === 'pass' ? 'PASS' : 'FAIL';
    console.log(`[${icon}] ${testCase.id} (${durationMs}ms)`);
    if (error) {
      const brief = error.split('\n').slice(0, 8).join('\n        ');
      console.log(`        ${brief}`);
    }
  }

  const summary = {
    total: results.length,
    passed: results.filter((r) => r.status === 'pass').length,
    failed: results.filter((r) => r.status === 'fail').length,
    basicPassed: results.filter((r) => r.suite === 'basic' && r.status === 'pass').length,
    basicTotal: results.filter((r) => r.suite === 'basic').length,
    defectFailed: results.filter((r) => r.suite === 'defect' && r.status === 'fail').length,
    defectTotal: results.filter((r) => r.suite === 'defect').length
  };

  let expectedOk = true;
  if (args.expect === 'all-pass') {
    expectedOk = summary.failed === 0;
  } else if (args.expect === 'starter') {
    expectedOk = summary.basicPassed === summary.basicTotal && summary.defectFailed === summary.defectTotal && summary.defectTotal > 0;
  } else if (args.expect === 'any') {
    expectedOk = true;
  } else {
    throw new Error(`Unknown --expect value: ${args.expect}`);
  }

  const report = {
    verifier: 'ticket-archive-desk-cross-verifier',
    workspace: args.workspace,
    electronBin,
    nodeVersion: process.version,
    platform: `${process.platform}-${process.arch}`,
    expect: args.expect,
    expectedOk,
    startedAt: startedAt.toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    summary,
    cases: results
  };

  console.log('\n[verify] summary:');
  console.log(JSON.stringify(summary, null, 2));
  console.log(`[verify] expectation (${args.expect}): ${expectedOk ? 'SATISFIED' : 'VIOLATED'}`);

  if (args.jsonOut) {
    fs.mkdirSync(path.dirname(args.jsonOut), { recursive: true });
    fs.writeFileSync(args.jsonOut, JSON.stringify(report, null, 2) + '\n', 'utf8');
    console.log(`[verify] json report: ${args.jsonOut}`);
  }

  process.exit(expectedOk ? 0 : 1);
}

main().catch((err) => {
  console.error('[verify] fatal:', err && err.stack ? err.stack : err);
  process.exit(2);
});
