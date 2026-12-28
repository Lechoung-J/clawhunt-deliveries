# 需求追踪表（Requirements Trace）

本表把招标/验收要求映射到可观察的验收行为与 `04_verifier/` 用例；不包含参考补丁内容。

## 1. 标书验收标准映射

| 编号 | 来源要求 | 可观察验收点 | Verifier 用例 | 初始工作区 | 参考解 |
| --- | --- | --- | --- | --- | --- |
| AC1-1 | 任务说明、初始 workspace、参考解、verifier 齐全 | 四目录 + 根 README/来源许可/SHA-256 清单完整，`fix.patch` 可干净应用并得到参考解 | `04_verifier/scripts/check-delivery.js`（交付自检）+ 文件清单 | — | — |
| AC1-2 | 环境能独立启动并稳定复现 | 干净 `/tmp` 副本 `npm ci` 成功；Electron smoke 连续两次退出 0；`repro` 连续两次复现 3 缺陷 | 干净目录复跑日志 `evidence_logs/clean_*` | 3 缺陷复现 | 全部修复 |
| AC2 | 干净目录独立复现、连续两次一致 | 同目录两轮 repro 归一化结果、独立目录 smoke 业务字段、verifier 24 用例状态一致 | `clean_validation_summary.json` 中 `comparisons` 下的 `sameSmoke`、`sameRepro`、`sameCaseStatuses` 均为 true | 9 通过 / 15 失败（两次一致） | 24 通过 / 0 失败（两次一致） |
| AC3-1 | 用例 1：连续相同内容去重、更新时间戳、置顶、上限裁剪 | 并发重复与跨来源/规范化变体只保留 1 条；`updatedAt` 前进并置顶；超过 50 条严格裁剪并清理淘汰缩略图 | `bug1.*`（4 条）、`anticheat.dedup_persisted_to_disk` | 失败（4/4、反作弊失败） | 通过 |
| AC3-2 | 用例 2：旧慢请求/新快请求、失焦唤起、导出状态 | 列表、结果计数、导出状态与导出文件仅保留最新关键词；旧回调（含导出后到达）被丢弃；失焦再唤起不恢复旧词 | `bug2.*`（3 条）、`anticheat.search_render_export_consistency` | 失败（3/3、反作弊失败） | 通过 |
| AC3-3 | 用例 3：路径漂移、删除缩略图残留、重启无悬空引用 | 索引只保存 `thumbnails/` 相对 POSIX 路径；移动 `userData` 后可读；删除同步清索引+文件；启动清理孤儿并修复悬空引用；失败时事务回滚 | `bug3.*`（5 条）、`anticheat.delete_removes_real_file` | 失败（5/5、反作弊失败） | 通过 |
| AC3-4 | 回归保护：列表渲染、历史读取、基础快捷键等不退化 | 20 条种子/8 缩略图/原子写入；IPC 7 通道基础读写搜索导出删除；空内容及全角空格拒绝且不改索引；快捷键适配器；事件流；渲染初始化/详情/顺序搜索/删除刷新 | `regression.*`（5 条）、`dom.*`（3 条） | 全部通过（8/8） | 全部通过（8/8） |
| AC3-5 | 反作弊：仅改 UI/屏蔽错误/硬编码不通过 | 落盘复读、动态随机关键词、真实磁盘文件删除、DOM/导出/真实检索结果三方一致 | `anticheat.*`（4 条） | 3 失败 / 1 通过 | 4 通过 |
| AC4 | 合规与授权清单 | 原创代码/夹具/缩略图无生产数据、凭证、隐私或未授权第三方代码；依赖逐项登记许可证 | `SOURCES_AND_LICENSES.md` + `MANIFEST.sha256.json` | N/A | N/A |
| AC5 | 人工走查、定位记录、截图、SHA-256 清单 | 初始 vs 修复后 4 张 Chrome 无头 + mock IPC 渲染截图；修复说明；全量 SHA-256 清单；验证报告 | `evidence_screenshots/*.png`、`VERIFICATION_REPORT.md`、`MANIFEST.sha256.json` | 缺陷截图 | 修复截图 |

## 2. 功能需求明细

| 需求 ID | 需求 | 详细边界 | 对应用例 | 初始 | 参考 |
| --- | --- | --- | --- | --- | --- |
| R1 | 内容规范化去重 | NFKC + CRLF/CR→LF + 首尾 trim；来源无关；图片按字节摘要 | `bug1.rapid_duplicate_dedup`、`bug1.cross_source_and_normalized_dedup` | 失败 | 通过 |
| R2 | 去重更新时间戳并置顶 | 保留原 `id/createdAt/thumbnail`；`updatedAt` 单调前进；重开后列表最新在前，落盘无重复。同毫秒按入库先后，时间相同时核对 createdAt 和 id | `bug1.pin_order_after_duplicate` | 失败 | 通过 |
| R3 | 并发入库一致性 | 同时发起多次相同内容入库按调用顺序生效，返回同一 `entry.id` | `bug1.rapid_duplicate_dedup`、`anticheat.dedup_persisted_to_disk` | 失败 | 通过 |
| R4 | 上限严格裁剪与淘汰清理 | 启动加载 55 条旧记录和运行时入库后，内存/落盘 `<= 50`；淘汰最旧条目并删除其无人引用的缩略图，无孤儿 | `bug1.cap_trim_evicts_oldest_and_cleans_files` | 失败 | 通过 |
| R5 | 搜索过期响应丢弃 | 旧慢/新快；列表、计数、导出状态、`exportState` 仅最新；搜索中删除选中项清空详情，防抖期间删除后 loading 复位 | `bug2.stale_slow_response_discarded`、`bug2.late_stale_response_after_export`、`anticheat.search_render_export_consistency` | 失败 | 通过 |
| R6 | 失焦再唤起保持当前输入 | focus 触发当前输入最新查询，不恢复失焦旧词；输入框值不被旧词覆盖 | `bug2.blur_refocus_uses_current_query` | 失败 | 通过 |
| R7 | 导出与最新搜索一致 | `exportCurrent` 使用最新关键词；导出文件内容/条目 ID 与最新搜索结果一致 | `bug2.stale_slow_response_discarded`、`dom.sequential_search_and_export` | 失败 / 回归通过 | 通过 |
| R8 | 缩略图相对路径与可移植 | 索引 `thumbnail` 以 `thumbnails/` 开头、POSIX 相对路径；移动 `userData` 后仍可解析；当前目录绝对路径和旧机器同名文件迁移 | `bug3.relative_thumbnail_paths_on_seed_and_ingest`、`bug3.portable_after_userdata_move` | 失败 | 通过 |
| R9 | 图片字节保留与占位图 | 图片片段原样落盘 PNG 字节；富文本/无字节片段生成占位 PNG；提供 `thumbnailDataUrl` | `bug3.relative_thumbnail_paths_on_seed_and_ingest`、`regression.seed_fixture_and_list` | 失败 / 回归通过 | 通过 |
| R10 | 删除事务一致 | 成功：索引与文件同步消失，重启不复活、无悬空/孤儿；失败：操作拒绝且索引与文件均保留 | `bug3.delete_removes_index_and_file`、`bug3.delete_rollback_on_unlink_failure`、`anticheat.delete_removes_real_file` | 失败 | 通过 |
| R11 | 启动一致性整理 | 删除未引用孤儿缩略图；缺失缩略图的条目清除引用并保留文本；干净重开无悬空引用 | `bug3.startup_sweep_and_dangling_repair` | 失败 | 通过 |
| R12 | 基础功能与契约回归 | 20 条种子/8 缩略图；IPC 7 通道；快捷键适配器；模拟事件流；渲染 DOM 初始化/搜索/详情/删除；空内容及全角空格拒绝且不改索引 | `regression.*`、`dom.*` | 通过 | 通过 |
| R13 | 公开契约稳定与离线无头 | 仅 Node 内置模块核心；无 Electron 依赖可跑 verifier；公开导出/通道/DOM ID 不变 | `regression.ipc_contract_basic`、`dom.*`、干净目录 `npm test` | 通过 | 通过 |

## 3. 明确不做/排除项

- 不包含云端同步、账号体系、应用商店签名上架、自动更新服务；
- 不要求真实系统剪贴板在无头 Linux 可用；剪贴板链路通过模拟事件流、快捷键适配器、核心入库与 Electron smoke 覆盖；
- 不引入真实生产数据、个人隐私或未授权第三方素材；所有夹具、缩略图与事件流均为本题原创合成数据。
