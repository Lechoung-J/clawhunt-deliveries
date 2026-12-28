'use strict';

const { DEFAULT_ACCELERATOR } = require('../shared/constants');

/**
 * Register the global summon shortcut on any globalShortcut-compatible
 * adapter (Electron globalShortcut or a test double).
 */
function registerGlobalShortcuts(options = {}) {
  const { globalShortcut, onTrigger, accelerator = DEFAULT_ACCELERATOR } = options;
  if (!globalShortcut || typeof globalShortcut.register !== 'function') {
    throw new Error('registerGlobalShortcuts requires a globalShortcut adapter');
  }
  if (typeof onTrigger !== 'function') {
    throw new Error('registerGlobalShortcuts requires onTrigger');
  }
  const handler = (...args) => onTrigger(...args);
  const registered = globalShortcut.register(accelerator, handler);
  let disposed = false;
  return {
    accelerator,
    registered: Boolean(registered),
    trigger: handler,
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        if (typeof globalShortcut.unregister === 'function') {
          globalShortcut.unregister(accelerator);
        }
      } catch (_) {
        /* ignore */
      }
    }
  };
}

module.exports = {
  DEFAULT_ACCELERATOR,
  registerGlobalShortcuts
};
