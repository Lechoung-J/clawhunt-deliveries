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

app.whenReady().then(() => {
  db.ensureRuntimeDatabase();

  const exporter = createExporter({
    store,
    exportsDir: paths.exportsDir(),
    broadcast: (state) => {
      const mainWin = windowManager.getMainWindow();
      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.send('td:export-status', state);
      }
    }
  });

  archiveScheduler = createArchiveScheduler({
    store,
    tickMs: process.env.TICKET_DESK_ARCHIVE_TICK_MS || 0
  });

  const ipc = createIpc({ exporter, archiveScheduler });
  ipc.registerBaseIpc();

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
