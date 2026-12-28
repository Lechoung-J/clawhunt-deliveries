'use strict';

const fs = require('node:fs');

function loadClipboardStream(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const events = Array.isArray(raw) ? raw : raw && Array.isArray(raw.events) ? raw.events : null;
  if (!events) throw new Error('INVALID_CLIPBOARD_STREAM');
  return events.map((event, index) => {
    if (!event || typeof event !== 'object' || !event.clip || typeof event.clip !== 'object') {
      throw new Error(`INVALID_CLIPBOARD_EVENT:${index}`);
    }
    return {
      atMs: Number(event.atMs || 0),
      note: event.note || '',
      clip: { ...event.clip }
    };
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

/**
 * Replay simulated clipboard events in order. Each event is handed to the
 * ingest callback; results are returned in event order.
 */
async function replayClipboardStream(events, ingest, options = {}) {
  if (typeof ingest !== 'function') throw new Error('ingest callback is required');
  const gapMs = typeof options.gapMs === 'number' ? options.gapMs : 0;
  const sleepFn = options.sleep || sleep;
  const results = [];
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (gapMs > 0) await sleepFn(gapMs);
    results.push(await ingest(event.clip, event));
  }
  return results;
}

module.exports = {
  loadClipboardStream,
  replayClipboardStream
};
