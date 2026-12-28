'use strict';

const { app } = require('electron');
const paths = require('./paths');
const db = require('./db');
const store = require('./store');
const windowManager = require('./window-manager');
const { createExporter } = require('./exporter');
const { createArchiveScheduler } = require('./archive-scheduler');
const { createIpc } = require('./ipc');

let archiveScheduler = null;

app.whenReady().then(async () => {
  db.ensureRuntimeDatabase();
  // 清理上次会话遗留的草稿锁与草稿缓存
  await store.cleanupStaleDraftState();

  // 导出状态广播给所有窗口，保持列表窗与详情窗同步
  const exporter = createExporter({
    store,
    exportsDir: paths.exportsDir(),
    broadcast: (state) => {
      windowManager.broadcastToAll('td:export-status', state);
    }
  });

  archiveScheduler = createArchiveScheduler({
    store,
    tickMs: process.env.TICKET_DESK_ARCHIVE_TICK_MS || 0
  });

  const ipc = createIpc({ exporter, archiveScheduler });
  ipc.registerIpc();

  windowManager.createListWindow();
  archiveScheduler.start();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (archiveScheduler) archiveScheduler.stop();
});
