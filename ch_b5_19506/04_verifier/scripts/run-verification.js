#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('../lib/harness');

function parseArgs(argv) {
  const args = { workspace: null, json: null, log: null, label: null, filter: null, keepTemp: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--workspace' || arg === '-w') {
      args.workspace = argv[++i];
    } else if (arg.startsWith('--workspace=')) {
      args.workspace = arg.slice('--workspace='.length);
    } else if (arg === '--json' || arg === '-j') {
      args.json = argv[++i];
    } else if (arg.startsWith('--json=')) {
      args.json = arg.slice('--json='.length);
    } else if (arg === '--log' || arg === '-l') {
      args.log = argv[++i];
    } else if (arg.startsWith('--log=')) {
      args.log = arg.slice('--log='.length);
    } else if (arg === '--label') {
      args.label = argv[++i];
    } else if (arg.startsWith('--label=')) {
      args.label = arg.slice('--label='.length);
    } else if (arg === '--filter' || arg === '-f') {
      args.filter = argv[++i];
    } else if (arg.startsWith('--filter=')) {
      args.filter = arg.slice('--filter='.length);
    } else if (arg === '--keep-temp') {
      args.keepTemp = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/run-verification.js [--workspace <dir>] [--json <file>] [--log <file>] [--label <name>] [--filter <text>] [--keep-temp]'
      );
      process.exit(0);
    } else if (!arg.startsWith('-') && !args.workspace) {
      args.workspace = arg;
    }
  }
  return args;
}

function ensureDirFor(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const workspaceDir = path.resolve(
    args.workspace || process.env.VERIFIER_WORKSPACE || path.join(__dirname, '..', '..', '02_workspace_starter')
  );
  const label = args.label || path.basename(workspaceDir);
  const jsonPath = path.resolve(args.json || process.env.VERIFIER_JSON_OUT || path.join(process.cwd(), 'verification-result.json'));
  const logPath = path.resolve(args.log || process.env.VERIFIER_LOG_OUT || path.join(process.cwd(), 'verification.log'));
  ensureDirFor(jsonPath);
  ensureDirFor(logPath);

  const logLines = [];
  function log(line) {
    logLines.push(line);
    process.stdout.write(`${line}\n`);
  }
  function flushLog() {
    fs.writeFileSync(logPath, `${logLines.join('\n')}\n`);
  }

  log(`Verifier run label: ${label}`);
  log(`Generated at: ${new Date().toISOString()}`);
  log(`Node: ${process.version} (${process.platform}-${process.arch})`);
  log(`Target workspace: ${workspaceDir}`);

  const result = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    targetWorkspace: workspaceDir,
    workspaceName: label,
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch
    },
    summary: {
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      verdict: 'FAIL',
      byCategory: {}
    },
    cases: []
  };

  let workspace;
  try {
    if (!fs.existsSync(workspaceDir)) throw new Error(`Workspace directory not found: ${workspaceDir}`);
    workspace = H.loadWorkspace(workspaceDir);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    log(`[ERROR] Workspace load failed: ${message}`);
    result.error = message;
    result.summary.verdict = 'ERROR';
    flushLog();
    fs.writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`);
    process.exit(2);
  }

  let tests = require('../tests');
  if (args.filter) {
    const needle = String(args.filter).toLowerCase();
    tests = tests.filter(
      (test) =>
        test.id.toLowerCase().includes(needle) ||
        test.category.toLowerCase().includes(needle) ||
        String(test.title).toLowerCase().includes(needle)
    );
  }
  log(`Test cases: ${tests.length}`);
  log('');

  for (const test of tests) {
    const startedAt = Date.now();
    const tempRoot = H.createTempRoot();
    const envSnapshot = process.env.SNIPPET_SEARCH_DELAYS;
    const ctx = {
      workspaceDir,
      workspaceName: label,
      tempRoot,
      ws: workspace
    };
    const record = {
      id: test.id,
      category: test.category,
      title: test.title,
      status: 'failed',
      durationMs: 0
    };
    let logExtra = '';
    try {
      const outcome = await test.run(ctx);
      if (outcome && outcome.skipped) {
        throw new Error(`Incomplete verification: ${outcome.reason || 'skipped'}`);
      } else {
        record.status = 'passed';
        if (outcome && typeof outcome === 'object') record.evidence = outcome;
      }
    } catch (err) {
      record.status = 'failed';
      record.message = err && err.message ? err.message : String(err);
      record.stack = err && err.stack ? err.stack : undefined;
      if (err && err.evidence) record.evidence = err.evidence;
      logExtra = err && err.stack ? `${err.stack}\n` : '';
    }
    if (envSnapshot === undefined) delete process.env.SNIPPET_SEARCH_DELAYS;
    else process.env.SNIPPET_SEARCH_DELAYS = envSnapshot;
    if (!args.keepTemp) H.cleanupTempRoot(tempRoot);

    record.durationMs = Date.now() - startedAt;
    result.cases.push(record);

    const marker =
      record.status === 'passed' ? 'PASS' : record.status === 'skipped' ? 'SKIP' : 'FAIL';
    log(`[${marker}] ${record.id} (${record.category}, ${record.durationMs}ms) — ${record.title}`);
    if (record.status === 'failed') {
      log(`       error: ${record.message}`);
      if (logExtra) {
        for (const line of logExtra.trimEnd().split('\n')) log(`       ${line}`);
      }
    } else if (record.status === 'skipped') {
      log(`       reason: ${record.skippedReason}`);
    } else if (record.evidence) {
      log(`       evidence: ${JSON.stringify(record.evidence)}`);
    }
  }

  const categories = new Map();
  for (const record of result.cases) {
    if (!categories.has(record.category)) {
      categories.set(record.category, { total: 0, passed: 0, failed: 0, skipped: 0 });
    }
    const bucket = categories.get(record.category);
    bucket.total += 1;
    bucket[record.status] += 1;
  }
  result.summary.total = result.cases.length;
  result.summary.passed = result.cases.filter((item) => item.status === 'passed').length;
  result.summary.failed = result.cases.filter((item) => item.status === 'failed').length;
  result.summary.skipped = result.cases.filter((item) => item.status === 'skipped').length;
  result.summary.verdict = result.summary.failed === 0 ? 'PASS' : 'FAIL';
  for (const [category, stats] of categories.entries()) {
    result.summary.byCategory[category] = stats;
  }

  log('');
  log(
    `Summary: total=${result.summary.total} passed=${result.summary.passed} failed=${result.summary.failed} skipped=${result.summary.skipped} verdict=${result.summary.verdict}`
  );
  for (const [category, stats] of Object.entries(result.summary.byCategory)) {
    log(
      `  category ${category}: total=${stats.total} passed=${stats.passed} failed=${stats.failed} skipped=${stats.skipped}`
    );
  }
  log(`JSON report: ${jsonPath}`);
  log(`Log file: ${logPath}`);

  fs.writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`);
  flushLog();
  process.exit(result.summary.failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(2);
});
