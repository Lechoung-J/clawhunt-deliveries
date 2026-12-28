'use strict';

const path = require('node:path');
const {
  app,
  BrowserWindow,
  ipcMain,
  clipboard,
  globalShortcut,
  Tray,
  Menu,
  nativeImage
} = require('electron');
const { createAppCore } = require('./core');
const { registerIpcHandlers } = require('./ipc');
const { registerGlobalShortcuts, DEFAULT_ACCELERATOR } = require('./shortcuts');

function argValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : null;
}

const userDataOverride = argValue('user-data-dir');
if (userDataOverride) {
  app.setPath('userData', path.resolve(userDataOverride));
}

const isSmokeTest = process.argv.includes('--smoke-test');
const fixturesDir = path.resolve(__dirname, '..', '..', 'fixtures');

let core = null;
let ipcBinding = null;
let shortcutBinding = null;
let mainWindow = null;
let tray = null;
let pollTimer = null;
let lastPolledText = null;

function notifyHistoryChanged() {
  try {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('snippet:changed');
    }
  } catch (_) {
    /* ignore */
  }
}

async function captureClipboard(source) {
  try {
    const text = clipboard.readText();
    if (!text || !text.trim()) return null;
    const result = await core.ingestClipboard({ type: 'text', text, source });
    notifyHistoryChanged();
    return result;
  } catch (err) {
    console.error(`[main] clipboard capture failed (${source}): ${err.message}`);
    return null;
  }
}

function onShortcutTrigger() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
      return;
    }
    mainWindow.show();
    mainWindow.focus();
  }
  void captureClipboard('shortcut');
}

function startClipboardPolling() {
  lastPolledText = clipboard.readText();
  pollTimer = setInterval(() => {
    try {
      const text = clipboard.readText();
      if (!text || text === lastPolledText) return;
      lastPolledText = text;
      if (text.trim()) void captureClipboard('poll');
    } catch (err) {
      console.error(`[main] clipboard poll failed: ${err.message}`);
    }
  }, 900);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 920,
    minHeight: 620,
    title: '本地片段剪贴板管理器',
    backgroundColor: '#0f172a',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

function createTray() {
  try {
    const iconPath = path.join(fixturesDir, 'seed-thumbnails', 'seed-01.png');
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 18, height: 18 });
    tray = new Tray(icon);
    tray.setToolTip('本地片段剪贴板管理器');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: '显示 / 隐藏',
          click: () => {
            if (!mainWindow) return;
            if (mainWindow.isVisible()) mainWindow.hide();
            else {
              mainWindow.show();
              mainWindow.focus();
            }
          }
        },
        { type: 'separator' },
        { label: '退出', click: () => app.quit() }
      ])
    );
  } catch (err) {
    console.error(`[main] tray unavailable: ${err.message}`);
  }
}

function cleanup() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (shortcutBinding) {
    shortcutBinding.dispose();
    shortcutBinding = null;
  }
  if (ipcBinding) {
    ipcBinding.dispose();
    ipcBinding = null;
  }
  if (tray) {
    try {
      tray.destroy();
    } catch (_) {
      /* ignore */
    }
    tray = null;
  }
}

async function boot() {
  core = createAppCore({
    userDataDir: app.getPath('userData'),
    fixtureDir: fixturesDir
  });
  const initInfo = await core.init();
  ipcBinding = registerIpcHandlers(ipcMain, core);
  try {
    shortcutBinding = registerGlobalShortcuts({
      globalShortcut,
      accelerator: DEFAULT_ACCELERATOR,
      onTrigger: onShortcutTrigger
    });
  } catch (err) {
    console.error(`[main] global shortcut unavailable: ${err.message}`);
    shortcutBinding = { accelerator: DEFAULT_ACCELERATOR, registered: false, dispose() {} };
  }

  if (isSmokeTest) {
    const summary = {
      ok: true,
      mode: 'smoke',
      appReady: true,
      electron: process.versions.electron,
      node: process.versions.node,
      userDataDir: app.getPath('userData'),
      entryCount: initInfo.entryCount,
      ipcChannels: ipcBinding.channels,
      accelerator: shortcutBinding.accelerator,
      acceleratorRegistered: shortcutBinding.registered
    };
    cleanup();
    process.stdout.write(`${JSON.stringify(summary)}\n`, () => app.exit(0));
    return;
  }

  createWindow();
  createTray();
  startClipboardPolling();
  console.log(`[main] ready; userData=${app.getPath('userData')} entries=${initInfo.entryCount}`);
}

app.whenReady().then(boot).catch((err) => {
  console.error(`[main] boot failed: ${err && err.stack ? err.stack : err}`);
  app.exit(1);
});

app.on('activate', () => {
  if (!isSmokeTest) {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  cleanup();
});
