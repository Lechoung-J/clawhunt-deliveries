#!/usr/bin/env node
/**
 * 折叠台灯选型台 · 独立 Node 标准库静态服务器（零第三方依赖）
 * 仅绑定回环地址，只提供只读静态文件，用于纯离线运行 dist/。
 *
 * 用法：
 *   node serve.js --dir dist --port 8787
 *   node serve.mjs --port 0 --quiet
 */

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

export function startStaticServer({ root, port = 0, host = '127.0.0.1', quiet = true } = {}) {
  const rootDir = path.resolve(root || 'dist');
  if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
    return Promise.reject(new Error(`静态目录不存在：${rootDir}`));
  }
  const requests = [];

  const server = http.createServer(async (req, res) => {
    const started = Date.now();
    let status = 200;
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        status = 405;
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
        res.end('Method Not Allowed');
        return;
      }
      const rawUrl = req.url || '/';
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(rawUrl, 'http://127.0.0.1').pathname);
      } catch {
        status = 400;
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }
      if (pathname.endsWith('/')) pathname += 'index.html';
      const rel = path.posix.normalize(pathname).replace(/^\/+/, '');
      const filePath = path.resolve(rootDir, rel);
      const rootWithSep = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;
      if (filePath !== rootDir && !filePath.startsWith(rootWithSep)) {
        status = 403;
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      let stat;
      try {
        stat = await fsp.stat(filePath);
      } catch {
        status = 404;
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not Found');
        return;
      }
      if (!stat.isFile()) {
        status = 404;
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      };
      res.writeHead(200, headers);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      await new Promise((resolve, reject) => {
        const stream = fs.createReadStream(filePath);
        stream.on('error', reject);
        stream.on('end', resolve);
        stream.pipe(res);
      });
    } catch (error) {
      status = 500;
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
      if (!quiet) console.error('[serve] error:', error.message);
    } finally {
      requests.push({ method: req.method, url: req.url, status, ms: Date.now() - started });
      if (!quiet) {
        console.log(`[serve] ${req.method} ${req.url} -> ${status}`);
      }
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      resolve({
        server,
        port: actualPort,
        host,
        url: `http://${host}:${actualPort}`,
        root: rootDir,
        requests,
        close() {
          return new Promise((done) => {
            server.close(() => done());
            server.closeAllConnections?.();
          });
        },
      });
    });
  });
}

function parseArgs(argv) {
  const args = {
    dir: path.dirname(fileURLToPath(import.meta.url)),
    port: 8787,
    host: '127.0.0.1',
    quiet: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dir') args.dir = argv[++i];
    else if (a === '--port') args.port = Number(argv[++i]);
    else if (a === '--host') args.host = argv[++i];
    else if (a === '--quiet') args.quiet = true;
    else if (a === '--help') {
      console.log('用法：node serve.mjs [--dir <目录，默认脚本所在目录>] [--port <端口，默认 8787>] [--host 127.0.0.1] [--quiet]');
      process.exit(0);
    }
  }
  return args;
}

let invokedReal = null;
try {
  invokedReal = process.argv[1] ? fs.realpathSync(path.resolve(process.argv[1])) : null;
} catch {
  invokedReal = process.argv[1] ? path.resolve(process.argv[1]) : null;
}
let selfReal = fileURLToPath(import.meta.url);
try {
  selfReal = fs.realpathSync(selfReal);
} catch {
  /* 保留原始路径 */
}
const isMain = invokedReal !== null && invokedReal === selfReal;
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  try {
    const handle = await startStaticServer({
      root: args.dir,
      port: args.port,
      host: args.host,
      quiet: args.quiet,
    });
    // 供自动化脚本解析的机器可读就绪行
    console.log(`LAMP_SERVER_READY ${JSON.stringify({ url: handle.url, port: handle.port, root: handle.root })}`);
    const shutdown = async () => {
      await handle.close();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (error) {
    console.error(`[serve] 启动失败：${error.message}`);
    process.exit(1);
  }
}
