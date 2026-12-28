'use strict';

/**
 * 验证器侧独立数据库读取与夹具构造。
 * 只依赖数据契约（docs/DATA_MODEL.md 中的表结构），不读取被测源码内部变量。
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'archived')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  assignee TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ticket_relations (
  ticket_id TEXT NOT NULL,
  related_ticket_id TEXT NOT NULL,
  relation_type TEXT NOT NULL DEFAULT 'related',
  PRIMARY KEY (ticket_id, related_ticket_id)
);
CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS draft_locks (
  ticket_id TEXT PRIMARY KEY,
  window_id INTEGER NOT NULL,
  acquired_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS draft_buffers (
  ticket_id TEXT PRIMARY KEY,
  window_id INTEGER,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_ticket ON attachments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_audit_ticket ON audit_log(ticket_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
`;

function dbPath(userDataDir) {
  return path.join(userDataDir, 'tickets.db');
}

function withDb(userDataDir, fn) {
  const db = new DatabaseSync(dbPath(userDataDir), { readOnly: true });
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

function getTicket(userDataDir, ticketId) {
  return withDb(userDataDir, (db) => {
    const row = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
    return row ? { ...row } : null;
  });
}

function listTickets(userDataDir) {
  return withDb(userDataDir, (db) => db.prepare('SELECT * FROM tickets ORDER BY id ASC').all().map((r) => ({ ...r })));
}

function countAudit(userDataDir, ticketId, action) {
  return withDb(userDataDir, (db) => {
    if (ticketId) {
      return db.prepare('SELECT COUNT(*) AS c FROM audit_log WHERE ticket_id = ? AND action = ?').get(ticketId, action).c;
    }
    return db.prepare('SELECT COUNT(*) AS c FROM audit_log WHERE action = ?').get(action).c;
  });
}

function auditActions(userDataDir, ticketId) {
  return withDb(userDataDir, (db) => db.prepare('SELECT action, COUNT(*) AS c FROM audit_log WHERE ticket_id = ? GROUP BY action ORDER BY action').all(ticketId).map((r) => ({ ...r })));
}

function getDraftLocks(userDataDir) {
  return withDb(userDataDir, (db) => db.prepare('SELECT * FROM draft_locks').all().map((r) => ({ ...r })));
}

function getDraftBuffers(userDataDir) {
  return withDb(userDataDir, (db) => db.prepare('SELECT * FROM draft_buffers').all().map((r) => ({ ...r })));
}

function getAttachments(userDataDir, ticketId) {
  return withDb(userDataDir, (db) => db.prepare('SELECT * FROM attachments WHERE ticket_id = ? ORDER BY id').all(ticketId).map((r) => ({ ...r })));
}

function ticketsSnapshotHash(userDataDir) {
  return withDb(userDataDir, (db) => {
    const tickets = db.prepare('SELECT id, title, description, status, priority, assignee, version, archived_at, created_at, updated_at FROM tickets ORDER BY id ASC').all();
    const attachments = db.prepare('SELECT id, ticket_id, filename, size_bytes, sha256, verified, created_at FROM attachments ORDER BY id ASC').all();
    const hash = (rows) => crypto.createHash('sha256').update(JSON.stringify(rows.map((r) => ({ ...r })))).digest('hex');
    return {
      ticketCount: tickets.length,
      attachmentCount: attachments.length,
      ticketsHash: hash(tickets),
      attachmentsHash: hash(attachments)
    };
  });
}

/**
 * 构造 500 条压测工单数据库到 <userDataDir>/tickets.db。
 * 与 workspace 的 fixtures/tickets-500.json 采用同一确定性算法，
 * 但验证器独立生成，避免被测工作区篡改夹具绕过检查。
 */
function createPressureDatabase(userDataDir, count = 500) {
  fs.mkdirSync(userDataDir, { recursive: true });
  const target = dbPath(userDataDir);
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try { fs.unlinkSync(target + suffix); } catch (_err) { /* ignore */ }
  }
  const db = new DatabaseSync(target, { timeout: 5000 });
  try {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec(SCHEMA_SQL);
    const insertTicket = db.prepare(`
      INSERT INTO tickets (id, title, description, status, priority, assignee, version, archived_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertAttachment = db.prepare(`
      INSERT INTO attachments (id, ticket_id, filename, size_bytes, sha256, verified, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const statuses = ['open', 'in_progress', 'archived'];
    const priorities = ['low', 'normal', 'high'];
    const pad4 = (n) => String(n).padStart(4, '0');
    const baseTime = Date.parse('2025-02-01T08:00:00.000Z');
    db.exec('BEGIN');
    for (let i = 1; i <= count; i++) {
      const id = `EXP-${pad4(i)}`;
      const status = statuses[(i - 1) % statuses.length];
      const createdAt = new Date(baseTime + i * 60000).toISOString();
      const updatedAt = new Date(baseTime + i * 60000 + 30000).toISOString();
      insertTicket.run(
        id,
        `归档压测工单 #${pad4(i)}`,
        `离线批量导出压测样例数据 #${pad4(i)}，仅用于本地性能与取消流程验证。`,
        status,
        priorities[(i - 1) % priorities.length],
        '归档批处理',
        1,
        status === 'archived' ? updatedAt : null,
        createdAt,
        updatedAt
      );
      if (i % 5 === 0) {
        insertAttachment.run(
          `ATT-EXP-${pad4(i)}`,
          id,
          `压测附件-${pad4(i)}.txt`,
          512 + i,
          `exp-fixture-${pad4(i)}`.padEnd(64, '0').slice(0, 64),
          0,
          createdAt
        );
      }
    }
    db.exec('COMMIT');
  } finally {
    db.close();
  }
  return target;
}

function readExportsDir(userDataDir) {
  const dir = path.join(userDataDir, 'exports');
  try {
    return fs.readdirSync(dir);
  } catch (_err) {
    return [];
  }
}

module.exports = {
  SCHEMA_SQL,
  dbPath,
  withDb,
  getTicket,
  listTickets,
  countAudit,
  auditActions,
  getDraftLocks,
  getDraftBuffers,
  getAttachments,
  ticketsSnapshotHash,
  createPressureDatabase,
  readExportsDir
};
