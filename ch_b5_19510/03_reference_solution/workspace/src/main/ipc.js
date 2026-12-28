'use strict';

/**
 * 主进程 IPC 处理（参考解）。
 *
 * 修复：
 * 1. 所有 IPC 监听只在应用启动时注册一次，打开/重开详情窗不会重复注册；
 * 2. 任何写操作成功后，通过 windowManager.broadcastToAll 将单一真相广播给
 *    所有窗口（列表窗 + 详情窗），且每个窗口只发送一次。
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
  let registered = false;

  function sendResponse(event, reqId, result) {
    if (!event.sender.isDestroyed()) {
      event.sender.send('td:response', { id: reqId, result });
    }
  }

  function broadcastTicketChange(ticketId, reason, ticket) {
    windowManager.broadcastToAll('td:tickets-changed', { ticketId, reason, ticket });
  }

  archiveScheduler.onArchived((ticket) => broadcastTicketChange(ticket.id, 'archive', ticket));

  function dispatch(event, req) {
    if (!req || typeof req.method !== 'string') return;
    Promise.resolve()
      .then(() => handle(event, req.method, req.args || []))
      .then((result) => sendResponse(event, req.id, result))
      .catch((err) => {
        console.error('[ipc] error in', req.method, ':', err && err.message ? err.message : err);
        sendResponse(event, req.id, { ok: false, ...normalizeError(err) });
      });
  }

  async function handle(event, method, args) {
    const windowId = senderWindowId(event);
    switch (method) {
      case 'tickets.list':
        return store.listTickets();
      case 'tickets.get':
        return store.getTicketDetail(args[0]);
      case 'tickets.openDetail':
        return windowManager.openDetailWindow(args[0]);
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
        if (result && result.ok) {
          broadcastTicketChange(ticketId, 'save', result.ticket);
        }
        return result;
      }
      case 'tickets.updateStatus': {
        const [ticketId, status, expectedVersion] = args;
        const result = await store.updateStatus(ticketId, status, expectedVersion, windowId);
        if (result && result.ok) {
          broadcastTicketChange(ticketId, 'status', result.ticket);
        }
        return result;
      }
      case 'tickets.toggleAttachment': {
        const [ticketId, attachmentId, verified] = args;
        const result = await store.setAttachmentVerified(ticketId, attachmentId, verified, windowId);
        if (result && result.ok) {
          broadcastTicketChange(ticketId, 'attachment', result.ticket);
        }
        return result;
      }
      case 'drafts.update': {
        const [ticketId, draft] = args;
        return store.saveDraft(ticketId, windowId, draft);
      }
      case 'drafts.clear':
        return store.clearDraftBuffer(args[0], windowId);
      default:
        return { ok: false, code: 'UNKNOWN_METHOD', message: `未知 IPC 方法：${method}` };
    }
  }

  function registerIpc() {
    if (registered) return;
    registered = true;
    ipcMain.on('td:rpc', (event, req) => dispatch(event, req));
    ipcMain.on('td:detail-rpc', (event, req) => dispatch(event, req));
  }

  return { registerIpc };
}

module.exports = { createIpc };
