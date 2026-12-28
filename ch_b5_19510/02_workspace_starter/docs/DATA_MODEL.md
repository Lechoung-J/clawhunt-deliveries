# 数据模型与文件布局契约

## 1. 运行时路径

| 用途 | 路径 |
| --- | --- |
| 用户数据目录 | Electron `app.getPath('userData')`（启动参数 `--user-data-dir=<dir>` 可完全隔离） |
| 运行数据库 | `<userData>/tickets.db`（首次启动时从 `data/seed/tickets.seed.db` 复制） |
| 导出目录 | `<userData>/exports/` |
| 导出临时文件 | `<userData>/exports/*.tmp` |
| 导出最终文件 | `<userData>/exports/tickets-export-*.csv` |

种子库由 `scripts/build-seed-db.js` 根据 `data/seed-tickets.json` 与 `data/schema.sql` 生成，包含 3 条互相关联的历史工单与 5 条附件索引，全部为原创虚构数据。

## 2. SQLite 表结构（契约）

完整 DDL 见 `data/schema.sql`，解题时不得删除或重命名既有表/列，可新增辅助表或索引。

- `tickets`：`id, title, description, status(open|in_progress|archived), priority(low|normal|high), assignee, version, archived_at, created_at, updated_at`
  - `version` 为乐观并发版本号，每次成功写入（编辑保存、状态变更、定时归档）必须递增 1。
- `ticket_relations`：`ticket_id, related_ticket_id, relation_type`，关联关系按双向读取。
- `attachments`：`id, ticket_id, filename, size_bytes, sha256, verified(0|1), created_at`。
- `draft_locks`：`ticket_id PRIMARY KEY, window_id, acquired_at`，详情编辑窗打开期间持有草稿锁。
- `draft_buffers`：`ticket_id PRIMARY KEY, window_id, payload(JSON), updated_at`，详情窗未保存草稿缓存。
- `audit_log`：`id, ticket_id, action, detail, created_at`，用于审计追踪。动作名契约：
  - `edit_save`：详情保存成功时写入 1 条；
  - `status_update`：详情状态变更成功时写入 1 条；
  - `attachment_verify`：附件核验状态更新成功时写入 1 条；
  - `scheduled_archive`：定时归档任务成功归档时写入 1 条；
  - `seed_import`：种子初始化记录。

## 3. 导出 CSV 契约

- 首行表头固定为：`id,title,status,priority,assignee,version,updated_at`
- 数据行按 `id` 升序排列，每条工单一行，字段含逗号/引号/换行时按标准 CSV 双引号转义。
- 导出过程写入 `*.tmp`，完成后再原子重命名为 `*.csv`。
- 取消导出或失败时必须清理 `exports/` 下全部 `*.tmp` 残留，最终状态回到 `idle`。

## 4. 500 条压测夹具

- `fixtures/tickets-500.json` 由 `scripts/generate-fixtures.js` 确定性生成（`EXP-0001` ~ `EXP-0500`）。
- `scripts/load-pressure-fixture.js --out <dir>/tickets.db` 可将 500 条数据写入独立数据库，再用 `--user-data-dir=<dir>` 启动桌面端复现大批量导出/取消。
