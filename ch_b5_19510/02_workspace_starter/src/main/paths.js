'use strict';

const path = require('path');
const { app } = require('electron');

function appRoot() {
  return path.resolve(__dirname, '..', '..');
}

function userDataDir() {
  return app.getPath('userData');
}

function dbPath() {
  return path.join(userDataDir(), 'tickets.db');
}

function seedDbPath() {
  return path.join(appRoot(), 'data', 'seed', 'tickets.seed.db');
}

function exportsDir() {
  return path.join(userDataDir(), 'exports');
}

module.exports = {
  appRoot,
  userDataDir,
  dbPath,
  seedDbPath,
  exportsDir
};
