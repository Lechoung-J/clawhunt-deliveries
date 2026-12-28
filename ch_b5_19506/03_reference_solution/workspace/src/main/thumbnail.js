'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createPlaceholderPng } = require('./png');
const { THUMBNAIL_DIR } = require('../shared/constants');

/**
 * Thumbnail storage helper.
 *
 * Thumbnail paths persisted in the history index are always POSIX-style paths
 * relative to the Electron userData directory (e.g. "thumbnails/clip-1.png").
 */
function createThumbnailService({ userDataDir }) {
  const resolvedUserData = path.resolve(userDataDir);
  const thumbnailDir = path.join(resolvedUserData, THUMBNAIL_DIR);

  function ensureThumbnailDir() {
    fs.mkdirSync(thumbnailDir, { recursive: true });
  }

  function toStoredThumbnailPath(absPath) {
    if (!absPath) return null;
    if (!path.isAbsolute(absPath)) {
      return String(absPath).replace(/\\/g, '/');
    }
    const rel = path.relative(resolvedUserData, path.resolve(absPath));
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('thumbnail path must live inside userDataDir');
    }
    return rel.split(path.sep).join('/');
  }

  function resolveAbsolute(storedPath) {
    if (!storedPath) return null;
    if (path.isAbsolute(storedPath)) return storedPath;
    const abs = path.resolve(resolvedUserData, storedPath);
    const rel = path.relative(resolvedUserData, abs);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
    return abs;
  }

  /**
   * Normalize a persisted thumbnail reference (including legacy absolute
   * paths) into a portable relative path, or null if the file is missing.
   */
  function normalizeStoredPath(storedPath) {
    if (!storedPath) return null;
    const raw = String(storedPath);
    let candidateRel = null;

    if (path.isAbsolute(raw)) {
      const abs = path.resolve(raw);
      const relToUser = path.relative(resolvedUserData, abs);
      if (relToUser && !relToUser.startsWith('..') && !path.isAbsolute(relToUser)) {
        candidateRel = relToUser.split(path.sep).join('/');
      } else {
        const base = path.basename(abs);
        if (fs.existsSync(path.join(thumbnailDir, base))) {
          candidateRel = `${THUMBNAIL_DIR}/${base}`;
        }
      }
    } else {
      const posix = raw.replace(/\\/g, '/');
      const abs = path.resolve(resolvedUserData, raw);
      const relToUser = path.relative(resolvedUserData, abs);
      if (relToUser && !relToUser.startsWith('..') && !path.isAbsolute(relToUser)) {
        candidateRel = relToUser.split(path.sep).join('/');
      } else {
        const base = path.basename(posix);
        if (fs.existsSync(path.join(thumbnailDir, base))) {
          candidateRel = `${THUMBNAIL_DIR}/${base}`;
        }
      }
    }

    if (!candidateRel || !candidateRel.startsWith(`${THUMBNAIL_DIR}/`)) {
      const base = path.basename(raw);
      if (!base) return null;
      candidateRel = fs.existsSync(path.join(thumbnailDir, base))
        ? `${THUMBNAIL_DIR}/${base}`
        : null;
    }
    if (!candidateRel) return null;
    const absCandidate = path.join(resolvedUserData, candidateRel);
    if (!fs.existsSync(absCandidate)) {
      const base = path.basename(candidateRel);
      if (fs.existsSync(path.join(thumbnailDir, base))) {
        return `${THUMBNAIL_DIR}/${base}`;
      }
      return null;
    }
    return candidateRel;
  }

  async function createForClip({ entry, clip }) {
    const kind = entry.kind;
    if (!clip || (!clip.imageBase64 && kind === 'text')) {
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
    normalizeStoredPath,
    createForClip,
    toDataUrl,
    removeStored
  };
}

module.exports = { createThumbnailService };
