# CH-B5-19506 交叉验证与交付验收

2026-12-28 在 macOS arm64（Darwin 27.0.0）临时副本完成验收。初始工作区稳定复现 3 类缺陷，参考解和等价实现各通过 24 项。所有运行均无跳过。

## 1. 环境和边界

Node.js 要求 >= 22.12.0，实测 v26.12.1，npm 11.20.0。三个项目执行 `npm ci --no-audit --no-fund` 均退出 0。首次启动 Electron 需要二进制缓存或下载。日志中的临时路径和工作区前缀用 `<TMPDIR>`、`<DELIVERABLE_ROOT>` 表示。

verifier 在 Node 内运行应用核心、真实 IPC 处理器和渲染控制器，通过模拟 ipcMain 和 DOM 元素检查事件绑定、输出及磁盘文件。它不执行 Electron 主入口、preload 或浏览器引导脚本。Electron smoke 单独验证启动，Chrome 单独生成截图。

## 2. 自动化结果

| 分类 | 用例数 | 覆盖重点 | 初始工作区 | 参考解 |
| --- | --- | --- | --- | --- |
| `bug1_dedup_pin_cap` | 4 | 并发/跨来源/规范化去重、`updatedAt` 置顶、上限裁剪与淘汰清理 | 0/4 通过（全部失败） | 4/4 通过 |
| `bug2_search_race` | 3 | 旧慢/新快响应丢弃、失焦再唤起、导出后晚到旧响应 | 0/3 通过（全部失败） | 3/3 通过 |
| `bug3_thumbnail_lifecycle` | 5 | 相对路径、目录迁移、删除同步、启动整理、失败事务回滚 | 0/5 通过（全部失败） | 5/5 通过 |
| `regression` | 4 | 20 条种子/8 缩略图、空内容/缺失 ID 错误、快捷键适配器、模拟事件流 | 4/4 通过 | 4/4 通过 |
| `ipc_contract` | 1 | 7 个 IPC 通道与列表/读取/搜索/导出/删除基础契约 | 1/1 通过 | 1/1 通过 |
| `renderer_dom` | 3 | 初始化/详情、顺序搜索/清空/导出状态、删除文本刷新 | 3/3 通过 | 3/3 通过 |
| `anticheat` | 4 | 落盘复读、界面/导出/真实检索一致、真实文件删除、动态随机关键词 | 1/4 通过（3 条失败） | 4/4 通过 |
| **合计** | **24** | | **9 通过 / 15 失败（FAIL，退出码 1）** | **24 通过 / 0 失败（PASS，退出码 0）** |

每个工作区各执行一次 `npm test` 和两次 `node scripts/run-verification.js`。初始工作区每次通过 9 项、失败 15 项、退出 1。参考解每次通过 24 项、退出 0。逐项状态和子场景状态一致。见 `evidence_logs/verifier-*`、`clean_npm_test_*`、`clean_verifier_*` 和 `clean_validation_summary.json`。

- 同毫秒入库和重复复制使用固定时钟。另将同时间记录按正反顺序落盘，比较列表、搜索和导出。启动加载 55 条记录后，参考解保留最新 50 条并移除 5 张淘汰图片。全角空格触发 `EMPTY_CLIP`，磁盘索引字节不变。
- 两种旧绝对路径分别验证当前目录和旧机器同名图。回滚场景仅对目标路径注入 `EACCES`，参考解命中 `renameSync` 后拒绝删除，记录及图片保留，重开可读。模拟 UID 0 同样通过，见 `root_sim.log`。
- 控制器通过真实监听器处理模拟元素的输入和嵌套点击。旧参考控制器在 `control_old_controller.json` 同时出现删除后仍选中和加载状态未释放。修复后两项通过。
- `04_verifier/scripts/alternative.patch` 可应用于参考工作区副本。该对照使用 AbortController、反向写入索引并按条目 ID 命名种子图片。`alt_abort_controller_verifier.json` 记录 24 项通过。

## 3. 同目录复现和启动

两个工作区分别连续两次执行 `npm run repro -- --user-data-dir=/tmp/snippet-repro-check`，四次均退出 0。比较 JSON 时仅去除生成时间，按首次出现顺序替换随机图片 ID，保留文件间引用关系。每组两轮结果完全一致。未传目录的复现也各退出 0。

| 工作区 | 重复数 | 历史数 | 导出关键词 | 删除后图片残留 | 移动后可读 | reproducedCount |
| --- | --- | --- | --- | --- | --- | --- |
| starter | 4 | 51 | legacy-repro | 是 | 否 | 3 |
| reference | 1 | 50 | new-repro | 否 | 是 | 0 |

Electron 45.7.0（内置 Node 24.23.0）在两个工作区各执行两轮 smoke，均退出 0。每轮应用就绪，加载 20 条记录、7 个 IPC 通道，快捷键注册成功。除隔离目录外，同工作区两轮响应一致。Linux root 参数已用模拟平台和 UID 验证。未在 Linux 容器中启动 Electron。无显示服务时使用 `xvfb-run -a npm run smoke` 或 `xvfb-run -a npm start`，Linux root 自动加 `--no-sandbox`。

## 4. 截图和补丁

四张 1240×880 PNG 来自 Chrome 159.0.8154.108 无头 + mock IPC 回放。真实页面加载工作区渲染脚本，搜索快照回传调用方 requestId。历史截图从 25 条、4 条重复变为 22 条、相同内容仅 1 条。搜索截图从旧词 1 条变为新词 2 条，导出状态与结果同步。截图仅展示渲染结果，文件写入由 verifier 复读验证。

在两份独立初始副本上分别使用 `git apply` 和 `patch -p1`，再执行 `diff -ru --exclude=node_modules`，两次均无差异。

## 5. 定位和关键模块

完整根因与修复说明见 `03_reference_solution/FIX_NOTES.md`；三处根因摘要：

1. **缺陷 1**：内容指纹对原始信封（含 `source` 与未规范化文本）哈希；并发入库在异步缩略图步骤后回写
   最新索引且无串行化/二次查重；排序只看 `createdAt`；裁剪在 `unshift` 前且未清理淘汰缩略图。
2. **缺陷 2**：渲染控制器 `await api.search()` 返回后无条件覆盖状态，无请求序号/取消校验；
   `focus` 恢复 `blur` 时旧关键词；导出使用可能过期的 `exportState.query`。
3. **缺陷 3**：缩略图索引保存绝对路径；删除与淘汰只改索引不删文件；启动不做孤儿清理与悬空引用修复，
   删除缺少失败回滚。

关键文件 SHA-256（完整全量清单见 `MANIFEST.sha256.json`）：

| 文件 | SHA-256 |
| --- | --- |
| `02_workspace_starter/src/main/core.js` | `70f3ffb3be941a9f0bc9e4e6558ab4aa5071129e09718847368b219a3bb9a9fd` |
| `02_workspace_starter/src/main/thumbnail.js` | `8adcfebe5050e8806023b7e3582145165913339ddc7f1b8b159598481a0ea0fe` |
| `02_workspace_starter/src/main/order.js` | `e5447df752741052fde229c262903e39348fcbfb39cae17a8e07e8ee70c54155` |
| `02_workspace_starter/src/shared/normalize.js` | `355131073e8b36db2c1bacc55cc5433937fef957d9ca9c10a62060e40509523f` |
| `02_workspace_starter/src/renderer/controller.js` | `d9b28cea732b4491dd8efa8734089c53d1222d41934076a7c0edcef14edca68a` |
| `03_reference_solution/fix.patch` | `1f036f300c4e548767f556f2cc863ca17e9ebe455551ba5a5f8781a1be7db7dc` |
| `03_reference_solution/workspace/src/main/core.js` | `ca1e351b61704cda6a8067cef42d3ba220d7bc94550d45086199bc07c06ee206` |
| `03_reference_solution/workspace/src/renderer/controller.js` | `be83c9ab7563b77f4bf9e6bba056fecab592b29fd107af042eb9dfcaff552639` |
| `04_verifier/scripts/run-verification.js` | `56d3578be73a87c57c9374d902e13a0be659a1433ac21870b4a0620e95e7f79c` |

## 6. 合规、许可与交付自检

- **原创与零敏感信息**：所有业务代码、测试、夹具、PNG 缩略图、事件流与截图均为本题从零原创合成；
  不含真实生产数据、个人隐私、凭证、密钥或未授权第三方代码；文档/日志不含本机用户名绝对路径。
- **依赖许可**：工作区仅 devDependency `electron@45.7.0` 及其 12 个安装期传递依赖，全部为
  MIT / Apache-2.0 / ISC / BlueOak-1.0.0 宽松许可，逐项登记于 `SOURCES_AND_LICENSES.md`；
  verifier 零第三方依赖；核心模块仅用 Node 内置模块。
- **离线/无头可复现**：verifier 与核心逻辑无需 Electron、Chrome、网络或数据库；
  Electron smoke 在本机用隔离 `--user-data-dir` 验证通过；`node_modules/` 不随包分发，由锁文件 `npm ci` 还原。
- **交付自检**：`node 04_verifier/scripts/check-delivery.js` 校验必需文件完整、夹具 20 条（12 文本 + 8 图片）
  与 8 张有效 PNG、补丁可应用且结果与参考解一致、`MANIFEST.sha256.json` 全量哈希/文件集合匹配、
  无 `node_modules`/本地主目录路径/私钥模式、`TASK.md` 未泄露补丁内容；在最终清单生成后执行结果为 **PASS**。
- **交付边界**：未提交 ClawHunt 平台、未推送 GitHub、未发送飞书消息。
