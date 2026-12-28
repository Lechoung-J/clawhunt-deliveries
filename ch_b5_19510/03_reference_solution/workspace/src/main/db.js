'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const paths = require('./paths');

function ensureRuntimeDatabase() {
  const target = paths.dbPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (!fs.existsSync(target)) {
    fs.copyFileSync(paths.seedDbPath(), target);
  }
  const boot = new DatabaseSync(target, { timeout: 5000 });
  try {
    boot.exec('PRAGMA journal_mode = WAL;');
    boot.exec('PRAGMA synchronous = NORMAL;');
  } finally {
    boot.close();
  }
  fs.mkdirSync(paths.exportsDir(), { recursive: true });
  return target;
}

/**
 * 打开一个新的 SQLite 连接。
 */
function connect(options = {}) {
  const envTimeout = Number(process.env.TICKET_DESK_SQLITE_TIMEOUT_MS || 0);
  const timeout = options.timeout !== undefined ? options.timeout : envTimeout;
  return new DatabaseSync(paths.dbPath(), { timeout });
}

module.exports = {
  ensureRuntimeDatabase,
  connect,
  DatabaseSync
};
