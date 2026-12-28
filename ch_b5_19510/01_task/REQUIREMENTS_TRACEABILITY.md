# 需求追踪表（Requirements Traceability）

| 编号 | 需求/验收点 | 标书承诺 / 来源 | 工作区落点 | 验证用例（`04_verifier`） | 相关文件 |
| --- | --- | --- | --- | --- | --- |
| R1 | 四个编号目录和截图目录 + 根 README / SOURCES_AND_LICENSES / MANIFEST | 派发要求、标书 AC1/AC4/AC5 | `01_task/`、`02_workspace_starter/`、`03_reference_solution/`、`04_verifier/`、`evidence_screenshots/` | 交付检查（MANIFEST.sha256.json） | — |
| R2 | 初始 workspace 可独立启动、离线运行、`--user-data-dir` 隔离 | 标书 AC2 | `src/main/main.js`、`paths.js`、`db.js`、`README.md` | 全部 Electron 真进程用例 | — |
| R3 | 预置 3 条关联历史工单 + 5 条附件索引 SQLite 种子库 | 标书材料要求 | `data/seed/tickets.seed.db`、`data/seed-tickets.json`、`scripts/build-seed-db.js` | `basic_list_search_shortcuts`、`basic_history_detail_save` | — |
| R4 | 500 条导出压测夹具（生成/内置数据） | 标书材料要求 | `fixtures/tickets-500.json`、`scripts/generate-fixtures.js`、`scripts/load-pressure-fixture.js` | `defect3_export_cancel_500`（验证器独立生成同构 500 条库） | — |
| R5 | 模拟定时归档触发器 | 标书材料要求 | `src/main/archive-scheduler.js`、`TICKET_DESK_ARCHIVE_TICK_MS`、列表行“立即归档” | `defect1_concurrent_save_archive`、`defect1b_stale_save_conflict` | `store.js`、`ipc.js` |
| R6 | 并发 IPC 压测夹具 | 标书材料要求 | `scripts/stress-concurrent-ipc.js`（`npm run stress:ipc`） | 交叉验证日志 `logs/stress-starter.log` / `logs/stress-reference.log` | — |
| R7 | 4 个待修缺陷子工单描述（工单口吻） | 派发要求、标书 | `02_workspace_starter/tickets/TICKET-01~04`、`01_task/BUG_REPORT.md` | — | — |
| R8 | 缺陷 1：并发保存+归档写竞态、SQLITE_BUSY、旧快照覆盖 | 标书 AC3 用例 1 | `src/main/store.js` | `defect1_concurrent_save_archive`、`defect1b_stale_save_conflict` | `store.js`、`archive-scheduler.js`、`detail.js` |
| R9 | 缺陷 2：强关/崩溃详情窗草稿锁残留、脏草稿、快照恢复失效 | 标书 AC3 用例 2 | `src/main/window-manager.js`、`store.js`、`renderer/detail.js` | `defect2_force_close_draft_lock`（Page.crash + 直接 window.close + 关闭按钮） | `window-manager.js`、`store.js`、`main.js` |
| R10 | 缺陷 3：500 条导出取消后状态卡死、`.tmp` 残留、双窗口不同步 | 标书 AC3 用例 3 | `src/main/exporter.js`、`main.js`、`renderer/list.js`、`renderer/detail.js` | `defect3_export_cancel_500` | `exporter.js`、`main.js`、`list.js` |
| R11 | 缺陷 4：列表-详情广播不同步、重开后重复操作、附件索引摘要 | 派发要求缺陷 4 | `src/main/ipc.js`、`window-manager.js`、`renderer/list.js` | `defect4_broadcast_dedup_attachment` | `ipc.js`、`window-manager.js` |
| R12 | 基础功能不退化（列表、历史读取、搜索筛选、快捷键、单次保存） | 标书 AC3 回归保护 | `renderer/list.js`、`detail.js` | `basic_list_search_shortcuts`、`basic_history_detail_save`（初始缺陷版本也必须通过） | 参考解保持契约不变 |
| R13 | 独立 verifier 不依赖参考解私有变量，覆盖功能/边界/回归/反作弊 | 标书 AC3 | `04_verifier/verify.js`、`lib/*`、`cases/*` | 7 个用例 + `anticheat/run_anticheat.js` | — |
| R14 | 初始 workspace 缺陷用例稳定失败、参考解全部通过 | 标书 AC1/AC3 | `04_verifier/verify.js --expect starter / all-pass` | 交叉验证日志 `logs/verify-starter.json`、`logs/verify-reference.json` | — |
| R15 | 空白目录 `npm ci` 连续跑通两次（含 Electron 二进制兜底） | 标书 AC2 | `package.json`、`package-lock.json`、`scripts/ensure-electron-binary.js` | 日志 `logs/npm-ci-starter-run1.log`、`logs/npm-ci-starter-run2.log` | — |
| R16 | 复现 vs 修复对比截图 | 标书 AC5、派发要求 | `evidence_screenshots/defect1~4_compare.png` + `raw/` | `04_verifier/capture_evidence.js` | — |
| R17 | 反作弊：残留临时文件、伪造状态变更、遗漏启动清理均须判败 | 标书 AC3 反作弊 | `04_verifier/anticheat/run_anticheat.js` | `logs/anticheat/summary.json` | — |
| R18 | 零敏感信息、原创代码与合成数据、依赖许可清单 | 标书 AC4、派发合规 | `SOURCES_AND_LICENSES.md`、`README.md` | 人工核查 + 依赖许可表 | — |
| R19 | 兼容 Linux 无头评测机（xvfb / `--no-sandbox` / 去 ELECTRON_RUN_AS_NODE） | 派发要求 | `04_verifier/lib/electron.js`、`scripts/stress-concurrent-ipc.js`、`scripts/ensure-electron-binary.js` | 仅静态检查，未在 Linux 实测 | — |
| R20 | 聚焦 8 个源码文件的补丁 `fix.patch` 与完整参考解 | 派发要求、标书 AC1 | `03_reference_solution/fix.patch`、`03_reference_solution/workspace/` | 干净副本应用补丁后运行 verifier | — |

## 验收用例映射（标书 AC3 三条 + 缺陷 4）

| 客户工单口吻用例 | verifier 用例 ID | 关键可观测断言 |
| --- | --- | --- |
| 用例 1：并发保存 vs 定时归档 | `defect1_concurrent_save_archive`、`defect1b_stale_save_conflict` | IPC 回执 `ok`/`VERSION_CONFLICT`、SQLite `version`/`status`/`archived_at`/`title`/`description`、`audit_log` 计数、stderr 无 `SQLITE_BUSY`、手动归档、扫描及定时归档后双窗同步 |
| 用例 2：强关详情窗草稿锁 | `defect2_force_close_draft_lock` | 启动时清空上次会话的锁与草稿，`Page.crash` 与直接 `window.close()` 后 `draft_locks`/`draft_buffers` 为空、重开返回 `ok:true`、详情 DOM 标题为已持久化快照且可编辑保存、`edit_save`=1 |
| 用例 3：500 条导出取消 | `defect3_export_cancel_500` | `exporter.status()` 回 `idle/cancelled`，计数归零且 `file=null`、双窗口 DOM `data-status`/`data-last-result`/进度 0%、`exports/*.tmp` 为空、500 工单+100 附件哈希不变、再次导出 CSV 500 行且无重复 |
| 用例 4：广播同步与重复操作 | `defect4_broadcast_dedup_attachment` | 列表 DOM 状态/版本/附件摘要同步、重开详情后改状态 `version` 恰好 +1、`status_update` 与 `attachment_verify` 审计各恰好 1 条/次 |
| 基础回归 | `basic_list_search_shortcuts`、`basic_history_detail_save` | 3 条种子工单 DOM、搜索/筛选、`Ctrl/⌘+F` 与 `Esc`、历史详情+附件+关联、单次保存 v3、关闭释放锁 |
| 反作弊 | `anticheat/run_anticheat.js` | 假清理 `.tmp` 导致 `defect3` 失败；假状态广播不写库导致 `defect4` 失败；遗漏启动清理导致 `defect2` 失败 |
