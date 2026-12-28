#!/usr/bin/env node
'use strict';

/**
 * Launch the Electron runtime with ELECTRON_RUN_AS_NODE cleared.
 *
 * Some CI shells export ELECTRON_RUN_AS_NODE=1 globally; launching the
 * electron binary directly in that environment runs it as plain Node instead
 * of a desktop app. This wrapper keeps `npm start` / `npm run smoke` reliable.
 */

const { spawn } = require('node:child_process');
const path = require('node:path');

const electronBinary = require('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const appDir = path.resolve(__dirname, '..');
const args = [appDir, ...process.argv.slice(2)];
if (process.platform === 'linux' && process.getuid?.() === 0 && !args.includes('--no-sandbox')) {
  args.unshift('--no-sandbox');
}
const child = spawn(electronBinary, args, {
  stdio: 'inherit',
  env
});

child.on('error', (err) => {
  console.error(`[launch-electron] failed to launch Electron: ${err.message}`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code == null ? 1 : code);
});
