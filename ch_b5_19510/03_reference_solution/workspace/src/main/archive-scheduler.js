'use strict';

/**
 * 模拟定时归档触发器。
 *
 * - 默认关闭周期触发，由界面“执行定时归档扫描”按钮或 archive.run / archive.scan
 *   IPC 手动触发；
 * - 设置环境变量 TICKET_DESK_ARCHIVE_TICK_MS（毫秒）后，会按固定间隔自动执行
 *   一次归档扫描，用于模拟离线归档台的定时归档任务。
 */

function createArchiveScheduler({ store, tickMs }) {
  let timer = null;
  let running = false;

  let notify = () => {};

  function onArchived(listener) {
    notify = listener;
  }

  async function runArchive(ticketId) {
    const result = await store.archiveTicket(ticketId);
    if (result.ok && !result.skipped && result.ticket) notify(result.ticket);
    return result;
  }

  async function runScan() {
    if (running) {
      return { ok: false, code: 'ARCHIVE_SCAN_BUSY', message: '归档扫描正在进行' };
    }
    running = true;
    try {
      return await store.archiveScan(runArchive);
    } finally {
      running = false;
    }
  }

  function start() {
    const interval = Number(tickMs);
    if (!Number.isFinite(interval) || interval <= 0) return;
    if (timer) return;
    timer = setInterval(() => {
      runScan().catch((err) => {
        console.error('[archive-scheduler] scan failed:', err && err.stack ? err.stack : err);
      });
    }, interval);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return { onArchived, runArchive, runScan, start, stop };
}

module.exports = { createArchiveScheduler };
