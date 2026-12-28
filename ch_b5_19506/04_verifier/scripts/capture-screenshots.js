#!/usr/bin/env node
'use strict';

/**
 * Render real workspace renderer assets in headless Google Chrome and capture
 * starter-vs-reference evidence screenshots.
 *
 * Usage:
 *   node scripts/capture-screenshots.js --workspace ../02_workspace_starter --label starter --out ../evidence_screenshots
 *   node scripts/capture-screenshots.js --workspace ../03_reference_solution/workspace --label reference --out ../evidence_screenshots
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const H = require('../lib/harness');

function parseArgs(argv) {
  const args = { workspace: null, label: 'workspace', out: null, chrome: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--workspace' || arg === '-w') args.workspace = argv[++i];
    else if (arg.startsWith('--workspace=')) args.workspace = arg.slice('--workspace='.length);
    else if (arg === '--label') args.label = argv[++i];
    else if (arg.startsWith('--label=')) args.label = arg.slice('--label='.length);
    else if (arg === '--out' || arg === '-o') args.out = argv[++i];
    else if (arg.startsWith('--out=')) args.out = arg.slice('--out='.length);
    else if (arg === '--chrome') args.chrome = argv[++i];
    else if (arg.startsWith('--chrome=')) args.chrome = arg.slice('--chrome='.length);
  }
  return args;
}

function findChrome(explicit) {
  const candidates = [];
  if (explicit) candidates.push(explicit);
  if (process.env.CHROME_BIN) candidates.push(process.env.CHROME_BIN);
  if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium');
  }
  candidates.push(
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  );
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function escapeForInlineScript(value) {
  return String(value).replace(/<\/script/gi, '<\\/script');
}

function buildHarnessHtml(workspaceDir, label, scenario, snapshot, meta) {
  const indexHtml = fs.readFileSync(path.join(workspaceDir, 'src/renderer/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(workspaceDir, 'src/renderer/styles.css'), 'utf8');
  const controllerJs = fs.readFileSync(path.join(workspaceDir, 'src/renderer/controller.js'), 'utf8');
  const rendererJs = fs.readFileSync(path.join(workspaceDir, 'src/renderer/renderer.js'), 'utf8');

  const snapshotJson = escapeForInlineScript(JSON.stringify(snapshot));
  const isStarter = /starter/i.test(label);
  const modeText = isStarter ? '初始工作区（缺陷复现）' : '参考解（修复后）';
  const scenarioText =
    scenario === 'history'
      ? '场景一：连续快速复制相同内容 + 跨来源复制'
      : '场景二：高延迟旧搜索词 vs 低延迟新搜索词';

  const mockApiScript = `
(function () {
  var snapshot = JSON.parse(${JSON.stringify(snapshotJson)});
  function searchDelay(query) {
    var q = String(query || '').toLowerCase();
    if (q.indexOf('legacy') !== -1) return 600;
    if (q.indexOf('new') !== -1) return 30;
    return 0;
  }
  window.snippetApi = {
    list: function () { return Promise.resolve(snapshot.entries); },
    get: function (id) { return Promise.resolve(snapshot.entries.find(function (e) { return e.id === id; }) || null); },
    search: function (query, options) {
      var response = snapshot.searchResponses[query] || { query: String(query || ''), results: [], exportState: null };
      return new Promise(function (resolve) { setTimeout(function () { resolve({ ...response, requestId: options?.requestId ?? null }); }, searchDelay(query)); });
    },
    remove: function (id) { return Promise.resolve({ ok: true, id: id }); },
    exportHistory: function (query) {
      return Promise.resolve(snapshot.exportResults[query] || { ok: true, query: String(query || ''), count: 0, file: 'exports/snippets-all.json' });
    },
    ingest: function () { return Promise.resolve({ ok: true }); },
    getState: function () { return Promise.resolve({ entryCount: snapshot.entries.length }); },
    onHistoryChanged: function () { return function () {}; }
  };
  window.__HARNESS__ = ${JSON.stringify({ scenario, label, modeText, scenarioText, oldQuery: meta && meta.oldQuery, newQuery: meta && meta.newQuery })};
})();
`;

  const harnessScript = `
(function () {
  var cfg = window.__HARNESS__;
  var badge = document.createElement('div');
  badge.style.cssText = 'position:fixed;right:16px;bottom:14px;z-index:99;padding:7px 12px;border-radius:999px;background:rgba(15,23,42,.92);border:1px solid #38bdf8;color:#e6edf7;font:12px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.35)';
  badge.textContent = cfg.modeText + ' · ' + cfg.scenarioText;
  document.body.appendChild(badge);

  function waitFor(predicate, timeoutMs, cb) {
    var deadline = Date.now() + (timeoutMs || 4000);
    (function tick() {
      if (predicate()) { cb(); return; }
      if (Date.now() > deadline) { cb(); return; }
      setTimeout(tick, 20);
    })();
  }
  function scrollListTop() {
    var list = document.getElementById('history-list');
    if (list) list.scrollTop = 0;
  }

  waitFor(function () {
    var c = window.__snippetController;
    return c && c.getState().entries.length > 0 && document.querySelectorAll('.snippet-row').length > 0;
  }, 5000, function () {
    var c = window.__snippetController;
    if (cfg.scenario === 'history') {
      c.selectEntry('seed-13');
      scrollListTop();
      document.body.dataset.harnessReady = '1';
      return;
    }
    var oldQuery = cfg.oldQuery;
    var newQuery = cfg.newQuery;
    c.handleSearchInput(oldQuery);
    setTimeout(function () { c.handleSearchInput(newQuery); }, 350);
    setTimeout(function () {
      scrollListTop();
      document.body.dataset.harnessReady = '1';
    }, 1500);
  });
})();
`;

  let html = indexHtml;
  html = html.replace(
    '<link rel="stylesheet" href="styles.css" />',
    `<style>\n${css}\n</style>`
  );
  html = html.replace(
    '<script src="controller.js"></script>',
    `<script>\n${controllerJs}\n</script>`
  );
  html = html.replace(
    '<script src="renderer.js"></script>',
    `<script>\n${mockApiScript}\n</script>\n<script>\n${rendererJs}\n</script>\n<script>\n${harnessScript}\n</script>`
  );
  html = html.replace(
    '<title>本地片段剪贴板管理器</title>',
    `<title>本地片段剪贴板管理器 · ${label} · ${scenario}</title>`
  );
  return html;
}

function runChrome(chrome, htmlPath, outPng, profileDir) {
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    `--user-data-dir=${profileDir}`,
    '--window-size=1240,880',
    '--virtual-time-budget=2800',
    `--screenshot=${outPng}`,
    `file://${htmlPath}`
  ];
  const result = spawnSync(chrome, args, { encoding: 'utf8', timeout: 90000 });
  if (result.error) throw new Error(`Chrome launch failed: ${result.error.message}`);
  if (!fs.existsSync(outPng)) {
    throw new Error(
      `Chrome did not produce screenshot ${outPng} (status=${result.status}): ${(result.stderr || '').slice(0, 500)}`
    );
  }
  return { status: result.status, bytes: fs.statSync(outPng).size };
}

async function buildSnapshot(ctx, scenario) {
  if (scenario === 'history') {
    const { core } = await H.createCore(ctx);
    const clipA = '发布窗口：周五 18:00 冻结变更（连续复制去重演示）';
    const clipB = '发布窗口：周六 09:00 灰度放量（新内容）';
    await Promise.all([
      core.ingestClipboard({ type: 'text', text: clipA, source: 'poll' }),
      core.ingestClipboard({ type: 'text', text: clipA, source: 'poll' })
    ]);
    await H.sleep(6);
    await core.ingestClipboard({ type: 'text', text: clipA, source: 'shortcut' });
    await core.ingestClipboard({ type: 'text', text: `  ${clipA} \r\n`, source: 'poll' });
    await H.sleep(6);
    await core.ingestClipboard({ type: 'text', text: clipB, source: 'poll' });
    const entries = await core.listEntries();
    const duplicates = entries.filter((entry) => entry.content.includes('连续复制去重演示')).length;
    const allResponse = {
      requestId: null,
      query: '',
      results: entries,
      exportState: {
        query: '',
        count: entries.length,
        entryIds: entries.map((entry) => entry.id),
        ready: true,
        file: 'exports/snippets-all.json',
        generatedAt: Date.now()
      },
      simulatedDelayMs: 0,
      tookMs: 0
    };
    return {
      snapshot: { entries, searchResponses: { '': allResponse }, exportResults: {} },
      summary: {
        scenario: 'history',
        entryCount: entries.length,
        duplicateRowsForClipA: duplicates,
        topContents: entries.slice(0, 6).map((entry) => entry.content)
      }
    };
  }

  process.env.SNIPPET_SEARCH_DELAYS = JSON.stringify({ default: 0 });
  const { core } = await H.createCore(ctx);
  const nonceSuffix = Math.random().toString(16).slice(2, 8);
  const oldQuery = `legacy-shot-${nonceSuffix}`;
  const newQuery = `new-shot-${nonceSuffix}`;
  await core.ingestClipboard({
    type: 'text',
    text: `旧词慢查询结果：${oldQuery}`,
    source: 'poll'
  });
  await core.ingestClipboard({
    type: 'text',
    text: `新词快查询结果甲：${newQuery}`,
    source: 'poll'
  });
  await core.ingestClipboard({
    type: 'text',
    text: `新词快查询结果乙：${newQuery} 补充`,
    source: 'poll'
  });
  const entries = await core.listEntries();
  const oldResponse = await core.search(oldQuery);
  const newResponse = await core.search(newQuery);
  const allResponse = await core.search('');
  delete process.env.SNIPPET_SEARCH_DELAYS;
  return {
    snapshot: {
      entries,
      searchResponses: { '': allResponse, [oldQuery]: oldResponse, [newQuery]: newResponse },
      exportResults: {}
    },
    meta: { oldQuery, newQuery },
    summary: {
      scenario: 'search',
      oldQuery,
      newQuery,
      oldResultCount: oldResponse.results.length,
      newResultCount: newResponse.results.length
    }
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.workspace || !args.out) {
    console.error('Usage: node scripts/capture-screenshots.js --workspace <dir> --label <name> --out <dir> [--chrome <path>]');
    process.exit(2);
  }
  const workspaceDir = path.resolve(args.workspace);
  const outDir = path.resolve(args.out);
  const chrome = findChrome(args.chrome);
  if (!chrome) {
    console.error('Google Chrome / Chromium executable not found; pass --chrome <path>');
    process.exit(2);
  }
  fs.mkdirSync(outDir, { recursive: true });

  const tempRoot = H.createTempRoot();
  const profileDir = path.join(tempRoot, 'chrome-profile');
  fs.mkdirSync(profileDir, { recursive: true });
  const workspace = H.loadWorkspace(workspaceDir);
  const results = [];

  try {
    const labelSlug = args.label.replace(/[^a-zA-Z0-9_-]+/g, '_');
    for (const scenario of ['history', 'search']) {
      const caseRoot = path.join(tempRoot, scenario);
      fs.mkdirSync(caseRoot, { recursive: true });
      const ctx = { workspaceDir, workspaceName: args.label, tempRoot: caseRoot, ws: workspace };
      const built = await buildSnapshot(ctx, scenario);
      const html = buildHarnessHtml(workspaceDir, args.label, scenario, built.snapshot, built.meta);
      const htmlPath = path.join(caseRoot, `${labelSlug}_${scenario}.html`);
      fs.writeFileSync(htmlPath, html);
      const outPng = path.join(outDir, `${labelSlug}_${scenario === 'history' ? '01_history_dedup' : '02_search_race'}.png`);
      const chromeResult = runChrome(chrome, htmlPath, outPng, path.join(profileDir, scenario));
      results.push({
        scenario,
        screenshot: outPng,
        bytes: chromeResult.bytes,
        summary: built.summary
      });
      console.log(`[screenshot] ${scenario} -> ${outPng} (${chromeResult.bytes} bytes) ${JSON.stringify(built.summary)}`);
    }
  } finally {
    H.cleanupTempRoot(tempRoot);
  }
  console.log(JSON.stringify({ workspace: workspaceDir, label: args.label, chrome, screenshots: results }, null, 2));
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
