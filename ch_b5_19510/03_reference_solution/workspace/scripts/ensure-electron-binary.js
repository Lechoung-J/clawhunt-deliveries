#!/usr/bin/env node
'use strict';

/**
 * 确保 Electron 二进制已完整解压。
 *
 * 某些较新的 Node.js 版本（例如 26.x）在运行 electron 包自带的
 * `extract-zip@2.0.1` 时可能在解压中途提前退出，导致 `npm ci` 报
 * "Electron failed to install correctly"。本脚本在项目 postinstall
 * 阶段补做一次校验与解压：优先使用系统 `unzip`，其次使用内置的
 * 纯 Node.js ZIP 解压兜底，保证 macOS / Linux 干净目录均可离线启动。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const electronDir = path.join(root, 'node_modules', 'electron');
const pkgPath = path.join(electronDir, 'package.json');

function platformPath(platform) {
  switch (platform) {
    case 'darwin':
      return 'Electron.app/Contents/MacOS/Electron';
    case 'linux':
      return 'electron';
    case 'win32':
      return 'electron.exe';
    default:
      throw new Error(`Unsupported platform: ${platform}`);
  }
}

function isInstalled(version) {
  try {
    const pathTxt = fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8').trim();
    if (pathTxt !== platformPath(process.platform)) return false;
    const distVersion = fs.readFileSync(path.join(electronDir, 'dist', 'version'), 'utf8').replace(/^v/, '').trim();
    if (distVersion !== version) return false;
    const dist = path.join(electronDir, 'dist');
    const framework = 'Electron.app/Contents/Frameworks/Electron Framework.framework';
    const required = process.platform === 'darwin' ? [
      `${framework}/Electron Framework`, `${framework}/Resources/icudtl.dat`,
      `${framework}/Resources/resources.pak`, 'Electron.app/Contents/Resources/default_app.asar',
      'Electron.app/Contents/Frameworks/Electron Helper (Renderer).app/Contents/MacOS/Electron Helper (Renderer)'
    ] : ['resources/default_app.asar', 'icudtl.dat', 'resources.pak', 'locales/en-US.pak',
      process.platform === 'linux' ? 'libffmpeg.so' : 'ffmpeg.dll'];
    fs.accessSync(path.join(dist, pathTxt), fs.constants.X_OK);
    return [pathTxt, ...required].every(name => {
      const stat = fs.statSync(path.join(dist, name));
      return stat.isFile() && stat.size > 0;
    });
  } catch (_err) {
    return false;
  }
}

function findCachedZip(version) {
  const fileName = `electron-v${version}-${process.platform}-${process.arch}.zip`;
  const base = `https://github.com/electron/electron/releases/download/v${version}`;
  const crypto = require('crypto');
  const hash = crypto.createHash('sha256').update(base).digest('hex');
  const roots = [];
  if (process.platform === 'darwin') roots.push(path.join(os.homedir(), 'Library', 'Caches', 'electron'));
  if (process.platform === 'linux') roots.push(path.join(os.homedir(), '.cache', 'electron'));
  roots.push(path.join(os.homedir(), 'Library', 'Caches', 'electron'));
  roots.push(path.join(os.homedir(), '.cache', 'electron'));
  for (const cacheRoot of roots) {
    const candidate = path.join(cacheRoot, hash, fileName);
    if (fs.existsSync(candidate)) return candidate;
    // 兼容旧版 @electron/get 以完整 URL 计算目录名的缓存布局
    for (const dir of safeReaddir(cacheRoot)) {
      const p = path.join(cacheRoot, dir, fileName);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

function safeReaddir(dir) {
  try {
    return fs.readdirSync(dir);
  } catch (_err) {
    return [];
  }
}

async function resolveZip(version) {
  if (process.env.ELECTRON_ZIP_PATH && fs.existsSync(process.env.ELECTRON_ZIP_PATH)) {
    return process.env.ELECTRON_ZIP_PATH;
  }
  const cached = findCachedZip(version);
  if (cached) return cached;
  // 让 @electron/get 负责下载（会使用其缓存与校验）
  const getPath = path.join(root, 'node_modules', '@electron', 'get');
  if (fs.existsSync(getPath)) {
    const { downloadArtifact } = require(getPath);
    const checksums = require(path.join(electronDir, 'checksums.json'));
    const zip = await downloadArtifact({
      version,
      artifactName: 'electron',
      platform: process.platform,
      arch: process.arch,
      checksums
    });
    if (zip && fs.existsSync(zip)) return zip;
  }
  throw new Error(`Cannot locate Electron zip for ${version} (${process.platform}-${process.arch})`);
}

function trySystemUnzip(zipPath, distDir) {
  const result = spawnSync('unzip', ['-q', '-o', zipPath, '-d', distDir], { stdio: 'ignore' });
  return result.status === 0;
}

function extractZipPure(zipPath, distDir) {
  const buf = fs.readFileSync(zipPath);

  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Invalid zip: EOCD not found');

  const entryCount = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  let extracted = 0;

  for (let n = 0; n < entryCount; n++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('Invalid zip central directory');
    const flags = buf.readUInt16LE(offset + 8);
    const method = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const externalAttrs = buf.readUInt32LE(offset + 38);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.slice(offset + 46, offset + 46 + nameLen).toString(flags & 0x800 ? 'utf8' : 'latin1');
    offset += 46 + nameLen + extraLen + commentLen;

    const normalized = name.replace(/\\/g, '/');
    if (!normalized || normalized.startsWith('/') || normalized.split('/').includes('..')) continue;
    const outPath = path.join(distDir, normalized);

    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('Invalid zip local header');
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const raw = buf.slice(dataStart, dataStart + compSize);

    const isDir = normalized.endsWith('/');
    const mode = (externalAttrs >>> 16) & 0xffff;
    const isSymlink = !isDir && (mode & 0xf000) === 0xa000;

    if (isDir) {
      fs.mkdirSync(outPath, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      let data;
      if (method === 0) data = raw;
      else if (method === 8) data = zlib.inflateRawSync(raw);
      else throw new Error(`Unsupported zip compression method ${method} for ${name}`);
      if (isSymlink) {
        try { fs.unlinkSync(outPath); } catch (_err) { /* ignore */ }
        const target = data.toString('utf8');
        fs.symlinkSync(target, outPath);
      } else {
        fs.writeFileSync(outPath, data, { mode: mode ? mode & 0o777 : 0o644 });
        try { fs.chmodSync(outPath, mode ? mode & 0o777 : 0o644); } catch (_err) { /* ignore */ }
      }
    }
    extracted++;
  }
  return extracted;
}

async function main() {
  if (!fs.existsSync(pkgPath)) {
    throw new Error(`Electron package not found at ${electronDir}; run npm install first`);
  }
  const version = require(pkgPath).version;
  if (isInstalled(version)) {
    console.log(`[ensure-electron] Electron ${version} already installed.`);
    return;
  }

  const zipPath = await resolveZip(version);
  const distDir = path.join(electronDir, 'dist');
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  let method = 'system-unzip';
  if (!trySystemUnzip(zipPath, distDir) || !fs.existsSync(path.join(distDir, 'version'))) {
    method = 'builtin-zip';
    fs.rmSync(distDir, { recursive: true, force: true });
    fs.mkdirSync(distDir, { recursive: true });
    extractZipPure(zipPath, distDir);
  }

  const p = platformPath(process.platform);
  const executable = path.join(distDir, p);
  if (!fs.existsSync(executable)) {
    throw new Error(`Electron executable missing after extraction: ${executable}`);
  }
  try { fs.chmodSync(executable, 0o755); } catch (_err) { /* ignore */ }

  // 将类型声明移到 electron 包根目录（与官方 install.js 行为一致）
  const srcDts = path.join(distDir, 'electron.d.ts');
  if (fs.existsSync(srcDts)) {
    try { fs.renameSync(srcDts, path.join(electronDir, 'electron.d.ts')); } catch (_err) { /* ignore */ }
  }
  fs.writeFileSync(path.join(electronDir, 'path.txt'), p, 'utf8');
  if (!isInstalled(version)) throw new Error('Electron installation verification failed');
  console.log(`[ensure-electron] Electron ${version} ready via ${method}: ${executable}`);
}

main().catch((err) => {
  console.error('[ensure-electron] failed:', err && err.stack ? err.stack : err);
  process.exit(1);
});
