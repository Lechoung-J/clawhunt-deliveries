'use strict';

/**
 * 最小 Chrome DevTools Protocol 客户端与目标发现工具。
 * 仅依赖 Node.js 内置模块（http + 全局 WebSocket，Node >= 22）。
 */

const http = require('http');

function httpGetJson(url, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (err) {
          reject(new Error(`Invalid JSON from ${url}: ${err.message}`));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`HTTP timeout: ${url}`));
    });
  });
}

async function listTargets(port) {
  return httpGetJson(`http://127.0.0.1:${port}/json/list`);
}

class CdpClient {
  constructor(target, ws, port) {
    this.target = target;
    this.port = port;
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.closed = false;
    this.onClosed = null;

    ws.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
      } catch (_err) {
        return;
      }
      if (message.id && this.pending.has(message.id)) {
        const entry = this.pending.get(message.id);
        this.pending.delete(message.id);
        clearTimeout(entry.timer);
        if (message.error) {
          entry.reject(new Error(`CDP ${entry.method} failed: ${message.error.message || JSON.stringify(message.error)}`));
        } else {
          entry.resolve(message.result || {});
        }
      }
    });

    ws.addEventListener('close', () => {
      this.closed = true;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error(`CDP connection closed before ${entry.method} completed`));
      }
      this.pending.clear();
      if (typeof this.onClosed === 'function') {
        try { this.onClosed(this); } catch (_err) { /* ignore */ }
      }
    });

    ws.addEventListener('error', () => {
      // close 事件会统一清理 pending
    });
  }

  static async connect(target, port, timeoutMs = 5000) {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        try { ws.close(); } catch (_err) { /* ignore */ }
        reject(new Error(`CDP websocket connect timeout: ${target.url}`));
      }, timeoutMs);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`CDP websocket connect error: ${target.url}`));
      }, { once: true });
    });
    const client = new CdpClient(target, ws, port);
    await client.send('Runtime.enable').catch(() => {});
    await client.send('Page.enable').catch(() => {});
    return client;
  }

  send(method, params = {}, timeoutMs = 12000) {
    if (this.closed) return Promise.reject(new Error(`CDP closed; cannot send ${method}`));
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout waiting for ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  /** 发送后不等待响应（用于 Page.crash 等会让连接直接断开的方法） */
  fireAndForget(method, params = {}) {
    if (this.closed) return;
    try {
      const id = ++this.nextId;
      this.ws.send(JSON.stringify({ id, method, params }));
    } catch (_err) { /* ignore */ }
  }

  async evaluate(expression, timeoutMs = 12000) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    }, timeoutMs);
    if (res.exceptionDetails) {
      const desc = res.exceptionDetails.exception && res.exceptionDetails.exception.description
        ? res.exceptionDetails.exception.description
        : res.exceptionDetails.text;
      throw new Error(`Renderer evaluation error: ${desc}`);
    }
    const result = res.result || {};
    if (result.subtype === 'error') {
      throw new Error(`Renderer exception: ${result.description || 'unknown error'}`);
    }
    return result.value;
  }

  async callFunction(fn, ...args) {
    const serializedArgs = args.map((a) => JSON.stringify(a)).join(', ');
    return this.evaluate(`(${fn.toString()})(${serializedArgs})`);
  }

  async screenshot() {
    const res = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    return Buffer.from(res.data, 'base64');
  }

  close() {
    if (!this.closed) {
      this.closed = true;
      try { this.ws.close(); } catch (_err) { /* ignore */ }
    }
  }
}

module.exports = { listTargets, CdpClient, httpGetJson };
