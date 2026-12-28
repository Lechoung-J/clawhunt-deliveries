'use strict';

const path = require('path');
const { BrowserWindow } = require('electron');
const store = require('./store');

let mainWindow = null;
const detailWindows = new Map();

function preloadPath() {
  return path.join(__dirname, 'preload.js');
}

function createListWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 960,
    minHeight: 620,
    title: '本地离线工单归档台',
    backgroundColor: '#f4f6fb',
    show: process.env.TICKET_DESK_HEADLESS !== '1',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'list.html'));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  return mainWindow;
}

function getMainWindow() {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

async function openDetailWindow(ticketId) {
  const detail = store.getTicketDetail(ticketId);
  if (!detail.ok) return detail;

  const win = new BrowserWindow({
    width: 860,
    height: 900,
    minWidth: 720,
    minHeight: 640,
    title: `工单详情 - ${ticketId}`,
    backgroundColor: '#f4f6fb',
    show: process.env.TICKET_DESK_HEADLESS !== '1',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  const windowId = win.id;
  let cleaned = false;
  function releaseWindowDraft() {
    if (cleaned) return;
    cleaned = true;
    store.releaseDraftLockAndBuffer(ticketId, windowId).catch((err) => {
      console.error('[window-manager] release draft failed:', err && err.message ? err.message : err);
    });
    detailWindows.delete(windowId);
  }

  // 关闭开始即撤销写入资格，避免等待渲染进程销毁期间提交排队请求。
  win.on('close', releaseWindowDraft);
  win.on('closed', releaseWindowDraft);
  win.webContents.on('render-process-gone', () => {
    releaseWindowDraft();
    try {
      if (!win.isDestroyed()) win.destroy();
    } catch (_err) { /* ignore */ }
  });
  win.webContents.on('destroyed', releaseWindowDraft);

  try {
    const lockResult = await store.acquireDraftLock(ticketId, windowId);
    if (!lockResult.ok || cleaned) {
      if (!win.isDestroyed()) win.destroy();
      return cleaned && lockResult.ok ? { ok: false, code: 'WINDOW_CLOSED' } : lockResult;
    }
    detailWindows.set(windowId, { win, ticketId });
    await win.loadFile(path.join(__dirname, '..', 'renderer', 'detail.html'), {
      query: { ticketId }
    });
  } catch (err) {
    releaseWindowDraft();
    if (!win.isDestroyed()) win.destroy();
    throw err;
  }
  return { ok: true, windowId };
}

function getDetailInfo(windowId) {
  return detailWindows.get(windowId) || null;
}

function getAllWindows() {
  return BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
}

function broadcastToAll(channel, payload) {
  const seen = new Set();
  for (const win of getAllWindows()) {
    const wc = win.webContents;
    if (!wc || wc.isDestroyed() || seen.has(wc.id)) continue;
    seen.add(wc.id);
    wc.send(channel, payload);
  }
}

module.exports = {
  createListWindow,
  getMainWindow,
  openDetailWindow,
  getDetailInfo,
  getAllWindows,
  broadcastToAll
};
