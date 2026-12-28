'use strict';

/**
 * 批量 CSV 导出器（参考解）。
 *
 * 修复：
 * 1. 取消/失败/导出完成统一在 finally 中清理 exports 目录下全部 .tmp；
 * 2. 取消后状态复位为 idle、lastResult='cancelled'、进度归零；
 * 3. 通过 broadcast 回调广播给所有窗口（由 main.js 注入 broadcastToAll）；
 * 4. 每次开始导出前也清理历史残留 .tmp。
 */

const fs = require('fs');
const path = require('path');
const { csvEscape, delay } = require('./util');

const HEADER = 'id,title,status,priority,assignee,version,updated_at';

function cleanupTmpFiles(exportsDir) {
  let entries = [];
  try {
    entries = fs.readdirSync(exportsDir);
  } catch (_err) {
    return 0;
  }
  let removed = 0;
  for (const name of entries) {
    if (!name.endsWith('.tmp')) continue;
    try {
      fs.unlinkSync(path.join(exportsDir, name));
      removed++;
    } catch (_err) { /* ignore */ }
  }
  return removed;
}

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

  function cancelledError() {
    const err = new Error('导出已取消');
    err.code = 'EXPORT_CANCELLED';
    return err;
  }

  async function start() {
    if (state.status === 'exporting') {
      return { ok: false, code: 'EXPORT_BUSY', message: '已有导出任务正在进行', state: snapshot() };
    }
    fs.mkdirSync(exportsDir, { recursive: true });
    cleanupTmpFiles(exportsDir);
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

    try {
      await fs.promises.writeFile(tmpPath, HEADER + '\n', 'utf8');
      for (let i = 0; i < tickets.length; i += batchSize) {
        if (cancelRequested) throw cancelledError();
        const batch = tickets.slice(i, i + batchSize);
        const lines = batch.map((t) => [
          t.id, t.title, t.status, t.priority, t.assignee, t.version, t.updated_at
        ].map(csvEscape).join(','));
        await fs.promises.appendFile(tmpPath, lines.join('\n') + '\n', 'utf8');
        state.processed = Math.min(i + batch.length, tickets.length);
        emit();
        await delay(batchDelayMs);
      }
      if (cancelRequested) throw cancelledError();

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
      return { ok: true, state: snapshot() };
    } catch (err) {
      if (err && err.code === 'EXPORT_CANCELLED') {
        state = {
          status: 'idle',
          processed: 0,
          total: 0,
          file: null,
          lastResult: 'cancelled',
          error: null
        };
        return { ok: true, cancelled: true, state: snapshot() };
      }
      state = {
        status: 'idle',
        processed: 0,
        total: 0,
        file: null,
        lastResult: 'failed',
        error: err && err.message ? err.message : String(err)
      };
      return { ok: false, code: 'EXPORT_FAILED', message: state.error, state: snapshot() };
    } finally {
      cleanupTmpFiles(exportsDir);
      emit();
    }
  }

  function cancel() {
    if (state.status !== 'exporting') {
      return { ok: true, state: snapshot() };
    }
    cancelRequested = true;
    return { ok: true, cancelling: true, state: snapshot() };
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

module.exports = { createExporter, HEADER, cleanupTmpFiles };
