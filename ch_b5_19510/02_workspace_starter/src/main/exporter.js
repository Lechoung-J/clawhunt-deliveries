'use strict';

/**
 * 批量 CSV 导出器。
 */

const fs = require('fs');
const path = require('path');
const { csvEscape, delay } = require('./util');

const HEADER = 'id,title,status,priority,assignee,version,updated_at';

function createExporter({ store, exportsDir, broadcast }) {
  let state = {
    status: 'idle',
    processed: 0,
    total: 0,
    file: null,
    lastResult: null,
    error: null
  };
  let cancelRequested = false;

  const batchSize = Math.max(1, Number(process.env.TICKET_DESK_EXPORT_BATCH_SIZE || 20));
  const batchDelayMs = Math.max(0, Number(process.env.TICKET_DESK_EXPORT_BATCH_DELAY_MS || 40));

  function snapshot() {
    return { ...state };
  }

  function emit() {
    if (typeof broadcast === 'function') {
      try { broadcast(snapshot()); } catch (_err) { /* ignore */ }
    }
  }

  async function start() {
    if (state.status === 'exporting') {
      return { ok: false, code: 'EXPORT_BUSY', message: '已有导出任务正在进行', state: snapshot() };
    }
    fs.mkdirSync(exportsDir, { recursive: true });
    cancelRequested = false;

    const tickets = store.getAllTicketsForExport();
    const tmpPath = path.join(exportsDir, `tickets-export-${Date.now()}.csv.tmp`);
    state = {
      status: 'exporting',
      processed: 0,
      total: tickets.length,
      file: null,
      lastResult: null,
      error: null
    };
    emit();

    await fs.promises.writeFile(tmpPath, HEADER + '\n', 'utf8');
    for (let i = 0; i < tickets.length; i += batchSize) {
      if (cancelRequested) {
        return { ok: true, state: snapshot() };
      }
      const batch = tickets.slice(i, i + batchSize);
      const lines = batch.map((t) => [
        t.id, t.title, t.status, t.priority, t.assignee, t.version, t.updated_at
      ].map(csvEscape).join(','));
      await fs.promises.appendFile(tmpPath, lines.join('\n') + '\n', 'utf8');
      state.processed = Math.min(i + batch.length, tickets.length);
      emit();
      await delay(batchDelayMs);
    }

    if (cancelRequested) {
      return { ok: true, state: snapshot() };
    }

    const finalPath = tmpPath.replace(/\.tmp$/, '');
    await fs.promises.rename(tmpPath, finalPath);
    state = {
      status: 'idle',
      processed: tickets.length,
      total: tickets.length,
      file: finalPath,
      lastResult: 'completed',
      error: null
    };
    emit();
    return { ok: true, state: snapshot() };
  }

  function cancel() {
    if (state.status !== 'exporting') {
      return { ok: true, state: snapshot() };
    }
    cancelRequested = true;
    return { ok: true, state: snapshot() };
  }

  function getStatus() {
    return { ok: true, state: snapshot() };
  }

  return {
    start,
    cancel,
    getStatus,
    getState: snapshot
  };
}

module.exports = { createExporter, HEADER };
