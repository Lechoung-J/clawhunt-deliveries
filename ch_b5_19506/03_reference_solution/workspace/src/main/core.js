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

let stageCounter = 0;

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

  let mutationChain = Promise.resolve();
  function withMutationLock(fn) {
    const run = mutationChain.then(fn, fn);
    mutationChain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function nextTimestamp(entries) {
    let maxTs = 0;
    for (const entry of entries) {
      if (entry.updatedAt && entry.updatedAt > maxTs) maxTs = entry.updatedAt;
      if (entry.createdAt && entry.createdAt > maxTs) maxTs = entry.createdAt;
    }
    return Math.max(Date.now(), maxTs + 1);
  }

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

  function thumbnailBasename(storedPath) {
    if (!storedPath) return null;
    const abs = thumbnails.resolveAbsolute(storedPath);
    return abs ? path.basename(abs) : null;
  }

  function stageRemoval(storedPath) {
    if (!storedPath) return null;
    const absPath = thumbnails.resolveAbsolute(storedPath);
    if (!absPath || !fs.existsSync(absPath)) return null;
    stageCounter += 1;
    const stagedPath = path.join(
      thumbnails.thumbnailDir,
      `.deleting-${process.pid}-${Date.now()}-${stageCounter}-${path.basename(absPath)}`
    );
    fs.renameSync(absPath, stagedPath);
    return { absPath, stagedPath };
  }

  function rollbackStaged(stagedList) {
    for (let i = stagedList.length - 1; i >= 0; i -= 1) {
      const item = stagedList[i];
      try {
        if (fs.existsSync(item.stagedPath)) fs.renameSync(item.stagedPath, item.absPath);
      } catch (_) {
        /* ignore rollback failure */
      }
    }
  }

  function finalizeStaged(stagedList) {
    for (const item of stagedList) {
      try {
        fs.unlinkSync(item.stagedPath);
      } catch (err) {
        if (err && err.code !== 'ENOENT') {
          /* leave staged file for startup orphan sweep */
        }
      }
    }
  }

  /**
   * Sort, cap to MAX_HISTORY, and remove thumbnails of evicted entries.
   * Thumbnail files for evicted entries are renamed out of the live namespace
   * before the index commit and unlinked after it; a failed index write
   * restores the staged files.
   */
  function commitEntries(state, entries) {
    const sorted = sortEntries(entries);
    const kept = sorted.slice(0, MAX_HISTORY);
    const evicted = sorted.slice(MAX_HISTORY);
    const keptThumbs = new Set(kept.map((entry) => thumbnailBasename(entry.thumbnail)).filter(Boolean));
    const staged = [];
    try {
      for (const entry of evicted) {
        const base = thumbnailBasename(entry.thumbnail);
        if (!base || keptThumbs.has(base)) continue;
        if (staged.some((item) => path.basename(item.absPath) === base)) continue;
        const item = stageRemoval(entry.thumbnail);
        if (item) staged.push(item);
      }
      store.saveState({ ...state, entries: kept });
    } catch (err) {
      rollbackStaged(staged);
      throw err;
    }
    finalizeStaged(staged);
    return kept;
  }

  const api = {
    async init() {
      return withMutationLock(async () => {
        store.init();
        const state = store.loadState();
        let changed = false;
        const repaired = state.entries.map((entry) => {
          if (!entry.thumbnail) return entry;
          const normalized = thumbnails.normalizeStoredPath(entry.thumbnail);
          if (normalized !== entry.thumbnail) {
            changed = true;
            return { ...entry, thumbnail: normalized };
          }
          return entry;
        });
        const sorted = sortEntries(repaired);
        let finalEntries = sorted;
        if (sorted.length > MAX_HISTORY) {
          finalEntries = sorted.slice(0, MAX_HISTORY);
          changed = true;
        }
        if (changed) {
          store.saveState({ ...state, entries: finalEntries });
        }

        thumbnails.ensureThumbnailDir();
        const referenced = new Set(
          finalEntries.map((entry) => thumbnailBasename(entry.thumbnail)).filter(Boolean)
        );
        let removedOrphans = 0;
        for (const dirent of fs.readdirSync(thumbnails.thumbnailDir, { withFileTypes: true })) {
          if (!dirent.isFile()) continue;
          if (referenced.has(dirent.name)) continue;
          try {
            fs.unlinkSync(path.join(thumbnails.thumbnailDir, dirent.name));
            removedOrphans += 1;
          } catch (err) {
            if (err && err.code !== 'ENOENT') throw err;
          }
        }
        return {
          entryCount: finalEntries.length,
          removedOrphans,
          repaired: changed
        };
      });
    },

    async ingestClipboard(rawClip) {
      const clip = rawClip && typeof rawClip === 'object' ? rawClip : {};
      if (isClipEmpty(clip)) {
        throw new Error('EMPTY_CLIP');
      }
      const source = clip.source ? String(clip.source) : 'clipboard';
      const fingerprint = clipFingerprint(clip);

      return withMutationLock(async () => {
        const state = store.loadState();
        const existing = state.entries.find((entry) => entry.contentHash === fingerprint);
        if (existing) {
          existing.updatedAt = nextTimestamp(state.entries);
          existing.lastSource = source;
          const kept = commitEntries(state, state.entries);
          return {
            entry: toPublicEntry(existing),
            deduped: true,
            total: kept.length
          };
        }

        const now = nextTimestamp(state.entries);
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

        try {
          const thumbAbs = await thumbnails.createForClip({ entry, clip });
          if (thumbAbs) {
            entry.thumbnail = thumbnails.toStoredThumbnailPath(thumbAbs);
          }
          const kept = commitEntries(state, [...state.entries, entry]);
          return {
            entry: toPublicEntry(entry),
            deduped: false,
            total: kept.length
          };
        } catch (err) {
          if (entry.thumbnail) {
            try {
              thumbnails.removeStored(entry.thumbnail);
            } catch (_) {
              /* ignore cleanup failure */
            }
          }
          throw err;
        }
      });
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
      return withMutationLock(async () => {
        const state = store.loadState();
        const target = state.entries.find((entry) => entry.id === id);
        if (!target) throw new Error(`ENTRY_NOT_FOUND:${id}`);
        const remaining = state.entries.filter((entry) => entry.id !== id);
        const targetBase = thumbnailBasename(target.thumbnail);
        const stillReferenced =
          targetBase !== null &&
          remaining.some((entry) => thumbnailBasename(entry.thumbnail) === targetBase);

        let staged = null;
        if (target.thumbnail && !stillReferenced) {
          staged = stageRemoval(target.thumbnail);
        }
        try {
          store.saveState({ ...state, entries: remaining });
        } catch (err) {
          if (staged) rollbackStaged([staged]);
          throw err;
        }
        if (staged) finalizeStaged([staged]);
        return {
          ok: true,
          id,
          removedThumbnail: Boolean(staged),
          total: remaining.length
        };
      });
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
