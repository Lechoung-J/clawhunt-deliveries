'use strict';

const crypto = require('node:crypto');

/**
 * Canonical text normalization used for display and de-duplication.
 * NFKC, unified line endings, trim surrounding whitespace.
 */
function normalizeContent(value) {
  return String(value == null ? '' : value)
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .trim();
}

function stripHtml(html) {
  return String(html == null ? '' : html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"');
}

function extractClipText(clip) {
  if (!clip) return '';
  if (typeof clip.text === 'string' && clip.text.length > 0) return clip.text;
  if (typeof clip.html === 'string' && clip.html.length > 0) return stripHtml(clip.html);
  return '';
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Content fingerprint used for de-duplication.
 *
 * Text/rich clips are fingerprinted by their canonical visible text
 * (NFKC + unified newlines + trimmed), independent of capture source.
 * Image clips are fingerprinted by the SHA-256 of their image bytes.
 */
function clipFingerprint(clip) {
  if (!clip) return sha256Hex('text:');
  if (typeof clip.imageBase64 === 'string' && clip.imageBase64.length > 0) {
    const bytes = Buffer.from(clip.imageBase64, 'base64');
    return sha256Hex(`image:${sha256Hex(bytes)}`);
  }
  const canonicalText = normalizeContent(extractClipText(clip));
  return sha256Hex(`text:${canonicalText}`);
}

function slugifyQuery(query) {
  const normalized = normalizeContent(query)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return normalized || 'all';
}

module.exports = {
  normalizeContent,
  stripHtml,
  extractClipText,
  sha256Hex,
  clipFingerprint,
  slugifyQuery
};
