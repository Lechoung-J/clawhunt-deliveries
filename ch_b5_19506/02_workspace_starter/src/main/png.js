'use strict';

/**
 * Tiny pure-Node PNG generator used to create original placeholder thumbnails
 * for rich/image clipboard snippets that arrive without image bytes.
 */

const zlib = require('node:zlib');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let k = 0; k < 8; k += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

function encodeRgbPng(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const offset = y * (stride + 1);
    raw[offset] = 0;
    rgb.copy(raw, offset + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function hashSeed(text) {
  let h = 2166136261 >>> 0;
  const s = String(text || 'snippet');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function createPlaceholderPng(seedText) {
  const width = 240;
  const height = 140;
  const h = hashSeed(seedText);
  const hue = h % 360;
  const hue2 = (hue + 48) % 360;
  const buf = Buffer.alloc(width * height * 3);
  const toRgb = (deg, sat, light) => {
    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs(((deg / 60) % 2) - 1));
    const m = light - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;
    if (deg < 60) [r, g, b] = [c, x, 0];
    else if (deg < 120) [r, g, b] = [x, c, 0];
    else if (deg < 180) [r, g, b] = [0, c, x];
    else if (deg < 240) [r, g, b] = [0, x, c];
    else if (deg < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [r, g, b].map((v) => Math.round((v + m) * 255));
  };
  const top = toRgb(hue, 0.45, 0.36);
  const bottom = toRgb(hue2, 0.5, 0.18);
  for (let y = 0; y < height; y += 1) {
    const t = y / (height - 1);
    const r = Math.round(top[0] + (bottom[0] - top[0]) * t);
    const g = Math.round(top[1] + (bottom[1] - top[1]) * t);
    const b = Math.round(top[2] + (bottom[2] - top[2]) * t);
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
    }
  }
  const accent = [245, 250, 252];
  const card = [236, 241, 248];
  const drawRect = (x, y, w, hgt, color) => {
    for (let py = y; py < Math.min(height, y + hgt); py += 1) {
      for (let px = x; px < Math.min(width, x + w); px += 1) {
        const i = (py * width + px) * 3;
        buf[i] = color[0];
        buf[i + 1] = color[1];
        buf[i + 2] = color[2];
      }
    }
  };
  drawRect(18, 18, 204, 30, [17, 24, 39]);
  drawRect(28, 27, 92 + (h % 40), 12, accent);
  drawRect(22, 62, 90, 58, card);
  drawRect(124, 62, 90, 58, card);
  drawRect(32, 74, 46, 8, toRgb(hue2, 0.6, 0.5));
  drawRect(32, 90, 68, 5, [148, 163, 184]);
  drawRect(32, 102, 52, 5, [203, 213, 225]);
  drawRect(134, 74, 46, 8, toRgb(hue, 0.6, 0.55));
  drawRect(134, 90, 68, 5, [148, 163, 184]);
  drawRect(134, 102, 52, 5, [203, 213, 225]);
  return encodeRgbPng(width, height, buf);
}

module.exports = {
  encodeRgbPng,
  createPlaceholderPng
};
