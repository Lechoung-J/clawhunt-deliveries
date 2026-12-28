'use strict';

const { IPC_CHANNELS } = require('../shared/constants');

/**
 * Register the main-process IPC contract on any ipcMain-compatible adapter
 * (Electron ipcMain or a lightweight test double exposing `handle`).
 */
function registerIpcHandlers(ipcMain, core) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') {
    throw new Error('registerIpcHandlers requires an ipcMain-like adapter');
  }
  if (!core) throw new Error('registerIpcHandlers requires core');

  const handlers = {
    [IPC_CHANNELS.LIST]: async () => core.listEntries(),
    [IPC_CHANNELS.GET]: async (_event, payload = {}) => core.getEntry(payload.id),
    [IPC_CHANNELS.SEARCH]: async (_event, payload = {}) =>
      core.search(payload.query, { requestId: payload.requestId }),
    [IPC_CHANNELS.DELETE]: async (_event, payload = {}) => core.deleteEntry(payload.id),
    [IPC_CHANNELS.EXPORT]: async (_event, payload = {}) => core.exportHistory(payload.query),
    [IPC_CHANNELS.INGEST]: async (_event, clip) => core.ingestClipboard(clip),
    [IPC_CHANNELS.STATE]: async () => core.getState()
  };

  const registered = [];
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, handler);
    registered.push(channel);
  }

  return {
    channels: registered,
    handlers,
    dispose() {
      if (typeof ipcMain.removeHandler !== 'function') return;
      for (const channel of registered) {
        try {
          ipcMain.removeHandler(channel);
        } catch (_) {
          /* ignore */
        }
      }
    }
  };
}

module.exports = {
  registerIpcHandlers
};
