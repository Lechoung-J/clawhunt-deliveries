-- 本地离线工单归档台 · SQLite 数据结构（契约文件，解题时保持兼容）
-- 运行库位于 <userData>/tickets.db，首次启动时由 data/seed/tickets.seed.db 复制得到。

CREATE TABLE IF NOT EXISTS tickets (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'archived')),
  priority      TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  assignee      TEXT NOT NULL DEFAULT '',
  version       INTEGER NOT NULL DEFAULT 1,
  archived_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ticket_relations (
  ticket_id         TEXT NOT NULL,
  related_ticket_id TEXT NOT NULL,
  relation_type     TEXT NOT NULL DEFAULT 'related',
  PRIMARY KEY (ticket_id, related_ticket_id)
);

CREATE TABLE IF NOT EXISTS attachments (
  id          TEXT PRIMARY KEY,
  ticket_id   TEXT NOT NULL,
  filename    TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL DEFAULT 0,
  sha256      TEXT NOT NULL DEFAULT '',
  verified    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS draft_locks (
  ticket_id    TEXT PRIMARY KEY,
  window_id    INTEGER NOT NULL,
  acquired_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS draft_buffers (
  ticket_id   TEXT PRIMARY KEY,
  window_id   INTEGER,
  payload     TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id   TEXT,
  action      TEXT NOT NULL,
  detail      TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attachments_ticket ON attachments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_audit_ticket ON audit_log(ticket_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
