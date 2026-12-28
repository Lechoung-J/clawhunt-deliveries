'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const util = require('node:util');

/**
 * Independent verifier harness.
 *
 * Loads only the public workspace entry points documented in 01_task/TASK.md
 * and drives them through public APIs, IPC channels, files on disk and the
 * renderer controller DOM output. No private internal variables are read.
 */

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs = 2000, intervalMs = 15) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (predicate()) return true;
    if (Date.now() >= deadline) return false;
    await sleep(intervalMs);
  }
}

function normalizeText(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .trim();
}

function uniqueToken(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 10)}`;
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

function assertEqual(actual, expected, message) {
  if (!util.isDeepStrictEqual(actual, expected)) {
    throw new Error(
      `${message || 'Values differ'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

function assertIncludes(haystack, needle, message) {
  if (!String(haystack == null ? '' : haystack).includes(needle)) {
    throw new Error(`${message || 'Missing substring'}: ${JSON.stringify(needle)}`);
  }
}

function assertNotIncludes(haystack, needle, message) {
  if (String(haystack == null ? '' : haystack).includes(needle)) {
    throw new Error(`${message || 'Unexpected substring'}: ${JSON.stringify(needle)}`);
  }
}

async function assertRejects(fn, pattern, message) {
  let threw = false;
  let caught = null;
  try {
    await (typeof fn === 'function' ? fn() : fn);
  } catch (err) {
    threw = true;
    caught = err;
  }
  if (!threw) throw new Error(message || 'Expected operation to reject but it resolved');
  const text = caught && caught.message ? caught.message : String(caught);
  if (pattern && !pattern.test(text)) {
    throw new Error(`${message || 'Unexpected rejection'}: ${text}`);
  }
  return caught;
}

function requirePublic(workspaceDir, relativePath) {
  const full = path.join(workspaceDir, relativePath);
  if (!fs.existsSync(full)) {
    throw new Error(`Required workspace file missing: ${relativePath}`);
  }
  return require(full);
}

function loadWorkspace(workspaceDir) {
  const resolved = path.resolve(workspaceDir);
  const constants = requirePublic(resolved, 'src/shared/constants.js');
  const coreModule = requirePublic(resolved, 'src/main/core.js');
  const ipcModule = requirePublic(resolved, 'src/main/ipc.js');
  const shortcutsModule = requirePublic(resolved, 'src/main/shortcuts.js');
  const clipboardStreamModule = requirePublic(resolved, 'src/main/clipboardStream.js');
  const controllerModule = requirePublic(resolved, 'src/renderer/controller.js');
  if (!coreModule || typeof coreModule.createAppCore !== 'function') {
    throw new Error('src/main/core.js must export createAppCore');
  }
  if (!ipcModule || typeof ipcModule.registerIpcHandlers !== 'function') {
    throw new Error('src/main/ipc.js must export registerIpcHandlers');
  }
  if (!controllerModule || typeof controllerModule.createRendererController !== 'function') {
    throw new Error('src/renderer/controller.js must export createRendererController');
  }
  return {
    dir: resolved,
    fixturesDir: path.join(resolved, 'fixtures'),
    constants,
    coreModule,
    ipcModule,
    shortcutsModule,
    clipboardStreamModule,
    controllerModule
  };
}

let userDataCounter = 0;

function createTempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'snippet-verifier-'));
}

function cleanupTempRoot(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (_) {
    /* ignore */
  }
}

async function createCore(ctx, options = {}) {
  userDataCounter += 1;
  const userDataDir = options.userDataDir || path.join(ctx.tempRoot, `user-data-${userDataCounter}`);
  const core = ctx.ws.coreModule.createAppCore({
    userDataDir,
    fixtureDir: options.fixtureDir || ctx.ws.fixturesDir
  });
  const initResult = await core.init();
  return { core, userDataDir, initResult };
}

function readRawIndex(userDataDir) {
  const indexPath = path.join(userDataDir, 'index.json');
  return JSON.parse(fs.readFileSync(indexPath, 'utf8'));
}

function thumbnailAbs(userDataDir, stored) {
  if (!stored) return null;
  return path.isAbsolute(stored) ? stored : path.join(userDataDir, stored);
}

function listThumbnailFiles(userDataDir) {
  const dir = path.join(userDataDir, 'thumbnails');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
}

function assertNoOrphanThumbnails(userDataDir, message) {
  const index = readRawIndex(userDataDir);
  const referenced = new Set();
  for (const entry of index.entries) {
    if (!entry.thumbnail) continue;
    referenced.add(path.basename(thumbnailAbs(userDataDir, entry.thumbnail) || ''));
  }
  const orphan = listThumbnailFiles(userDataDir).filter((file) => !referenced.has(file));
  assert(
    orphan.length === 0,
    `${message || 'Orphan thumbnail files found'}: ${JSON.stringify(orphan)}`
  );
}

function createFakeElement() {
  return {
    innerHTML: '',
    textContent: '',
    value: '',
    dataset: {},
    attributes: {},
    listeners: {},
    addEventListener(type, fn) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      if (!this.listeners[type]) return;
      this.listeners[type] = this.listeners[type].filter((item) => item !== fn);
    },
    dispatch(type, event) {
      const payload = { ...(event || {}), target: (event && event.target) || this };
      for (const fn of this.listeners[type] || []) fn(payload);
    },
    getAttribute(name) {
      return this.attributes[name] == null ? null : this.attributes[name];
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    closest(selector) {
      for (let el = this; el; el = el.parentElement) {
        if (selector === '[data-action]' && el.getAttribute('data-action') !== null) return el;
        if (selector === '.snippet-row' && (el.getAttribute('class') || '').split(/\s+/).includes('snippet-row')) return el;
      }
      return null;
    }
  };
}

function createFakeElements() {
  return {
    searchInput: createFakeElement(),
    list: createFakeElement(),
    exportStatus: createFakeElement(),
    resultCount: createFakeElement(),
    detail: createFakeElement()
  };
}

function buildIpcBridge(ctx, core) {
  const handlers = new Map();
  const fakeIpcMain = {
    handle(channel, fn) {
      handlers.set(channel, fn);
    },
    removeHandler(channel) {
      handlers.delete(channel);
    }
  };
  const binding = ctx.ws.ipcModule.registerIpcHandlers(fakeIpcMain, core);
  const invoke = (channel, payload) =>
    Promise.resolve().then(() => {
      const fn = handlers.get(channel);
      if (!fn) throw new Error(`Missing IPC handler: ${channel}`);
      return fn({ sender: null }, payload);
    });
  const ch = ctx.ws.constants.IPC_CHANNELS;
  const api = {
    list: () => invoke(ch.LIST),
    get: (id) => invoke(ch.GET, { id }),
    search: (query, options = {}) =>
      invoke(ch.SEARCH, {
        query,
        requestId: options && options.requestId != null ? options.requestId : null
      }),
    remove: (id) => invoke(ch.DELETE, { id }),
    exportHistory: (query) => invoke(ch.EXPORT, { query }),
    ingest: (clip) => invoke(ch.INGEST, clip),
    getState: () => invoke(ch.STATE)
  };
  return {
    handlers,
    binding,
    channels: binding.channels.slice(),
    invoke,
    api,
    dispose() {
      binding.dispose();
    }
  };
}

function readExportPayload(userDataDir, exportResult) {
  const absolute = path.isAbsolute(exportResult.file)
    ? exportResult.file
    : path.join(userDataDir, exportResult.file);
  return { absolute, payload: JSON.parse(fs.readFileSync(absolute, 'utf8')) };
}

function countSnippetRows(innerHtml) {
  const matches = String(innerHtml || '').match(/<article class="snippet-row/g);
  return matches ? matches.length : 0;
}

// Each scenario creates its own user data. Run every scenario even after an assertion fails.
async function runScenarios(ctx, scenarios) {
  const evidence = {};
  const failures = [];
  for (const [name, run] of Object.entries(scenarios)) {
    try {
      evidence[name] = { status: 'passed', result: await run(ctx) };
    } catch (err) {
      evidence[name] = { status: 'failed', message: err.message, stack: err.stack };
      failures.push(`${name}: ${err.message}`);
    }
  }
  if (failures.length) throw Object.assign(new Error(failures.join(' | ')), { evidence });
  return evidence;
}

module.exports = {
  runScenarios,
  TINY_PNG_BASE64,
  sleep,
  waitFor,
  normalizeText,
  uniqueToken,
  assert,
  assertEqual,
  assertIncludes,
  assertNotIncludes,
  assertRejects,
  loadWorkspace,
  createTempRoot,
  cleanupTempRoot,
  createCore,
  readRawIndex,
  thumbnailAbs,
  listThumbnailFiles,
  assertNoOrphanThumbnails,
  createFakeElement,
  createFakeElements,
  buildIpcBridge,
  readExportPayload,
  countSnippetRows
};
