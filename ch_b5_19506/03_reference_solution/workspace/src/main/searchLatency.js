'use strict';

/**
 * Deterministic simulated query latency for the local history search.
 *
 * In production the search would hit a database or an indexing worker whose
 * latency varies per query. For reproducible local builds and automated
 * verification this module maps query keywords to deterministic delays.
 *
 * Override with the environment variable SNIPPET_SEARCH_DELAYS, a JSON object
 * mapping substrings (matched longest-first) to milliseconds, e.g.:
 *   SNIPPET_SEARCH_DELAYS='{"default":0,"legacy":300,"new":25}'
 */

const DEFAULT_RULES = [
  { pattern: /legacy|slow|旧/i, delayMs: 400 },
  { pattern: /new|fast|新/i, delayMs: 25 }
];
const DEFAULT_DELAY_MS = 40;

function parseProfile(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch (_) {
    return null;
  }
  return null;
}

function resolveDelayFromProfile(query, profile) {
  const q = String(query == null ? '' : query).toLowerCase();
  let bestKey = null;
  let bestValue = null;
  for (const [key, value] of Object.entries(profile)) {
    if (key === 'default') continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const k = key.toLowerCase();
    if (k.length > 0 && q.includes(k)) {
      if (bestKey === null || k.length > bestKey.length) {
        bestKey = k;
        bestValue = value;
      }
    }
  }
  if (bestValue !== null) return Math.max(0, bestValue);
  if (typeof profile.default === 'number' && Number.isFinite(profile.default)) {
    return Math.max(0, profile.default);
  }
  return null;
}

function resolveSearchDelay(query, profile) {
  const active = profile || parseProfile(process.env.SNIPPET_SEARCH_DELAYS);
  if (active) {
    const fromProfile = resolveDelayFromProfile(query, active);
    if (fromProfile !== null) return fromProfile;
  }
  const q = String(query == null ? '' : query);
  for (const rule of DEFAULT_RULES) {
    if (rule.pattern.test(q)) return rule.delayMs;
  }
  return DEFAULT_DELAY_MS;
}

function wait(ms) {
  const delayMs = Math.max(0, Number(ms) || 0);
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

module.exports = {
  resolveSearchDelay,
  parseProfile,
  wait
};
