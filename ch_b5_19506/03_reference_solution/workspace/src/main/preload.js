'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const { IPC_CHANNELS } = require('../shared/constants');

const snippetApi = {
  list: () => ipcRenderer.invoke(IPC_CHANNELS.LIST),
  get: (id) => ipcRenderer.invoke(IPC_CHANNELS.GET, { id }),
  search: (query, options = {}) =>
    ipcRenderer.invoke(IPC_CHANNELS.SEARCH, {
      query,
      requestId: options && options.requestId != null ? options.requestId : null
    }),
  remove: (id) => ipcRenderer.invoke(IPC_CHANNELS.DELETE, { id }),
  exportHistory: (query) => ipcRenderer.invoke(IPC_CHANNELS.EXPORT, { query }),
  ingest: (clip) => ipcRenderer.invoke(IPC_CHANNELS.INGEST, clip),
  getState: () => ipcRenderer.invoke(IPC_CHANNELS.STATE),
  onHistoryChanged: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = () => callback();
    ipcRenderer.on('snippet:changed', listener);
    return () => ipcRenderer.removeListener('snippet:changed', listener);
  }
};

contextBridge.exposeInMainWorld('snippetApi', snippetApi);
