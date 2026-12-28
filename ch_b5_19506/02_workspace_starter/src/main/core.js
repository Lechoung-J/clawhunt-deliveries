'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  MAX_HISTORY,
  SCHEMA_VERSION,
  EXPORT_DIR
} = require('../shared/constants');
const {
  normalizeContent,
  extractClipText,
  clipFingerprint,
  slugifyQuery
} = require('../shared/normalize');
const { HistoryStore } = require('./store');
const { createThumbnailService } = require('./thumbnail');
const { sortEntries } = require('./order');
const { runSearch, matchesQuery } = require('./search');

function makeId() {
  return `clip-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function isClipEmpty(clip) {
  if (!clip || typeof clip !== 'object') return true;
  if (typeof clip.imageBase64 === 'string' && clip.imageBase64.length > 0) return false;
  return normalizeContent(extractClipText(clip)).length === 0;
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  const json = `${JSON.stringify(data, null, 2)}\n`;
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'w');
    fs.writeSync(fd, json, 0, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch (_) {
        /* ignore */
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch (_) {
      /* ignore */
    }
    throw err;
  }
}

function createAppCore(options = {}) {
  const { userDataDir, fixtureDir } = options;
  if (!userDataDir) throw new Error('createAppCore requires userDataDir');

  const thumbnails = createThumbnailService({ userDataDir });
  const store = new HistoryStore({
    userDataDir,
    fixtureDir,
    toStoredThumbnailPath: (absPath) => thumbnails.toStoredThumbnailPath(absPath)
  });

  function toPublicEntry(entry) {
    return {
      ...entry,
      thumbnailDataUrl: entry.thumbnail ? thumbnails.toDataUrl(entry.thumbnail) : null
    };
  }

  function toExportEntry(entry) {
    return {
      id: entry.id,
      kind: entry.kind,
      title: entry.title,
      content: entry.content,
      contentHash: entry.contentHash,
      thumbnail: entry.thumbnail,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      source: entry.source
    };
  }

  const api = {
    async init() {
      store.init();
      const state = store.loadState();
      return { entryCount: state.entries.length };
    },

    async ingestClipboard(rawClip) {
      const clip = rawClip && typeof rawClip === 'object' ? rawClip : {};
      if (isClipEmpty(clip)) {
        throw new Error('EMPTY_CLIP');
      }
      const source = clip.source ? String(clip.source) : 'clipboard';
      const fingerprint = clipFingerprint(clip);

      const snapshot = store.loadState();
      const existing = snapshot.entries.find((entry) => entry.contentHash === fingerprint);
      if (existing) {
        existing.updatedAt = Date.now();
        existing.lastSource = source;
        store.saveState(snapshot);
        return {
          entry: toPublicEntry(existing),
          deduped: true,
          total: snapshot.entries.length
        };
      }

      const now = Date.now();
      const id = makeId();
      const kind = clip.kind || clip.type || (clip.imageBase64 ? 'image' : clip.html ? 'rich' : 'text');
      const text = normalizeContent(extractClipText(clip));
      const entry = {
        id,
        kind,
        title: text ? text.slice(0, 18) : '[图片片段]',
        content: text || '[图片片段]',
        contentHash: fingerprint,
        thumbnail: null,
        createdAt: now,
        updatedAt: now,
        source
      };

      const thumbAbs = await thumbnails.createForClip({ entry, clip });
      if (thumbAbs) {
        entry.thumbnail = thumbnails.toStoredThumbnailPath(thumbAbs);
      }

      const latest = store.loadState();
      if (latest.entries.length >= MAX_HISTORY) {
        latest.entries = latest.entries.slice(0, MAX_HISTORY);
      }
      latest.entries.unshift(entry);
      store.saveState(latest);

      return {
        entry: toPublicEntry(entry),
        deduped: false,
        total: latest.entries.length
      };
    },

    async listEntries() {
      const state = store.loadState();
      return sortEntries(state.entries).map(toPublicEntry);
    },

    async getEntry(id) {
      const state = store.loadState();
      const entry = state.entries.find((item) => item.id === id);
      if (!entry) throw new Error(`ENTRY_NOT_FOUND:${id}`);
      return toPublicEntry(entry);
    },

    async search(query, searchOptions = {}) {
      const state = store.loadState();
      const sorted = sortEntries(state.entries);
      const response = await runSearch({
        entries: sorted,
        query,
        requestId: searchOptions && searchOptions.requestId
      });
      return {
        ...response,
        results: response.results.map(toPublicEntry)
      };
    },

    async deleteEntry(id) {
      const state = store.loadState();
      const exists = state.entries.some((entry) => entry.id === id);
      if (!exists) throw new Error(`ENTRY_NOT_FOUND:${id}`);
      state.entries = state.entries.filter((entry) => entry.id !== id);
      store.saveState(state);
      return {
        ok: true,
        id,
        removedThumbnail: false,
        total: state.entries.length
      };
    },

    async exportHistory(query) {
      const normalizedQuery = String(query == null ? '' : query).trim();
      const state = store.loadState();
      const sorted = sortEntries(state.entries);
      const needle = normalizedQuery.toLowerCase();
      const matches = needle
        ? sorted.filter((entry) => matchesQuery(entry, needle))
        : sorted;
      const file = `${EXPORT_DIR}/snippets-${slugifyQuery(normalizedQuery)}.json`;
      const absPath = path.join(store.userDataDir, file);
      writeJsonAtomic(absPath, {
        schemaVersion: SCHEMA_VERSION,
        query: normalizedQuery,
        exportedAt: new Date().toISOString(),
        count: matches.length,
        entries: matches.map(toExportEntry)
      });
      return {
        ok: true,
        query: normalizedQuery,
        count: matches.length,
        file
      };
    },

    async getState() {
      const state = store.loadState();
      return {
        entryCount: state.entries.length,
        maxHistory: MAX_HISTORY,
        schemaVersion: state.schemaVersion || SCHEMA_VERSION
      };
    }
  };

  return api;
}

module.exports = {
  createAppCore,
  writeJsonAtomic
};
