'use strict';

const { resolveSearchDelay, wait } = require('./searchLatency');
const { slugifyQuery } = require('../shared/normalize');

function matchesQuery(entry, needle) {
  if (!needle) return true;
  const haystack = `${entry.title || ''}\n${entry.content || ''}\n${entry.kind || ''}`.toLowerCase();
  return haystack.includes(needle);
}

function buildExportState(query, results) {
  const normalizedQuery = String(query == null ? '' : query).trim();
  return {
    query: normalizedQuery,
    count: results.length,
    entryIds: results.map((entry) => entry.id),
    ready: true,
    file: `exports/snippets-${slugifyQuery(normalizedQuery)}.json`,
    generatedAt: Date.now()
  };
}

async function runSearch({ entries, query, requestId }) {
  const normalizedQuery = String(query == null ? '' : query).trim();
  const delayMs = resolveSearchDelay(normalizedQuery);
  const startedAt = Date.now();
  await wait(delayMs);
  const needle = normalizedQuery.toLowerCase();
  const results = (Array.isArray(entries) ? entries : []).filter((entry) => matchesQuery(entry, needle));
  return {
    requestId: requestId == null ? null : requestId,
    query: normalizedQuery,
    results,
    exportState: buildExportState(normalizedQuery, results),
    simulatedDelayMs: delayMs,
    tookMs: Date.now() - startedAt
  };
}

module.exports = {
  matchesQuery,
  buildExportState,
  runSearch
};
