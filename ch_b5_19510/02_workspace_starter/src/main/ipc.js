'use strict';

/**
 * 主进程 IPC 处理。
 */

const { ipcMain, BrowserWindow } = require('electron');
const store = require('./store');
const windowManager = require('./window-manager');

function senderWindowId(event) {
  const win = BrowserWindow.fromWebContents(event.sender);
  return win ? win.id : null;
}

function normalizeError(err) {
  const message = err && err.message ? err.message : String(err);
  if (err && (err.errcode === 5 || /database is locked|SQLITE_BUSY/i.test(message))) {
    return { code: 'SQLITE_BUSY', message: `SQLITE_BUSY: ${message}` };
  }
  return { code: (err && err.code) || 'INTERNAL', message };
}

function createIpc({ exporter, archiveScheduler }) {
  let detailIpcRegistered = false;

  function sendResponse(event, reqId, result) {
    if (!event.sender.isDestroyed()) {
      event.sender.send('td:response', { id: reqId, result });
    }
  }

  function dispatch(event, req) {
    if (!req || typeof req.method !== 'string') return;
    Promise.resolve()
      .then(() => handle(event, req.method, req.args || []))
      .then((result) => sendResponse(event, req.id, result))
      .catch((err) => {
        console.error('[ipc] unhandled error in', req.method, ':', err && err.stack ? err.stack : err);
        sendResponse(event, req.id, { ok: false, ...normalizeError(err) });
      });
  }

  async function handle(event, method, args) {
    const windowId = senderWindowId(event);
    switch (method) {
      // ---------- 基础通道 ----------
      case 'tickets.list':
        return store.listTickets();
      case 'tickets.get':
        return store.getTicketDetail(args[0]);
      case 'tickets.openDetail': {
        const result = windowManager.openDetailWindow(args[0]);
        if (result.ok) registerDetailIpc();
        return result;
      }
      case 'window.closeSelf': {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win && !win.isDestroyed()) setTimeout(() => win.close(), 0);
        return { ok: true };
      }
      case 'drafts.discard':
        return store.releaseDraftLockAndBuffer(args[0], windowId);
      case 'archive.run':
        return archiveScheduler.runArchive(args[0]);
      case 'archive.scan':
        return archiveScheduler.runScan();
      case 'export.start':
        return exporter.start();
      case 'export.cancel':
        return exporter.cancel();
      case 'export.status':
        return exporter.getStatus();
      case 'app.info': {
        const paths = require('./paths');
        return {
          ok: true,
          info: {
            appRoot: paths.appRoot(),
            userDataDir: paths.userDataDir(),
            dbPath: paths.dbPath(),
            exportsDir: paths.exportsDir()
          }
        };
      }

      // ---------- 详情通道 ----------
      case 'tickets.getForEdit':
        return store.getForEdit(args[0]);
      case 'tickets.save': {
        const [ticketId, patch, expectedVersion] = args;
        const result = await store.saveTicket(ticketId, patch, expectedVersion, windowId);
        if (result.ok) {
          if (!event.sender.isDestroyed()) {
            event.sender.send('td:tickets-changed', { ticketId, reason: 'save', ticket: result.ticket });
          }
        }
        return result;
      }
      case 'tickets.updateStatus': {
        const [ticketId, status, expectedVersion] = args;
        const result = await store.updateStatus(ticketId, status, expectedVersion, windowId);
        if (result.ok) {
          if (!event.sender.isDestroyed()) {
            event.sender.send('td:tickets-changed', { ticketId, reason: 'status', ticket: result.ticket });
          }
        }
        return result;
      }
      case 'tickets.toggleAttachment': {
        const [ticketId, attachmentId, verified] = args;
        const result = await store.setAttachmentVerified(ticketId, attachmentId, verified);
        if (result.ok) {
          if (!event.sender.isDestroyed()) {
            event.sender.send('td:tickets-changed', { ticketId, reason: 'attachment', ticket: result.ticket });
          }
        }
        return result;
      }
      case 'drafts.update': {
        const [ticketId, draft] = args;
        return store.saveDraft(ticketId, windowId, draft);
      }
      case 'drafts.clear': {
        return store.clearDraftBuffer(args[0]);
      }
      default:
        return { ok: false, code: 'UNKNOWN_METHOD', message: `未知 IPC 方法：${method}` };
    }
  }

  function registerBaseIpc() {
    ipcMain.on('td:rpc', (event, req) => dispatch(event, req));
  }

  function registerDetailIpc() {
    ipcMain.on('td:detail-rpc', (event, req) => dispatch(event, req));
    detailIpcRegistered = true;
  }

  return {
    registerBaseIpc,
    registerDetailIpc,
    isDetailIpcRegistered: () => detailIpcRegistered
  };
}

module.exports = { createIpc };
