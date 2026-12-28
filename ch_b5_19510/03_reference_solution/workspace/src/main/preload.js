'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const DETAIL_METHODS = new Set([
  'tickets.getForEdit',
  'tickets.save',
  'tickets.updateStatus',
  'tickets.toggleAttachment',
  'drafts.update',
  'drafts.clear'
]);

let requestSeq = 0;

function rpc(method, args) {
  const channel = DETAIL_METHODS.has(method) ? 'td:detail-rpc' : 'td:rpc';
  return new Promise((resolve) => {
    const id = `${Date.now()}-${process.pid}-${++requestSeq}`;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      ipcRenderer.removeListener('td:response', onResponse);
      resolve({ ok: false, code: 'IPC_TIMEOUT', message: `IPC 请求超时：${method}` });
    }, 15000);

    function onResponse(_event, message) {
      if (!message || message.id !== id) return;
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ipcRenderer.removeListener('td:response', onResponse);
      resolve(message.result);
    }

    ipcRenderer.on('td:response', onResponse);
    ipcRenderer.send(channel, { id, method, args: args || [] });
  });
}

function subscribe(channel, callback) {
  const listener = (_event, payload) => {
    try {
      callback(payload);
    } catch (err) {
      console.error('[preload] listener error:', err);
    }
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('ticketDesk', {
  tickets: {
    list: () => rpc('tickets.list', []),
    get: (ticketId) => rpc('tickets.get', [ticketId]),
    openDetail: (ticketId) => rpc('tickets.openDetail', [ticketId]),
    getForEdit: (ticketId) => rpc('tickets.getForEdit', [ticketId]),
    save: (ticketId, patch, expectedVersion) => rpc('tickets.save', [ticketId, patch, expectedVersion]),
    updateStatus: (ticketId, status, expectedVersion) => rpc('tickets.updateStatus', [ticketId, status, expectedVersion]),
    toggleAttachment: (ticketId, attachmentId, verified) => rpc('tickets.toggleAttachment', [ticketId, attachmentId, verified])
  },
  drafts: {
    update: (ticketId, draft) => rpc('drafts.update', [ticketId, draft]),
    clear: (ticketId) => rpc('drafts.clear', [ticketId]),
    discard: (ticketId) => rpc('drafts.discard', [ticketId])
  },
  archive: {
    run: (ticketId) => rpc('archive.run', [ticketId]),
    scan: () => rpc('archive.scan', [])
  },
  exporter: {
    start: () => rpc('export.start', []),
    cancel: () => rpc('export.cancel', []),
    status: () => rpc('export.status', [])
  },
  window: {
    closeSelf: () => rpc('window.closeSelf', [])
  },
  app: {
    info: () => rpc('app.info', [])
  },
  events: {
    onTicketsChanged: (callback) => subscribe('td:tickets-changed', callback),
    onExportStatus: (callback) => subscribe('td:export-status', callback)
  }
});
