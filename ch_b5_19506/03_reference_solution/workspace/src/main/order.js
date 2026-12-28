'use strict';

/**
 * History ordering: most recently updated entry first. Ties fall back to
 * creation time and then id for deterministic output.
 */
function sortEntries(entries) {
  return (Array.isArray(entries) ? entries.slice() : []).sort((a, b) => {
    const updatedDiff = (b.updatedAt || 0) - (a.updatedAt || 0);
    if (updatedDiff !== 0) return updatedDiff;
    const createdDiff = (b.createdAt || 0) - (a.createdAt || 0);
    if (createdDiff !== 0) return createdDiff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

module.exports = { sortEntries };
