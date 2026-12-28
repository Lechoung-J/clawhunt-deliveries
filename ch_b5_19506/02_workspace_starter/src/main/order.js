'use strict';

/**
 * History ordering.
 */
function sortEntries(entries) {
  return (Array.isArray(entries) ? entries.slice() : []).sort((a, b) => {
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

module.exports = { sortEntries };
