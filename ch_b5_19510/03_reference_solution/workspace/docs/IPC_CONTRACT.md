# 预加载桥与界面契约

解题时保持以下对外契约不变（内部实现可自由重构，只要修复根因且行为满足验收）：

## 1. `window.ticketDesk`（`src/main/preload.js`）

所有 RPC 方法返回 Promise，结果对象遵循 `{ ok: true, ... }` 或 `{ ok: false, code, message }`。

- `ticketDesk.tickets.list()` → `{ ok, tickets: [...] }`
- `ticketDesk.tickets.get(ticketId)` → `{ ok, ticket, attachments, related }`
- `ticketDesk.tickets.openDetail(ticketId)` → `{ ok, windowId }` 或 `{ ok:false, code:'TICKET_LOCKED', message }`
- `ticketDesk.tickets.getForEdit(ticketId)` → `{ ok, ticket, attachments, related, draft }`
- `ticketDesk.tickets.save(ticketId, patch, expectedVersion)` → `{ ok, ticket }` / `{ ok:false, code, message, currentVersion? }`
- `ticketDesk.tickets.updateStatus(ticketId, status, expectedVersion)` → `{ ok, ticket }` / `{ ok:false, code, message }`
- `ticketDesk.tickets.toggleAttachment(ticketId, attachmentId, verified)` → `{ ok, attachment, ticket }`
- `ticketDesk.drafts.update(ticketId, draft)`、`ticketDesk.drafts.clear(ticketId)`、`ticketDesk.drafts.discard(ticketId)`
- `ticketDesk.archive.run(ticketId)`、`ticketDesk.archive.scan()`
- `ticketDesk.exporter.start()`、`ticketDesk.exporter.cancel()`、`ticketDesk.exporter.status()`
  - `state` 字段：`{ status: 'idle'|'exporting', processed, total, file, lastResult: null|'completed'|'cancelled'|'failed', error }`
  - 取消后必须：`status === 'idle'`、`lastResult === 'cancelled'`、`processed === 0`、`total === 0`、`file === null`，并清理全部 `*.tmp`。
- `ticketDesk.window.closeSelf()`：请求主进程关闭当前窗口
- `ticketDesk.app.info()`：返回本地路径信息（排障用）
- `ticketDesk.events.onTicketsChanged(cb)`、`ticketDesk.events.onExportStatus(cb)`：返回取消订阅函数

## 2. IPC 通道

- `td:rpc`：基础通道（列表、打开详情、归档、导出、草稿弃置、关闭窗口、app.info）
- `td:detail-rpc`：详情通道（`tickets.getForEdit`、`tickets.save`、`tickets.updateStatus`、`tickets.toggleAttachment`、`drafts.update`、`drafts.clear`）
- `td:response`：响应 { id, result }
- `td:tickets-changed`：工单变更广播（修复后应发给所有窗口，单源真相）
- `td:export-status`：导出状态广播（修复后应发给所有窗口）

## 3. 界面 `data-testid` 契约

列表窗：`search-input`、`status-filter`、`archive-scan`、`export-start`、`export-cancel`、`export-status`（含 `data-status`、`data-last-result`）、`export-progress-fill`、`export-progress-text`、`export-file`、`ticket-count`、`list-message`、`ticket-tbody`、`ticket-row[data-ticket-id]` 及行内 `ticket-id`/`ticket-title`/`ticket-status[data-status]`/`ticket-version[data-version]`/`ticket-attachments[data-verified][data-total]`/`ticket-relations`/`open-detail`/`archive-ticket`。

详情窗：`detail-ticket-id`、`detail-version[data-version]`、`detail-lock-state`、`close-detail`、`detail-error`、`detail-message`、`edit-title`、`edit-description`、`edit-status`、`edit-priority`、`edit-assignee`、`save-ticket`、`attachment-summary`、`attachments`、`attachment-row[data-attachment-id]`、`attachment-verified[data-verified]`、`toggle-attachment[data-attachment-id]`、`related-tickets`、`related-item[data-related-id]`、`detail-export-status[data-status][data-last-result]`、`detail-export-progress-fill`、`detail-export-progress-text`、`detail-export-file`。

## 4. 业务语义

- 详情窗打开成功获得草稿锁；窗口正常关闭、点击“关闭窗口”、窗口被直接关闭或渲染进程崩溃时，必须释放该工单的草稿锁并清除未保存草稿缓存，重开后展示 `tickets` 表中最近一次已持久化快照。
- 主进程所有写操作（保存、改状态、附件核验、定时归档）应串行执行事务，写前校验期望版本；版本不一致返回 `code: 'VERSION_CONFLICT'` 且不得写入；完成后递增 `version` 并写 `audit_log`。
- 定时归档与保存并发时：先发起的保存必须先提交并保留用户编辑，随后归档提交，最终状态为 `archived`、版本递增两次、无 `SQLITE_BUSY` 泄漏。
- 每次成功的写操作只执行一次、只广播一次；任何窗口都应收到变更广播并刷新对应工单显示。
