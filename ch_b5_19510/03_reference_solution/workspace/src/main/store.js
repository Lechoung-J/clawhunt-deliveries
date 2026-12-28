'use strict';

/**
 * SQLite 数据访问层（参考解）。
 *
 * 关键修复：
 * 1. 全部写操作（保存、状态变更、附件核验、定时归档、草稿锁）进入主进程串行队列，
 *    通过单一长连接 + BEGIN IMMEDIATE 事务提交，避免连接间 SQLITE_BUSY；
 * 2. 保存/改状态在事务内校验 expectedVersion，冲突返回 VERSION_CONFLICT 且不落盘；
 * 3. 归档操作在事务内读取最新版本再递增，只更新归档字段，不覆盖标题/描述；
 * 4. 启动时清理陈旧草稿锁与草稿缓存，获取草稿锁时也会清理非活动窗口遗留的锁与缓存。
 */

const { connect } = require('./db');
const { nowIso, delay, safeParseJson } = require('./util');

let dbConn = null;
let queueTail = Promise.resolve();

function getDb() {
  if (!dbConn) {
    dbConn = connect({ timeout: 5000 });
    dbConn.exec('PRAGMA busy_timeout = 5000;');
  }
  return dbConn;
}

function enqueueWrite(task) {
  const run = queueTail.then(() => task(), () => task());
  queueTail = run.then(() => undefined, () => undefined);
  return run;
}

function inTransaction(fn) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (_e) { /* ignore */ }
    throw err;
  }
}

function rowToTicket(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assignee: row.assignee,
    version: row.version,
    archived_at: row.archived_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function listTickets() {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM tickets ORDER BY id ASC').all();
  const attachments = db.prepare('SELECT ticket_id, verified FROM attachments').all();
  const relations = db.prepare('SELECT ticket_id, related_ticket_id FROM ticket_relations').all();

  const attachMap = new Map();
  for (const a of attachments) {
    const entry = attachMap.get(a.ticket_id) || { total: 0, verified: 0 };
    entry.total += 1;
    if (a.verified) entry.verified += 1;
    attachMap.set(a.ticket_id, entry);
  }
  const relationMap = new Map();
  for (const r of relations) {
    if (!relationMap.has(r.ticket_id)) relationMap.set(r.ticket_id, new Set());
    if (!relationMap.has(r.related_ticket_id)) relationMap.set(r.related_ticket_id, new Set());
    relationMap.get(r.ticket_id).add(r.related_ticket_id);
    relationMap.get(r.related_ticket_id).add(r.ticket_id);
  }

  return {
    ok: true,
    tickets: rows.map((row) => {
      const att = attachMap.get(row.id) || { total: 0, verified: 0 };
      const rel = Array.from(relationMap.get(row.id) || []).sort();
      return {
        ...rowToTicket(row),
        attachments_total: att.total,
        attachments_verified: att.verified,
        relations: rel
      };
    })
  };
}

function getTicketDetail(ticketId) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
  if (!row) {
    return { ok: false, code: 'NOT_FOUND', message: `工单不存在：${ticketId}` };
  }
  const attachments = db.prepare('SELECT * FROM attachments WHERE ticket_id = ? ORDER BY id ASC').all(ticketId);
  const relatedRows = db.prepare(`
    SELECT t.id, t.title, t.status, r.relation_type
    FROM ticket_relations r
    JOIN tickets t ON t.id = CASE WHEN r.ticket_id = ? THEN r.related_ticket_id ELSE r.ticket_id END
    WHERE r.ticket_id = ? OR r.related_ticket_id = ?
    ORDER BY t.id ASC
  `).all(ticketId, ticketId, ticketId);
  const related = [];
  const seen = new Set();
  for (const item of relatedRows) {
    if (item.id === ticketId || seen.has(item.id)) continue;
    seen.add(item.id);
    related.push({
      id: item.id,
      title: item.title,
      status: item.status,
      relation_type: item.relation_type
    });
  }
  return {
    ok: true,
    ticket: rowToTicket(row),
    attachments: attachments.map((a) => ({
      id: a.id,
      ticket_id: a.ticket_id,
      filename: a.filename,
      size_bytes: a.size_bytes,
      sha256: a.sha256,
      verified: !!a.verified,
      created_at: a.created_at
    })),
    related
  };
}

function getForEdit(ticketId) {
  const detail = getTicketDetail(ticketId);
  if (!detail.ok) return detail;
  const db = getDb();
  const draftRow = db.prepare('SELECT * FROM draft_buffers WHERE ticket_id = ?').get(ticketId);
  let draft = null;
  if (draftRow) {
    // 仅在对应窗口仍持有锁时返回草稿，避免陈旧缓存污染重开窗口
    const lock = db.prepare('SELECT * FROM draft_locks WHERE ticket_id = ?').get(ticketId);
    if (lock && draftRow.window_id === lock.window_id) {
      draft = safeParseJson(draftRow.payload, null);
    }
  }
  return { ...detail, draft };
}

// 窗口关闭时立即撤销资格，不能等排队中的 SQL 清锁后才拒绝旧请求。
const activeEditors = new Map();

function queuedTransaction(task) {
  return enqueueWrite(() => inTransaction(task));
}

function notLocked() {
  return { ok: false, code: 'TICKET_NOT_LOCKED', message: '当前窗口未持有该工单草稿锁' };
}

function editTransaction(ticketId, windowId, task) {
  return inTransaction((db) => {
    if (windowId == null || activeEditors.get(windowId) !== ticketId) return notLocked();
    const lock = db.prepare('SELECT 1 FROM draft_locks WHERE ticket_id = ? AND window_id = ?')
      .get(ticketId, windowId);
    return lock ? task(db) : notLocked();
  });
}

function cleanupStaleDraftState() {
  return queuedTransaction((db) => {
    db.exec('DELETE FROM draft_locks; DELETE FROM draft_buffers;');
    return { ok: true };
  });
}

function acquireDraftLock(ticketId, windowId) {
  activeEditors.set(windowId, ticketId);
  return queuedTransaction((db) => {
    if (activeEditors.get(windowId) !== ticketId) return notLocked();
    const existing = db.prepare('SELECT window_id FROM draft_locks WHERE ticket_id = ?').get(ticketId);
    if (existing && activeEditors.get(existing.window_id) === ticketId) {
      if (existing.window_id === windowId) return { ok: true };
      return {
        ok: false,
        code: 'TICKET_LOCKED',
        message: `工单 ${ticketId} 正在另一个详情窗口中编辑，请先保存并关闭该窗口。`
      };
    }
    db.prepare('DELETE FROM draft_locks WHERE ticket_id = ?').run(ticketId);
    db.prepare('DELETE FROM draft_buffers WHERE ticket_id = ?').run(ticketId);
    db.prepare('INSERT INTO draft_locks (ticket_id, window_id, acquired_at) VALUES (?, ?, ?)')
      .run(ticketId, windowId, nowIso());
    return { ok: true };
  });
}

function deleteOwnedDraft(db, ticketId, windowId) {
  db.prepare('DELETE FROM draft_buffers WHERE ticket_id = ? AND window_id = ?').run(ticketId, windowId);
}

function releaseDraftLockAndBuffer(ticketId, windowId) {
  if (windowId == null || activeEditors.get(windowId) !== ticketId) return Promise.resolve(notLocked());
  activeEditors.delete(windowId);
  return queuedTransaction((db) => {
    deleteOwnedDraft(db, ticketId, windowId);
    db.prepare('DELETE FROM draft_locks WHERE ticket_id = ? AND window_id = ?').run(ticketId, windowId);
    return { ok: true };
  });
}

function saveDraft(ticketId, windowId, draft) {
  return enqueueWrite(() => editTransaction(ticketId, windowId, (db) => {
    db.prepare(`
      INSERT INTO draft_buffers (ticket_id, window_id, payload, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(ticket_id) DO UPDATE SET
        window_id = excluded.window_id,
        payload = excluded.payload,
        updated_at = excluded.updated_at
    `).run(ticketId, windowId, JSON.stringify(draft || {}), nowIso());
    return { ok: true };
  }));
}

function clearDraftBuffer(ticketId, windowId) {
  return enqueueWrite(() => editTransaction(ticketId, windowId, (db) => {
    deleteOwnedDraft(db, ticketId, windowId);
    return { ok: true };
  }));
}

function getAllTicketsForExport() {
  const db = getDb();
  return db.prepare('SELECT id, title, status, priority, assignee, version, updated_at FROM tickets ORDER BY id ASC').all();
}

async function saveTicket(ticketId, patch, expectedVersion, windowId) {
  return enqueueWrite(async () => {
    await delay(50);
    const result = editTransaction(ticketId, windowId, (db) => {
      const current = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
      if (!current) {
        return { ok: false, code: 'NOT_FOUND', message: `工单不存在：${ticketId}` };
      }
      if (expectedVersion !== undefined && expectedVersion !== null && Number(expectedVersion) !== current.version) {
        return {
          ok: false,
          code: 'VERSION_CONFLICT',
          message: `版本号冲突：期望 ${expectedVersion}，当前 ${current.version}`,
          currentVersion: current.version
        };
      }
      const next = {
        title: patch && patch.title !== undefined ? String(patch.title) : current.title,
        description: patch && patch.description !== undefined ? String(patch.description) : current.description,
        priority: patch && patch.priority !== undefined ? String(patch.priority) : current.priority,
        assignee: patch && patch.assignee !== undefined ? String(patch.assignee) : current.assignee
      };
      const nextVersion = current.version + 1;
      db.prepare(`
        UPDATE tickets
        SET title = ?, description = ?, priority = ?, assignee = ?, version = ?, updated_at = ?
        WHERE id = ?
      `).run(next.title, next.description, next.priority, next.assignee, nextVersion, nowIso(), ticketId);
      db.prepare('INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
        .run(ticketId, 'edit_save', JSON.stringify({ version: nextVersion }), nowIso());
      deleteOwnedDraft(db, ticketId, windowId);
      return { ok: true, ticketId };
    });
    if (!result.ok) return result;
    const detail = getTicketDetail(ticketId);
    return { ok: true, ticket: detail.ticket };
  });
}

async function updateStatus(ticketId, status, expectedVersion, windowId) {
  if (!['open', 'in_progress', 'archived'].includes(status)) {
    return { ok: false, code: 'INVALID_STATUS', message: `非法状态：${status}` };
  }
  return enqueueWrite(async () => {
    const result = editTransaction(ticketId, windowId, (db) => {
      const current = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
      if (!current) {
        return { ok: false, code: 'NOT_FOUND', message: `工单不存在：${ticketId}` };
      }
      if (expectedVersion !== undefined && expectedVersion !== null && Number(expectedVersion) !== current.version) {
        return {
          ok: false,
          code: 'VERSION_CONFLICT',
          message: `版本号冲突：期望 ${expectedVersion}，当前 ${current.version}`,
          currentVersion: current.version
        };
      }
      const nextVersion = current.version + 1;
      const archivedAt = status === 'archived' ? nowIso() : null;
      db.prepare(`
        UPDATE tickets
        SET status = ?, archived_at = ?, version = ?, updated_at = ?
        WHERE id = ?
      `).run(status, archivedAt, nextVersion, nowIso(), ticketId);
      db.prepare('INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
        .run(ticketId, 'status_update', JSON.stringify({ status }), nowIso());
      return { ok: true };
    });
    if (!result.ok) return result;
    const detail = getTicketDetail(ticketId);
    return { ok: true, ticket: detail.ticket };
  });
}

function setAttachmentVerified(ticketId, attachmentId, verified, windowId) {
  return enqueueWrite(async () => {
    const result = editTransaction(ticketId, windowId, (db) => {
      const info = db.prepare('UPDATE attachments SET verified = ? WHERE id = ? AND ticket_id = ?')
        .run(verified ? 1 : 0, attachmentId, ticketId);
      if (info.changes === 0) {
        return { ok: false, code: 'NOT_FOUND', message: `附件不存在：${attachmentId}` };
      }
      db.prepare('INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
        .run(ticketId, 'attachment_verify', JSON.stringify({ attachmentId, verified: !!verified }), nowIso());
      return { ok: true };
    });
    if (!result.ok) return result;
    const detail = getTicketDetail(ticketId);
    const attachment = detail.attachments.find((a) => a.id === attachmentId) || null;
    return { ok: true, attachment, ticket: detail.ticket };
  });
}

async function archiveTicket(ticketId) {
  return enqueueWrite(async () => {
    const result = inTransaction((db) => {
      const current = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
      if (!current) {
        return { ok: false, code: 'NOT_FOUND', message: `工单不存在：${ticketId}` };
      }
      if (current.status === 'archived') {
        return { ok: true, skipped: true };
      }
      const nextVersion = current.version + 1;
      const now = nowIso();
      db.prepare(`
        UPDATE tickets
        SET status = 'archived', archived_at = ?, version = ?, updated_at = ?
        WHERE id = ?
      `).run(now, nextVersion, now, ticketId);
      db.prepare('INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
        .run(ticketId, 'scheduled_archive', JSON.stringify({ from: current.status }), now);
      return { ok: true, skipped: false };
    });
    if (!result.ok) return result;
    const detail = getTicketDetail(ticketId);
    return { ok: true, skipped: !!result.skipped, ticket: detail.ticket };
  });
}

async function archiveScan(runArchive = archiveTicket) {
  const list = listTickets();
  const results = [];
  for (const ticket of list.tickets) {
    const res = await runArchive(ticket.id);
    results.push({ id: ticket.id, ok: res.ok, skipped: !!res.skipped });
  }
  return { ok: true, results };
}

module.exports = {
  listTickets,
  getTicketDetail,
  getForEdit,
  cleanupStaleDraftState,
  acquireDraftLock,
  releaseDraftLockAndBuffer,
  saveDraft,
  clearDraftBuffer,
  getAllTicketsForExport,
  saveTicket,
  updateStatus,
  setAttachmentVerified,
  archiveTicket,
  archiveScan
};
