#!/usr/bin/env node
'use strict';

/**
 * Diagnostic reproduction script for the three reported defects.
 *
 * Usage:
 *   node scripts/repro-bugs.js [--user-data-dir /path/to/root]
 *
 * This script is a diagnostic aid only. It prints what the current workspace
 * actually does; it is not the acceptance verifier.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const { createAppCore } = require(path.join(ROOT, 'src/main/core'));
const { registerIpcHandlers } = require(path.join(ROOT, 'src/main/ipc'));
const { createRendererController } = require(path.join(ROOT, 'src/renderer/controller'));
const { IPC_CHANNELS, MAX_HISTORY } = require(path.join(ROOT, 'src/shared/constants'));

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function argValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  if (hit) return hit.slice(prefix.length);
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1];
  }
  return null;
}

function makeElement() {
  return {
    innerHTML: '',
    textContent: '',
    value: '',
    dataset: {},
    listeners: {},
    addEventListener(type, fn) {
      this.listeners[type] = this.listeners[type] || [];
      this.listeners[type].push(fn);
    }
  };
}

function buildIpcBridge(core) {
  const handlers = new Map();
  const fakeIpcMain = {
    handle(channel, fn) {
      handlers.set(channel, fn);
    },
    removeHandler(channel) {
      handlers.delete(channel);
    }
  };
  registerIpcHandlers(fakeIpcMain, core);
  const invoke = (channel, payload) => {
    const fn = handlers.get(channel);
    if (!fn) throw new Error(`Missing IPC handler: ${channel}`);
    return Promise.resolve(fn({}, payload));
  };
  return {
    handlers,
    api: {
      list: () => invoke(IPC_CHANNELS.LIST),
      get: (id) => invoke(IPC_CHANNELS.GET, { id }),
      search: (query, options = {}) => invoke(IPC_CHANNELS.SEARCH, { query, requestId: options.requestId }),
      remove: (id) => invoke(IPC_CHANNELS.DELETE, { id }),
      exportHistory: (query) => invoke(IPC_CHANNELS.EXPORT, { query }),
      ingest: (clip) => invoke(IPC_CHANNELS.INGEST, clip)
    }
  };
}

async function scenarioDedupPinCap(baseDir) {
  const userDataDir = path.join(baseDir, 'bug1');
  const core = createAppCore({ userDataDir });
  await core.init();

  const clipA = '演示片段：连续复制去重与置顶验证 A';
  const clipB = '演示片段：连续复制去重与置顶验证 B';

  await Promise.all([
    core.ingestClipboard({ type: 'text', text: clipA, source: 'poll' }),
    core.ingestClipboard({ type: 'text', text: clipA, source: 'poll' })
  ]);
  await sleep(2);
  await core.ingestClipboard({ type: 'text', text: clipA, source: 'shortcut' });
  await core.ingestClipboard({ type: 'text', text: `  ${clipA}  \r\n`, source: 'poll' });
  await sleep(2);
  await core.ingestClipboard({ type: 'text', text: clipB, source: 'poll' });
  await sleep(2);
  await core.ingestClipboard({ type: 'text', text: clipA, source: 'poll' });

  const afterDedup = await core.listEntries();
  const countA = afterDedup.filter((entry) => entry.content.includes('去重与置顶验证 A')).length;
  const topIsA = afterDedup.length > 0 && afterDedup[0].content.includes('去重与置顶验证 A');

  for (let i = 0; i < 40; i += 1) {
    await core.ingestClipboard({
      type: 'text',
      text: `上限裁剪验证片段 ${String(i).padStart(2, '0')}：历史总条数必须不超过 ${MAX_HISTORY}`,
      source: 'poll'
    });
  }
  const afterCap = await core.listEntries();
  const capRespected = afterCap.length <= MAX_HISTORY;
  return {
    name: 'bug1_dedup_pin_cap',
    reproduced: !(countA === 1 && topIsA && capRespected),
    details: {
      duplicateCountForA: countA,
      topEntryIsA: topIsA,
      totalAfterCap: afterCap.length,
      maxHistory: MAX_HISTORY,
      capRespected
    }
  };
}

async function scenarioSearchRace(baseDir) {
  process.env.SNIPPET_SEARCH_DELAYS = JSON.stringify({ default: 0, legacy: 300, new: 25 });
  const userDataDir = path.join(baseDir, 'bug2');
  const core = createAppCore({ userDataDir });
  await core.init();
  await core.ingestClipboard({ type: 'text', text: 'legacy-repro 旧词目标：慢返回结果', source: 'poll' });
  await core.ingestClipboard({ type: 'text', text: 'new-repro 新词目标：快返回结果', source: 'poll' });

  const { api } = buildIpcBridge(core);
  const elements = {
    searchInput: makeElement(),
    list: makeElement(),
    exportStatus: makeElement(),
    resultCount: makeElement(),
    detail: makeElement()
  };
  const controller = createRendererController({ api, elements, debounceMs: 40 });
  await controller.init();

  controller.handleSearchInput('legacy-repro');
  await sleep(90);
  controller.handleSearchInput('new-repro');
  await sleep(600);

  const state = controller.getState();
  const finalQuery = state.exportState ? state.exportState.query : null;
  const listShowsNew = state.entries.some((entry) => entry.content.includes('new-repro'));
  const listShowsOld = state.entries.some((entry) => entry.content.includes('legacy-repro'));
  const exported = await controller.exportCurrent();
  const exportPath = path.join(userDataDir, exported.file);
  const exportPayload = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
  controller.dispose();

  const fixed =
    finalQuery === 'new-repro' &&
    listShowsNew &&
    !listShowsOld &&
    exported.query === 'new-repro' &&
    exportPayload.query === 'new-repro';
  return {
    name: 'bug2_search_race',
    reproduced: !fixed,
    details: {
      finalExportStateQuery: finalQuery,
      listShowsNew,
      listShowsOld,
      exportedFileQuery: exportPayload.query,
      exportFile: exported.file
    }
  };
}

async function scenarioThumbnails(baseDir) {
  const userDataDir = path.join(baseDir, 'bug3');
  const core = createAppCore({ userDataDir });
  await core.init();
  const streamPath = path.join(ROOT, 'fixtures', 'simulated-clipboard-stream.json');
  const stream = JSON.parse(fs.readFileSync(streamPath, 'utf8'));
  const imageEvent = stream.events.find((event) => event.clip && event.clip.imageBase64);
  const imageBase64 = imageEvent.clip.imageBase64;

  const ingested1 = await core.ingestClipboard({
    type: 'image',
    kind: 'image',
    text: '缩略图清理演示图片 A',
    imageBase64,
    source: 'poll'
  });
  const indexPath = path.join(userDataDir, 'index.json');
  const readRaw = () => JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const rawEntry1 = readRaw().entries.find((entry) => entry.id === ingested1.entry.id);
  const storedPath = rawEntry1.thumbnail;
  const storedIsAbsolute = Boolean(storedPath) && path.isAbsolute(storedPath);
  const absStored = storedPath
    ? path.isAbsolute(storedPath)
      ? storedPath
      : path.join(userDataDir, storedPath)
    : null;
  const fileBefore = absStored ? fs.existsSync(absStored) : false;

  await core.deleteEntry(ingested1.entry.id);
  const fileAfterDelete = absStored ? fs.existsSync(absStored) : false;

  const richIngested = await core.ingestClipboard({
    type: 'rich',
    kind: 'rich',
    text: '路径漂移演示富文本片段：窗口移动后仍能读取缩略图',
    html: '<p>路径漂移演示富文本片段</p>',
    source: 'poll'
  });
  const rawEntry2 = readRaw().entries.find((entry) => entry.id === richIngested.entry.id);
  const stored2 = rawEntry2.thumbnail;
  const movedDir = path.join(baseDir, 'bug3-moved');
  fs.renameSync(userDataDir, movedDir);
  const movedCore = createAppCore({ userDataDir: movedDir });
  await movedCore.init();
  let portableThumbnailOk = false;
  try {
    const detail = await movedCore.getEntry(richIngested.entry.id);
    portableThumbnailOk = Boolean(detail && detail.thumbnailDataUrl);
  } catch (_) {
    portableThumbnailOk = false;
  }

  const restartCore = createAppCore({ userDataDir: movedDir });
  await restartCore.init();
  const thumbDir = path.join(movedDir, 'thumbnails');
  const filesOnDisk = fs.existsSync(thumbDir) ? fs.readdirSync(thumbDir) : [];
  const restartIndex = JSON.parse(fs.readFileSync(path.join(movedDir, 'index.json'), 'utf8'));
  const referenced = new Set(
    restartIndex.entries.map((entry) => entry.thumbnail).filter(Boolean).map((value) => path.basename(value))
  );
  const orphanFiles = filesOnDisk.filter((file) => !referenced.has(path.basename(file)));

  const fixed =
    Boolean(storedPath) &&
    !storedIsAbsolute &&
    !fileAfterDelete &&
    portableThumbnailOk &&
    orphanFiles.length === 0;
  return {
    name: 'bug3_thumbnail_lifecycle',
    reproduced: !fixed,
    details: {
      storedThumbnailPath: storedPath,
      storedIsAbsolute,
      fileExistsBeforeDelete: fileBefore,
      fileExistsAfterDelete: fileAfterDelete,
      movedDirectoryThumbnailReadable: portableThumbnailOk,
      orphanFilesAfterRestart: orphanFiles,
      richStoredPathBeforeMove: stored2
    }
  };
}

async function main() {
  const rootArg = argValue('user-data-dir');
  const baseDir = rootArg ? path.resolve(rootArg) : fs.mkdtempSync(path.join(os.tmpdir(), 'snippet-repro-'));
  fs.mkdirSync(baseDir, { recursive: true });
  const results = [];
  try {
    fs.rmSync(path.join(baseDir, 'bug1'), { recursive: true, force: true });
    results.push(await scenarioDedupPinCap(baseDir));
    fs.rmSync(path.join(baseDir, 'bug2'), { recursive: true, force: true });
    results.push(await scenarioSearchRace(baseDir));
    fs.rmSync(path.join(baseDir, 'bug3'), { recursive: true, force: true });
    fs.rmSync(path.join(baseDir, 'bug3-moved'), { recursive: true, force: true });
    results.push(await scenarioThumbnails(baseDir));
  } finally {
    if (!rootArg) {
      try {
        fs.rmSync(baseDir, { recursive: true, force: true });
      } catch (_) {
        /* ignore */
      }
    }
  }
  const summary = {
    workspace: ROOT,
    generatedAt: new Date().toISOString(),
    node: process.version,
    results,
    allFixed: results.every((result) => !result.reproduced),
    reproducedCount: results.filter((result) => result.reproduced).length
  };
  for (const result of results) {
    console.log(`[${result.reproduced ? 'DEFECT' : 'FIXED '}] ${result.name}`);
    console.log(`  ${JSON.stringify(result.details)}`);
  }
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
