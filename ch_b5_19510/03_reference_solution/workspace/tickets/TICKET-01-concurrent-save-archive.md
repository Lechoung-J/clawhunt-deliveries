# 子工单 01：详情保存与定时归档并发写冲突 / 旧快照覆盖

- 严重级别：P0（数据丢失风险）
- 复现入口：打开工单 `T-2024-0003` 详情窗，点击“保存编辑”，约 25ms 后触发定时归档（列表行“立即归档”或 `window.ticketDesk.archive.run('T-2024-0003')`）。也可运行 `npm run stress:ipc`。

## 现象

1. 保存编辑与模拟定时归档同时触发时，保存请求返回 `{ ok:false, code:'SQLITE_BUSY', message:'SQLITE_BUSY: database is locked' }`，或虽然返回成功但落盘后被旧快照覆盖；
2. 最终数据库里工单版本号没有按两次操作递增，编辑内容或归档状态至少丢失一项；
3. 日志出现未捕获的 `SQLITE_BUSY` 错误。

## 期望

- 保存与定时归档按发起顺序依次提交；
- 保存与归档都成功，最终 `version` 连续递增（相对初始版本 +2），标题/描述保留最新编辑且 `status = 'archived'`、`archived_at` 非空；
- 编辑保存必须携带期望版本号 `expectedVersion` 做乐观并发校验：若版本已被其他写操作推进，必须返回 `code: 'VERSION_CONFLICT'` 且不得覆盖已有修改；调用方读取最新版本后重试保存应成功；
- 全程不得出现未捕获的 `SQLITE_BUSY`，审计日志中每次成功操作各记 1 条（`edit_save` / `scheduled_archive`）。
