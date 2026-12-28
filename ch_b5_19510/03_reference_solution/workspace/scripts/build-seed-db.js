#!/usr/bin/env node
'use strict';

/**
 * 根据 data/seed-tickets.json 与 data/schema.sql 重新生成
 * data/seed/tickets.seed.db。脚本使用 Node.js 内置 node:sqlite
 * （Node >= 22.13.0 / Electron 41 主进程内置 Node 24 均可用）。
 */

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const root = path.resolve(__dirname, '..');
const schemaPath = path.join(root, 'data', 'schema.sql');
const seedJsonPath = path.join(root, 'data', 'seed-tickets.json');
const outDir = path.join(root, 'data', 'seed');
const outPath = path.join(outDir, 'tickets.seed.db');

function main() {
  fs.mkdirSync(outDir, { recursive: true });
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try { fs.unlinkSync(outPath + suffix); } catch (_err) { /* ignore */ }
  }

  const schema = fs.readFileSync(schemaPath, 'utf8');
  const seed = JSON.parse(fs.readFileSync(seedJsonPath, 'utf8'));
  const db = new DatabaseSync(outPath);
  db.exec('PRAGMA journal_mode = DELETE;');
  db.exec(schema);

  const insertTicket = db.prepare(`
    INSERT INTO tickets (id, title, description, status, priority, assignee, version, archived_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRelation = db.prepare(`
    INSERT INTO ticket_relations (ticket_id, related_ticket_id, relation_type) VALUES (?, ?, ?)
  `);
  const insertAttachment = db.prepare(`
    INSERT INTO attachments (id, ticket_id, filename, size_bytes, sha256, verified, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertAudit = db.prepare(`
    INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)
  `);

  for (const t of seed.tickets) {
    insertTicket.run(
      t.id, t.title, t.description, t.status, t.priority, t.assignee,
      t.version, t.archived_at, t.created_at, t.updated_at
    );
    for (const r of t.relations || []) {
      insertRelation.run(t.id, r.related_ticket_id, r.relation_type || 'related');
    }
    for (const a of t.attachments || []) {
      insertAttachment.run(
        a.id, t.id, a.filename, a.size_bytes, a.sha256, a.verified, a.created_at
      );
    }
    insertAudit.run(t.id, 'seed_import', 'synthetic seed ticket', t.created_at);
  }

  const count = db.prepare('SELECT COUNT(*) AS c FROM tickets').get().c;
  const attachCount = db.prepare('SELECT COUNT(*) AS c FROM attachments').get().c;
  db.close();
  console.log(`[build-seed] wrote ${path.relative(root, outPath)}: ${count} tickets, ${attachCount} attachments`);
}

main();
