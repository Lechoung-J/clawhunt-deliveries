'use strict';

const APP_NAME = 'Local Snippet Clipboard Manager';
const SCHEMA_VERSION = 1;
const MAX_HISTORY = 50;
const DEFAULT_SEARCH_DEBOUNCE_MS = 180;
const DEFAULT_ACCELERATOR = 'CommandOrControl+Shift+V';

const INDEX_FILE = 'index.json';
const THUMBNAIL_DIR = 'thumbnails';
const EXPORT_DIR = 'exports';

const IPC_CHANNELS = Object.freeze({
  LIST: 'history:list',
  GET: 'history:get',
  SEARCH: 'history:search',
  DELETE: 'history:delete',
  EXPORT: 'history:export',
  INGEST: 'clipboard:ingest',
  STATE: 'app:state'
});

module.exports = {
  APP_NAME,
  SCHEMA_VERSION,
  MAX_HISTORY,
  DEFAULT_SEARCH_DEBOUNCE_MS,
  DEFAULT_ACCELERATOR,
  INDEX_FILE,
  THUMBNAIL_DIR,
  EXPORT_DIR,
  IPC_CHANNELS
};
