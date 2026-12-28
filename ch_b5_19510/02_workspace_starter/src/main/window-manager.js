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

/**
 * 打开工单详情编辑窗。
 */
function openDetailWindow(ticketId) {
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
  const lockResult = store.acquireDraftLock(ticketId, windowId);
  if (!lockResult.ok) {
    win.destroy();
    return lockResult;
  }

  detailWindows.set(windowId, { win, ticketId });
  win.on('closed', () => {
    detailWindows.delete(windowId);
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'detail.html'), {
    query: { ticketId }
  });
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
