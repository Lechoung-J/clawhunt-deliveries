'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createPlaceholderPng } = require('./png');
const { THUMBNAIL_DIR } = require('../shared/constants');

/**
 * Thumbnail storage helper.
 */
function createThumbnailService({ userDataDir }) {
  const thumbnailDir = path.join(userDataDir, THUMBNAIL_DIR);

  function ensureThumbnailDir() {
    fs.mkdirSync(thumbnailDir, { recursive: true });
  }

  /**
   * Convert a thumbnail file's absolute path into the path persisted in the
   * history index.
   */
  function toStoredThumbnailPath(absPath) {
    return absPath;
  }

  function resolveAbsolute(storedPath) {
    if (!storedPath) return null;
    if (path.isAbsolute(storedPath)) return storedPath;
    return path.join(userDataDir, storedPath);
  }

  async function createForClip({ entry, clip }) {
    const kind = entry.kind;
    if (!clip || (!clip.imageBase64 && kind === 'text')) {
      // Always yield once so concurrent callers interleave like real I/O.
      await Promise.resolve();
      return null;
    }
    ensureThumbnailDir();
    const absPath = path.join(thumbnailDir, `${entry.id}.png`);
    if (clip && typeof clip.imageBase64 === 'string' && clip.imageBase64.length > 0) {
      const bytes = Buffer.from(clip.imageBase64, 'base64');
      await fs.promises.writeFile(absPath, bytes);
      return absPath;
    }
    if (kind === 'image' || kind === 'rich') {
      const png = createPlaceholderPng(entry.content || entry.id);
      await fs.promises.writeFile(absPath, png);
      return absPath;
    }
    await Promise.resolve();
    return null;
  }

  function toDataUrl(storedPath) {
    try {
      const abs = resolveAbsolute(storedPath);
      if (!abs || !fs.existsSync(abs)) return null;
      const bytes = fs.readFileSync(abs);
      if (!bytes.length) return null;
      return `data:image/png;base64,${bytes.toString('base64')}`;
    } catch (_) {
      return null;
    }
  }

  function removeStored(storedPath) {
    const abs = resolveAbsolute(storedPath);
    if (!abs) return false;
    try {
      fs.unlinkSync(abs);
      return true;
    } catch (err) {
      if (err && err.code === 'ENOENT') return false;
      throw err;
    }
  }

  return {
    thumbnailDir,
    ensureThumbnailDir,
    toStoredThumbnailPath,
    resolveAbsolute,
    createForClip,
    toDataUrl,
    removeStored
  };
}

module.exports = { createThumbnailService };
