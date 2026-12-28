'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  SCHEMA_VERSION,
  INDEX_FILE,
  THUMBNAIL_DIR,
  EXPORT_DIR
} = require('../shared/constants');
const { clipFingerprint } = require('../shared/normalize');

let tempCounter = 0;

/**
 * JSON index persistence with seed fixtures.
 *
 * The index is a single JSON document under the user data directory. Writes
 * use a same-directory temporary file followed by rename so a crash never
 * leaves a truncated index.
 */
class HistoryStore {
  constructor(options = {}) {
    if (!options.userDataDir) throw new Error('HistoryStore requires userDataDir');
    this.userDataDir = path.resolve(options.userDataDir);
    this.fixtureDir = options.fixtureDir
      ? path.resolve(options.fixtureDir)
      : path.resolve(__dirname, '..', '..', 'fixtures');
    this.indexPath = path.join(this.userDataDir, INDEX_FILE);
    this.thumbnailDir = path.join(this.userDataDir, THUMBNAIL_DIR);
    this.exportDir = path.join(this.userDataDir, EXPORT_DIR);
    this.toStoredThumbnailPath = options.toStoredThumbnailPath || ((absPath) => absPath);
  }

  ensureDirs() {
    fs.mkdirSync(this.userDataDir, { recursive: true });
    fs.mkdirSync(this.thumbnailDir, { recursive: true });
    fs.mkdirSync(this.exportDir, { recursive: true });
  }

  init() {
    this.ensureDirs();
    if (!fs.existsSync(this.indexPath)) {
      this.seedFromFixtures();
    }
    return this.loadState();
  }

  seedFromFixtures() {
    const fixtureFile = path.join(this.fixtureDir, 'seed-entries.json');
    if (!fs.existsSync(fixtureFile)) {
      this.saveState({ schemaVersion: SCHEMA_VERSION, entries: [] });
      return;
    }
    const fixture = JSON.parse(fs.readFileSync(fixtureFile, 'utf8'));
    const seedThumbDir = path.join(this.fixtureDir, 'seed-thumbnails');
    const entries = [];
    for (const item of fixture.entries || []) {
      let storedThumb = null;
      if (item.thumbnail) {
        const src = path.join(seedThumbDir, item.thumbnail);
        const dest = path.join(this.thumbnailDir, path.basename(item.thumbnail));
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
          storedThumb = this.toStoredThumbnailPath(dest);
        }
      }
      entries.push({
        id: item.id,
        kind: item.kind,
        title: item.title || '',
        content: item.content || '',
        contentHash: clipFingerprint({ text: item.content || '', source: 'seed' }),
        thumbnail: storedThumb,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        source: 'seed'
      });
    }
    this.saveState({ schemaVersion: SCHEMA_VERSION, entries });
  }

  loadState() {
    if (!fs.existsSync(this.indexPath)) {
      return { schemaVersion: SCHEMA_VERSION, entries: [] };
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(this.indexPath, 'utf8'));
    } catch (err) {
      throw new Error(`CORRUPT_INDEX: ${err.message}`);
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) {
      throw new Error('CORRUPT_INDEX: entries array missing');
    }
    return {
      schemaVersion: parsed.schemaVersion || SCHEMA_VERSION,
      entries: parsed.entries
    };
  }

  saveState(state) {
    this.ensureDirs();
    const payload = {
      schemaVersion: state.schemaVersion || SCHEMA_VERSION,
      entries: Array.isArray(state.entries) ? state.entries : []
    };
    tempCounter += 1;
    const tmpPath = `${this.indexPath}.${process.pid}.${Date.now()}.${tempCounter}.tmp`;
    const json = `${JSON.stringify(payload, null, 2)}\n`;
    let fd = null;
    try {
      fd = fs.openSync(tmpPath, 'w');
      fs.writeSync(fd, json, 0, 'utf8');
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = null;
      fs.renameSync(tmpPath, this.indexPath);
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
    return payload;
  }

  resolveUserPath(relativeOrAbsolute) {
    if (!relativeOrAbsolute) return null;
    return path.isAbsolute(relativeOrAbsolute)
      ? relativeOrAbsolute
      : path.join(this.userDataDir, relativeOrAbsolute);
  }
}

module.exports = { HistoryStore };
