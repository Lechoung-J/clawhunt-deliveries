'use strict';

/**
 * SQLite 数据访问层。
 */

const { connect } = require('./db');
const { nowIso, delay, safeParseJson } = require('./util');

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
  const db = connect();
  try {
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
  } finally {
    db.close();
  }
}

function getTicketDetail(ticketId) {
  const db = connect();
  try {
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
  } finally {
    db.close();
  }
}

function getForEdit(ticketId) {
  const detail = getTicketDetail(ticketId);
  if (!detail.ok) return detail;
  const db = connect();
  try {
    const draftRow = db.prepare('SELECT * FROM draft_buffers WHERE ticket_id = ?').get(ticketId);
    const draft = draftRow ? safeParseJson(draftRow.payload, null) : null;
    return { ...detail, draft };
  } finally {
    db.close();
  }
}

function acquireDraftLock(ticketId, windowId) {
  const db = connect();
  try {
    const existing = db.prepare('SELECT * FROM draft_locks WHERE ticket_id = ?').get(ticketId);
    if (existing) {
      return {
        ok: false,
        code: 'TICKET_LOCKED',
        message: `工单 ${ticketId} 正在另一个详情窗口中编辑，请先保存并关闭该窗口。`
      };
    }
    db.prepare('INSERT INTO draft_locks (ticket_id, window_id, acquired_at) VALUES (?, ?, ?)').run(ticketId, windowId, nowIso());
    return { ok: true };
  } finally {
    db.close();
  }
}

function releaseDraftLockAndBuffer(ticketId, windowId) {
  const db = connect();
  try {
    if (windowId === undefined || windowId === null) {
      db.prepare('DELETE FROM draft_locks WHERE ticket_id = ?').run(ticketId);
    } else {
      db.prepare('DELETE FROM draft_locks WHERE ticket_id = ? AND window_id = ?').run(ticketId, windowId);
    }
    db.prepare('DELETE FROM draft_buffers WHERE ticket_id = ?').run(ticketId);
    return { ok: true };
  } finally {
    db.close();
  }
}

function saveDraft(ticketId, windowId, draft) {
  const db = connect();
  try {
    db.prepare(`
      INSERT INTO draft_buffers (ticket_id, window_id, payload, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(ticket_id) DO UPDATE SET
        window_id = excluded.window_id,
        payload = excluded.payload,
        updated_at = excluded.updated_at
    `).run(ticketId, windowId, JSON.stringify(draft || {}), nowIso());
    return { ok: true };
  } finally {
    db.close();
  }
}

function clearDraftBuffer(ticketId) {
  const db = connect();
  try {
    db.prepare('DELETE FROM draft_buffers WHERE ticket_id = ?').run(ticketId);
    return { ok: true };
  } finally {
    db.close();
  }
}

function getAllTicketsForExport() {
  const db = connect();
  try {
    return db.prepare('SELECT id, title, status, priority, assignee, version, updated_at FROM tickets ORDER BY id ASC').all();
  } finally {
    db.close();
  }
}

/**
 * 保存详情编辑。
 */
async function saveTicket(ticketId, patch, expectedVersion, windowId) {
  const readDb = connect();
  let snapshot;
  try {
    snapshot = readDb.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
  } finally {
    readDb.close();
  }
  if (!snapshot) {
    return { ok: false, code: 'NOT_FOUND', message: `工单不存在：${ticketId}` };
  }
  if (expectedVersion !== undefined && expectedVersion !== null && Number(expectedVersion) !== snapshot.version) {
    return {
      ok: false,
      code: 'VERSION_CONFLICT',
      message: `版本号冲突：期望 ${expectedVersion}，当前 ${snapshot.version}`,
      currentVersion: snapshot.version
    };
  }

  await delay(50);

  const next = {
    title: patch && patch.title !== undefined ? String(patch.title) : snapshot.title,
    description: patch && patch.description !== undefined ? String(patch.description) : snapshot.description,
    priority: patch && patch.priority !== undefined ? String(patch.priority) : snapshot.priority,
    assignee: patch && patch.assignee !== undefined ? String(patch.assignee) : snapshot.assignee
  };
  const writeDb = connect();
  try {
    writeDb.exec('BEGIN IMMEDIATE');
    writeDb.prepare(`
      UPDATE tickets
      SET title = ?, description = ?, priority = ?, assignee = ?, status = ?, version = ?, updated_at = ?
      WHERE id = ?
    `).run(
      next.title, next.description, next.priority, next.assignee,
      snapshot.status, snapshot.version + 1, nowIso(), ticketId
    );
    writeDb.prepare('INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
      .run(ticketId, 'edit_save', JSON.stringify({ version: snapshot.version + 1 }), nowIso());
    writeDb.exec('COMMIT');
  } catch (err) {
    try { writeDb.exec('ROLLBACK'); } catch (_e) { /* ignore */ }
    throw err;
  } finally {
    writeDb.close();
  }

  const clearDb = connect();
  try {
    clearDb.prepare('DELETE FROM draft_buffers WHERE ticket_id = ?').run(ticketId);
  } finally {
    clearDb.close();
  }

  const detail = getTicketDetail(ticketId);
  return { ok: true, ticket: detail.ticket };
}

/**
 * 修改工单状态。
 */
async function updateStatus(ticketId, status, expectedVersion, windowId) {
  if (!['open', 'in_progress', 'archived'].includes(status)) {
    return { ok: false, code: 'INVALID_STATUS', message: `非法状态：${status}` };
  }
  const readDb = connect();
  let snapshot;
  try {
    snapshot = readDb.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
  } finally {
    readDb.close();
  }
  if (!snapshot) {
    return { ok: false, code: 'NOT_FOUND', message: `工单不存在：${ticketId}` };
  }
  if (expectedVersion !== undefined && expectedVersion !== null && Number(expectedVersion) !== snapshot.version) {
    return {
      ok: false,
      code: 'VERSION_CONFLICT',
      message: `版本号冲突：期望 ${expectedVersion}，当前 ${snapshot.version}`,
      currentVersion: snapshot.version
    };
  }

  await delay(20);

  const db = connect();
  try {
    db.exec('BEGIN IMMEDIATE');
    const archivedAt = status === 'archived' ? nowIso() : null;
    db.prepare(`
      UPDATE tickets
      SET status = ?, archived_at = ?, version = version + 1, updated_at = ?
      WHERE id = ?
    `).run(status, archivedAt, nowIso(), ticketId);
    db.prepare('INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
      .run(ticketId, 'status_update', JSON.stringify({ status }), nowIso());
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (_e) { /* ignore */ }
    throw err;
  } finally {
    db.close();
  }
  const detail = getTicketDetail(ticketId);
  return { ok: true, ticket: detail.ticket };
}

function setAttachmentVerified(ticketId, attachmentId, verified) {
  const db = connect();
  try {
    db.exec('BEGIN IMMEDIATE');
    const info = db.prepare('UPDATE attachments SET verified = ? WHERE id = ? AND ticket_id = ?')
      .run(verified ? 1 : 0, attachmentId, ticketId);
    if (info.changes === 0) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'NOT_FOUND', message: `附件不存在：${attachmentId}` };
    }
    db.prepare('INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
      .run(ticketId, 'attachment_verify', JSON.stringify({ attachmentId, verified: !!verified }), nowIso());
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (_e) { /* ignore */ }
    throw err;
  } finally {
    db.close();
  }
  const detail = getTicketDetail(ticketId);
  const attachment = detail.attachments.find((a) => a.id === attachmentId) || null;
  return { ok: true, attachment, ticket: detail.ticket };
}

/**
 * 模拟定时归档任务。
 */
async function archiveTicket(ticketId) {
  const db = connect();
  try {
    db.exec('BEGIN IMMEDIATE');
    const snapshot = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
    if (!snapshot) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'NOT_FOUND', message: `工单不存在：${ticketId}` };
    }
    await delay(120);
    if (snapshot.status === 'archived') {
      db.exec('COMMIT');
      const detail = getTicketDetail(ticketId);
      return { ok: true, skipped: true, ticket: detail.ticket };
    }
    db.prepare(`
      UPDATE tickets
      SET status = 'archived', archived_at = ?, version = ?, updated_at = ?
      WHERE id = ?
    `).run(nowIso(), snapshot.version + 1, nowIso(), ticketId);
    db.prepare('INSERT INTO audit_log (ticket_id, action, detail, created_at) VALUES (?, ?, ?, ?)')
      .run(ticketId, 'scheduled_archive', JSON.stringify({ from: snapshot.status }), nowIso());
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (_e) { /* ignore */ }
    throw err;
  } finally {
    db.close();
  }
  const detail = getTicketDetail(ticketId);
  return { ok: true, ticket: detail.ticket };
}

async function archiveScan() {
  const list = listTickets();
  const results = [];
  for (const ticket of list.tickets) {
    const res = await archiveTicket(ticket.id);
    results.push({ id: ticket.id, ok: res.ok, skipped: !!res.skipped });
  }
  return { ok: true, results };
}

module.exports = {
  listTickets,
  getTicketDetail,
  getForEdit,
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
