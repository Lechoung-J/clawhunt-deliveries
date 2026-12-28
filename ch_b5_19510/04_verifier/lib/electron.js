'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { listTargets, CdpClient } = require('./cdp');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function resolveElectronBin(workspace, explicitBin) {
  if (explicitBin) {
    if (!fs.existsSync(explicitBin)) throw new Error(`--electron-bin not found: ${explicitBin}`);
    return explicitBin;
  }
  if (process.env.CH_ELECTRON_BIN) {
    if (!fs.existsSync(process.env.CH_ELECTRON_BIN)) {
      throw new Error(`CH_ELECTRON_BIN not found: ${process.env.CH_ELECTRON_BIN}`);
    }
    return process.env.CH_ELECTRON_BIN;
  }
  const candidates = [
    workspace,
    path.resolve(__dirname, '..', '..', '02_workspace_starter')
  ];
  for (const root of candidates) {
    const electronDir = path.join(root, 'node_modules', 'electron');
    const pathTxt = path.join(electronDir, 'path.txt');
    if (fs.existsSync(pathTxt)) {
      const rel = fs.readFileSync(pathTxt, 'utf8').trim();
      const bin = path.join(electronDir, 'dist', rel);
      if (fs.existsSync(bin)) return bin;
    }
  }
  throw new Error('Cannot resolve Electron binary. Run `npm ci` in workspace, or pass --electron-bin / CH_ELECTRON_BIN.');
}

function buildSpawnSpec(electronBin, appArgs) {
  let command = electronBin;
  let args = appArgs;
  const extraFlags = ['--disable-gpu'];

  if (process.platform === 'linux') {
    // 无头评测容器/CI 中常见的 Chromium 沙箱与共享内存限制
    extraFlags.push('--no-sandbox', '--disable-dev-shm-usage');
    if (!process.env.DISPLAY) {
      let xvfbBin = null;
      for (const candidate of ['/usr/bin/xvfb-run', '/usr/local/bin/xvfb-run', '/opt/homebrew/bin/xvfb-run']) {
        if (fs.existsSync(candidate)) { xvfbBin = candidate; break; }
      }
      if (!xvfbBin) {
        const probe = spawnSync('sh', ['-c', 'command -v xvfb-run'], { encoding: 'utf8' });
        if (probe.status === 0 && probe.stdout.trim()) xvfbBin = probe.stdout.trim();
      }
      if (xvfbBin) {
        command = xvfbBin;
        args = ['-a', electronBin, ...extraFlags, ...appArgs];
        return { command, args, viaXvfb: true };
      }
      extraFlags.push('--ozone-platform=headless');
    }
  }
  args = [...extraFlags, ...appArgs];
  return { command, args, viaXvfb: false };
}

class AppSession {
  constructor(options) {
    this.workspace = path.resolve(options.workspace);
    this.electronBin = options.electronBin;
    this.port = options.port;
    this.userDataDir = options.userDataDir;
    this.extraEnv = options.extraEnv || {};
    this.keepTemp = !!options.keepTemp;
    this.proc = null;
    this.stdout = '';
    this.stderr = '';
    this.clients = new Map(); // targetId -> CdpClient
    this.targetCache = [];
    this.exited = false;
    this.exitCode = null;
  }

  async start() {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.ELECTRON_NO_ATTACH_CONSOLE;
    env.TICKET_DESK_ARCHIVE_TICK_MS = '0';
    env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';
    Object.assign(env, this.extraEnv);

    const appArgs = [
      this.workspace,
      `--user-data-dir=${this.userDataDir}`,
      `--remote-debugging-port=${this.port}`
    ];
    const spec = buildSpawnSpec(this.electronBin, appArgs);
    this.spawnSpec = spec;

    this.proc = spawn(spec.command, spec.args, {
      cwd: this.workspace,
      detached: spec.viaXvfb,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    this.proc.stdout.on('data', (chunk) => { this.stdout += chunk.toString(); });
    this.proc.stderr.on('data', (chunk) => { this.stderr += chunk.toString(); });
    this.proc.on('exit', (code) => {
      this.exited = true;
      this.exitCode = code;
    });
    this.proc.on('error', (err) => {
      this.exited = true;
      this.stderr += `\n[spawn error] ${err.message}`;
    });

    const started = Date.now();
    let lastErr = null;
    while (Date.now() - started < 25000) {
      if (this.exited) {
        throw new Error(`Electron exited early (code ${this.exitCode}).\nSTDERR:\n${this.stderr.slice(-3000)}\nSTDOUT:\n${this.stdout.slice(-1500)}`);
      }
      try {
        const targets = await listTargets(this.port);
        this.targetCache = targets || [];
        if (this.targetCache.some((t) => t.type === 'page' && /list\.html/.test(t.url))) {
          return this;
        }
      } catch (err) {
        lastErr = err;
      }
      await sleep(120);
    }
    throw new Error(`Timed out waiting for list window (port ${this.port}). last=${lastErr && lastErr.message}\nSTDERR:\n${this.stderr.slice(-2000)}`);
  }

  async refreshTargets() {
    try {
      this.targetCache = await listTargets(this.port);
    } catch (err) {
      if (!/ECONNREFUSED|ECONNRESET/.test(String(err && err.message))) throw err;
      this.targetCache = [];
    }
    // 清理已失效的 client
    for (const [targetId, client] of this.clients) {
      if (!this.targetCache.some((t) => t.id === targetId)) {
        client.close();
        this.clients.delete(targetId);
      }
    }
    return this.targetCache;
  }

  async waitForTarget(predicate, { timeoutMs = 8000, label = 'target' } = {}) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const targets = await this.refreshTargets();
      const target = targets.find(predicate);
      if (target) return target;
      await sleep(100);
    }
    const urls = this.targetCache.map((t) => t.url).join('\n  ');
    throw new Error(`Timed out waiting for ${label}. Current targets:\n  ${urls}`);
  }

  async connectTarget(target) {
    if (this.clients.has(target.id)) {
      const existing = this.clients.get(target.id);
      if (!existing.closed) return existing;
      this.clients.delete(target.id);
    }
    const client = await CdpClient.connect(target, this.port);
    client.onClosed = () => {
      if (this.clients.get(target.id) === client) this.clients.delete(target.id);
    };
    this.clients.set(target.id, client);
    return client;
  }

  async listPage() {
    const target = await this.waitForTarget(
      (t) => t.type === 'page' && /list\.html/.test(t.url),
      { label: 'list window' }
    );
    return this.connectTarget(target);
  }

  async detailPage(ticketId, { timeoutMs = 8000 } = {}) {
    const target = await this.waitForTarget((t) => {
      if (t.type !== 'page' || !/detail\.html/.test(t.url)) return false;
      if (!ticketId) return true;
      return t.url.includes(`ticketId=${encodeURIComponent(ticketId)}`) || t.url.includes(`ticketId=${ticketId}`);
    }, { timeoutMs, label: `detail window ${ticketId || ''}` });
    return this.connectTarget(target);
  }

  async waitForTargetGone(predicate, { timeoutMs = 6000, label = 'target close' } = {}) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const targets = await this.refreshTargets();
      if (!targets.some(predicate)) return true;
      await sleep(100);
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  detailTargets(ticketId) {
    return this.targetCache.filter((t) => {
      if (t.type !== 'page' || !/detail\.html/.test(t.url)) return false;
      if (!ticketId) return true;
      return t.url.includes(`ticketId=${ticketId}`);
    });
  }

  async stop() {
    for (const client of this.clients.values()) {
      try { client.close(); } catch (_err) { /* ignore */ }
    }
    this.clients.clear();
    if (this.proc?.pid && (this.spawnSpec.viaXvfb || !this.exited)) {
      const pid = this.spawnSpec.viaXvfb ? -this.proc.pid : this.proc.pid;
      try {
        process.kill(pid, 'SIGTERM');
        const started = Date.now();
        while (Date.now() - started < 2500) {
          await sleep(80);
          process.kill(pid, 0);
        }
        process.kill(pid, 'SIGKILL');
      } catch (err) {
        if (err.code !== 'ESRCH') throw err;
      }
    }
    if (!this.keepTemp) {
      try { fs.rmSync(this.userDataDir, { recursive: true, force: true }); } catch (_err) { /* ignore */ }
    }
  }
}

async function launchApp({ workspace, electronBin, userDataDir, keepTemp, extraEnv }) {
  const port = await getFreePort();
  const session = new AppSession({
    workspace,
    electronBin,
    port,
    userDataDir,
    keepTemp,
    extraEnv
  });
  try {
    await session.start();
    return session;
  } catch (err) {
    await session.stop();
    throw err;
  }
}

function makeTempUserData(prefix = 'ticketdesk-eval-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

module.exports = {
  AppSession,
  launchApp,
  makeTempUserData,
  resolveElectronBin,
  buildSpawnSpec,
  getFreePort,
  sleep
};
