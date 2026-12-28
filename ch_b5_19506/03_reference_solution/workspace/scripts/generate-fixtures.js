#!/usr/bin/env node
'use strict';

/**
 * Original fixture generator for the Local Snippet Clipboard Manager starter.
 *
 * Everything produced here is synthetic and authored for this task:
 *   - fixtures/seed-entries.json : 20 seed history entries (12 text, 8 image)
 *   - fixtures/seed-thumbnails/*.png : 8 small original PNG diagrams
 *
 * The PNG encoder uses only Node built-ins (zlib + manual CRC32), so fixture
 * generation works offline and on any platform.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures');
const THUMB_DIR = path.join(FIXTURES_DIR, 'seed-thumbnails');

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

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgb.copy(raw, rowStart + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function mix(a, b, t) {
  return [
    clamp255(a[0] + (b[0] - a[0]) * t),
    clamp255(a[1] + (b[1] - a[1]) * t),
    clamp255(a[2] + (b[2] - a[2]) * t)
  ];
}

function fillRect(buf, width, height, x, y, w, h, color) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(width, Math.floor(x + w));
  const y1 = Math.min(height, Math.floor(y + h));
  for (let py = y0; py < y1; py += 1) {
    for (let px = x0; px < x1; px += 1) {
      const i = (py * width + px) * 3;
      buf[i] = color[0];
      buf[i + 1] = color[1];
      buf[i + 2] = color[2];
    }
  }
}

function fillCircle(buf, width, height, cx, cy, r, color) {
  const x0 = Math.max(0, Math.floor(cx - r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const x1 = Math.min(width, Math.floor(cx + r));
  const y1 = Math.min(height, Math.floor(cy + r));
  for (let py = y0; py < y1; py += 1) {
    for (let px = x0; px < x1; px += 1) {
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy <= r * r) {
        const i = (py * width + px) * 3;
        buf[i] = color[0];
        buf[i + 1] = color[1];
        buf[i + 2] = color[2];
      }
    }
  }
}

function makeThumbnail(index, palette) {
  const width = 240;
  const height = 140;
  const buf = Buffer.alloc(width * height * 3);
  const top = palette[0];
  const bottom = palette[1];
  const accent = palette[2];
  for (let y = 0; y < height; y += 1) {
    const base = mix(top, bottom, y / (height - 1));
    for (let x = 0; x < width; x += 1) {
      const wave = Math.sin((x / 24) + index * 0.9 + y / 18) * 6;
      const i = (y * width + x) * 3;
      buf[i] = clamp255(base[0] + wave);
      buf[i + 1] = clamp255(base[1] + wave * 0.6);
      buf[i + 2] = clamp255(base[2] - wave * 0.4);
    }
  }
  // Abstract "note card" composition; each thumbnail has a deterministic layout.
  fillRect(buf, width, height, 14, 14, 212, 28, [18, 24, 38]);
  fillRect(buf, width, height, 22, 22, 74 + index * 9, 12, accent);
  fillCircle(buf, width, height, 204, 28, 9, [247, 250, 252]);
  const cardCount = 2 + (index % 3);
  for (let c = 0; c < cardCount; c += 1) {
    const cx = 16 + c * 72;
    fillRect(buf, width, height, cx, 54, 62, 68, [245, 248, 252]);
    fillRect(buf, width, height, cx + 8, 63, 30 + ((index + c) % 4) * 8, 8, accent);
    fillRect(buf, width, height, cx + 8, 79, 46, 5, [148, 163, 184]);
    fillRect(buf, width, height, cx + 8, 89, 38, 5, [148, 163, 184]);
    fillRect(buf, width, height, cx + 8, 99, 42, 5, [203, 213, 225]);
    fillRect(buf, width, height, cx + 8, 109, 24, 5, [203, 213, 225]);
  }
  return encodePng(width, height, buf);
}

const PALETTES = [
  [[32, 58, 96], [15, 23, 42], [56, 189, 248]],
  [[64, 46, 103], [24, 20, 48], [196, 181, 253]],
  [[21, 94, 87], [9, 37, 40], [94, 234, 212]],
  [[110, 58, 32], [38, 22, 18], [253, 186, 116]],
  [[75, 85, 99], [17, 24, 39], [148, 163, 184]],
  [[88, 28, 60], [31, 15, 33], [244, 114, 182]],
  [[30, 64, 175], [12, 25, 67], [147, 197, 253]],
  [[22, 78, 99], [8, 30, 42], [103, 232, 249]]
];

const SEED_TEXTS = [
  { id: 'seed-01', content: '发布前检查清单：迁移脚本已在影子库回放，回滚脚本与负责人已登记。' },
  { id: 'seed-02', content: 'git 提交规范：标题不超过 72 字符，正文说明动机与影响范围。' },
  { id: 'seed-03', content: '索引原子写入：先写同目录临时文件，fsync 后 rename 替换目标文件。' },
  { id: 'seed-04', content: 'Node 调试内存：启动参数加 --max-old-space-size=4096 后再采集堆快照。' },
  { id: 'seed-05', content: '接口错误码约定：参数校验失败返回 400，未找到返回 404，冲突返回 409。' },
  { id: 'seed-06', content: 'SQLite 备份命令：使用 VACUUM INTO 生成一致性快照后再归档压缩。' },
  { id: 'seed-07', content: '前端列表虚拟滚动：仅渲染可视区域条目，滚动时复用节点避免抖动。' },
  { id: 'seed-08', content: '日志脱敏规则：令牌、邮箱与手机号在写入前统一替换为占位符。' },
  { id: 'seed-09', content: '时区处理提醒：数据库存 UTC 毫秒时间戳，界面按本地时区格式化。' },
  { id: 'seed-10', content: '批处理限流：每批 200 条，失败条目进入重试队列并记录原因。' },
  { id: 'seed-11', content: 'Electron 窗口状态：保存位置与尺寸前先校验显示器边界，避免离屏。' },
  { id: 'seed-12', content: '导出文件命名：使用小写短横线连接关键词，去掉路径分隔符。' }
];

const SEED_IMAGES = [
  { id: 'seed-13', content: '架构草图：主进程、预加载桥与渲染层的职责边界', thumb: 'seed-01.png' },
  { id: 'seed-14', content: '剪贴板轮询时序：轮询读取、规范化哈希、索引落盘', thumb: 'seed-02.png' },
  { id: 'seed-15', content: '搜索请求时序：旧词慢返回、新词快返回的竞态示意', thumb: 'seed-03.png' },
  { id: 'seed-16', content: '目录结构速览：索引文件、缩略图目录与导出目录', thumb: 'seed-04.png' },
  { id: 'seed-17', content: '配色板：界面主色、强调色与告警色', thumb: 'seed-05.png' },
  { id: 'seed-18', content: '快捷键示意：全局唤起与失焦再聚焦流程', thumb: 'seed-06.png' },
  { id: 'seed-19', content: '持久化写入：临时文件、重命名与目录 fsync', thumb: 'seed-07.png' },
  { id: 'seed-20', content: '清理流程：删除条目与磁盘缩略图同步回收', thumb: 'seed-08.png' }
];

function main() {
  fs.mkdirSync(THUMB_DIR, { recursive: true });
  for (let i = 0; i < PALETTES.length; i += 1) {
    const png = makeThumbnail(i, PALETTES[i]);
    fs.writeFileSync(path.join(THUMB_DIR, `seed-0${i + 1}.png`), png);
  }

  const newest = Date.UTC(2026, 0, 5, 9, 0, 0);
  const stepMs = 7 * 60 * 1000;
  const entries = [];

  for (let i = 0; i < SEED_TEXTS.length; i += 1) {
    const ts = newest - i * stepMs;
    entries.push({
      id: SEED_TEXTS[i].id,
      kind: 'text',
      title: SEED_TEXTS[i].content.slice(0, 18),
      content: SEED_TEXTS[i].content,
      thumbnail: null,
      createdAt: ts - 60 * 60 * 1000,
      updatedAt: ts,
      source: 'seed'
    });
  }
  for (let i = 0; i < SEED_IMAGES.length; i += 1) {
    const idx = SEED_TEXTS.length + i;
    const ts = newest - idx * stepMs;
    entries.push({
      id: SEED_IMAGES[i].id,
      kind: 'image',
      title: SEED_IMAGES[i].content.slice(0, 18),
      content: SEED_IMAGES[i].content,
      thumbnail: SEED_IMAGES[i].thumb,
      createdAt: ts - 60 * 60 * 1000,
      updatedAt: ts,
      source: 'seed'
    });
  }

  const fixture = {
    schemaVersion: 1,
    description: 'Original synthetic seed data for the Local Snippet Clipboard Manager task.',
    entries
  };
  fs.writeFileSync(path.join(FIXTURES_DIR, 'seed-entries.json'), JSON.stringify(fixture, null, 2) + '\n');
  console.log(`Generated ${entries.length} seed entries and ${PALETTES.length} PNG thumbnails in ${FIXTURES_DIR}`);
}

main();
