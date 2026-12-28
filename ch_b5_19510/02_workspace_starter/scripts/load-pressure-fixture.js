#!/usr/bin/env node
'use strict';

/**
 * 把 fixtures/tickets-500.json 中的 500 条压测工单写入一个独立数据库，
 * 供开发者本地复现大批量导出/取消场景。
 *
 * 用法：
 *   node scripts/load-pressure-fixture.js --out /tmp/ticketdesk-pressure/tickets.db
 *
 * 随后可用 `--user-data-dir=/tmp/ticketdesk-pressure` 启动桌面端。
 */

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const root = path.resolve(__dirname, '..');
const schemaPath = path.join(root, 'data', 'schema.sql');
const fixturePath = path.join(root, 'fixtures', 'tickets-500.json');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) {
      args.out = argv[++i];
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const outPath = path.resolve(args.out || path.join(root, '.local-pressure', 'tickets.db'));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try { fs.unlinkSync(outPath + suffix); } catch (_err) { /* ignore */ }
  }

  const schema = fs.readFileSync(schemaPath, 'utf8');
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const db = new DatabaseSync(outPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(schema);

  const insertTicket = db.prepare(`
    INSERT INTO tickets (id, title, description, status, priority, assignee, version, archived_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertAttachment = db.prepare(`
    INSERT INTO attachments (id, ticket_id, filename, size_bytes, sha256, verified, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  db.exec('BEGIN');
  for (const t of fixture.tickets) {
    insertTicket.run(
      t.id, t.title, t.description, t.status, t.priority, t.assignee,
      t.version, t.archived_at, t.created_at, t.updated_at
    );
    for (const a of t.attachments || []) {
      insertAttachment.run(a.id, t.id, a.filename, a.size_bytes, a.sha256, a.verified, a.created_at);
    }
  }
  db.exec('COMMIT');
  const count = db.prepare('SELECT COUNT(*) AS c FROM tickets').get().c;
  db.close();
  console.log(`[load-pressure] wrote ${outPath} (${count} tickets)`);
}

main();
