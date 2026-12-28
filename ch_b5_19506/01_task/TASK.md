# 任务委托书：本地片段剪贴板管理器（Electron 快捷键与持久化索引修复）

- **工单编号**：CH-B5-19506
- **任务类型**：缺陷修复（B5 · Electron 桌面端 · 困难）
- **初始工作区**：`02_workspace_starter/`
- **参考解**：`03_reference_solution/`（只读对照，不得直接改写工作区外文件）
- **独立验收套件**：`04_verifier/`

## 1. 业务背景

本地片段剪贴板管理器是一个完全离线运行的 Electron 桌面工具：主进程负责维护本地历史索引
（`userData/index.json`）与本地缩略图（`userData/thumbnails/`），通过预加载桥向渲染层提供
IPC 接口；渲染层展示历史列表、关键词搜索结果、导出状态与片段详情，并支持删除条目。

当前版本基于 Node 内置模块完成持久化（无原生 C++ 依赖、无外部服务与账号），支持：

- 预置 20 条原创历史夹具（12 条文本片段 + 8 条带本地 PNG 缩略图的图片片段）；
- 模拟剪贴板事件流（`fixtures/simulated-clipboard-stream.json`）与轮询/全局快捷键捕获路径；
- 确定性异步查询延迟桩（`src/main/searchLatency.js`，可用环境变量 `SNIPPET_SEARCH_DELAYS` 覆盖）；
- Electron `--user-data-dir=<dir>` 隔离用户数据目录；
- 命令行入口 `scripts/repro-bugs.js`（复现诊断）与 `scripts/launch-electron.js`（桌面启动）。

近期质量回归集中反馈了 3 个缺陷，需要在不破坏既有功能的前提下定位根因并修复。

## 2. 运行与复现

要求环境：Node.js >= 22.12.0、npm、Electron 45.7.0（开发依赖）。核心逻辑测试无需启动 Electron。

Linux 无图形会话时使用 `xvfb-run -a npm run smoke` 或 `xvfb-run -a npm start`。Linux root 启动时自动加 `--no-sandbox`，仅在可信的隔离环境使用。首次启动需要下载或预缓存 Electron 二进制文件。

`repro` 每轮都会清空指定目录中的 `bug1`、`bug2`、`bug3` 和 `bug3-moved`，请使用专用测试目录。

```bash
cd 02_workspace_starter
npm ci
npm run repro -- --user-data-dir=/tmp/snippet-repro-check   # 命令行复现 3 个缺陷
npm run smoke -- --user-data-dir=/tmp/snippet-smoke-check   # Electron 无窗口启动自检
npm start -- --user-data-dir=/tmp/snippet-app-check         # 启动桌面窗口（需要图形会话）
```

提示：若 shell 中导出了 `ELECTRON_RUN_AS_NODE=1`，请使用 `npm run smoke` / `npm start`
（内部启动器会清理该环境变量后再拉起 Electron）。

初始工作区执行 `npm run repro` 时应稳定观察到：

- 缺陷 1：连续快速复制同一内容 / 跨来源复制 / 空白与全角变体复制会产生重复条目，重复复制旧条目后不会置顶，历史超过上限后达到 51 条；
- 缺陷 2：先后输入高延迟旧关键词与低延迟新关键词后，列表、导出状态与导出文件停留在旧关键词结果；窗口失焦再唤起也会恢复旧关键词；
- 缺陷 3：索引 `thumbnail` 字段保存的是绝对路径；删除含图片条目后缩略图文件仍留在磁盘，整体移动 `userData` 后缩略图不可读，重启后仍有孤儿文件。

复现步骤、模块分工与公开契约细节见 `01_task/MODULE_MAP_AND_REPRO.md`。

## 3. 缺陷单

### BUG-10493-01｜复制去重失效与置顶顺序错乱

**现象**

- 剪贴板轮询与全局快捷键快速触发时，相同内容会插入多条历史记录；
- 同一文本经不同捕获来源（`poll` / `shortcut`）或带首尾空白、CRLF、全角兼容字符时被当成不同内容；
- 重复复制已有片段时虽然有时能命中旧记录，但该记录不会回到列表顶部；
- 历史条数达到上限后继续入库，持久化索引达到 51 条（上限为 `MAX_HISTORY = 50`）；
- 被上限淘汰的含附件条目，其缩略图文件仍残留在磁盘。

**期望行为**

1. 文本/富文本按“规范化可见内容”去重：NFKC 归一化、CRLF/CR 统一为 LF、去除首尾空白；
   去重与捕获来源无关。仅图片片段按图片字节的 SHA-256 去重。
2. 命中已有内容时不得新增条目或新缩略图：保留原 `id` / `createdAt` / 缩略图，刷新
   `updatedAt` 并正确置顶（可记录最后一次捕获来源）；响应中 `deduped` 为 `true`。
3. 连续并发入库必须按调用顺序串行生效，不得出现丢更新、重复条目或顺序错乱；
   同一毫秒内的连续事件也要有确定的先后顺序（最后处理的事件置顶）。
4. 历史列表、搜索结果与导出条目按 `updatedAt` 倒序排列（同时间按 `createdAt` 倒序、再按 `id` 兜底）。
5. 每次变更（含去重与启动加载）后，内存与落盘索引条目数都必须严格 `<= MAX_HISTORY (50)`；
   被淘汰条目的缩略图在不再被其他条目引用时应从磁盘删除，且不留下孤儿文件。
6. 空白内容（含 `\r\n`、全角空格）必须以 `EMPTY_CLIP` 拒绝，且不得改动索引。

### BUG-10493-02｜历史搜索防抖竞态与失焦唤起覆盖

**现象**

- 先输入高延迟旧关键词、再输入低延迟新关键词，新结果先渲染，随后旧请求返回并覆盖列表与导出状态；
- 窗口失焦期间关键词已变化，重新聚焦后界面被旧关键词结果覆盖，输入框也被重置；
- 竞态后执行导出，导出文件仍按旧关键词内容生成。

**期望行为**

1. 搜索输入保持防抖；任意时刻只有“最新关键词”对应的响应可以更新界面列表、结果计数、
   导出状态与 `exportState`；过期响应（包括过期错误）必须被丢弃，不得回写。
2. 搜索响应必须自洽：`query`、`results`、`exportState.query`、`exportState.count`、
   `exportState.entryIds` 与导出文件名一致。
3. 窗口失焦再唤起时，必须按当前输入框中的最新关键词重新查询，不得恢复失焦时捕获的旧关键词；
   旧的在途请求不得覆盖新结果。
4. 导出操作必须使用最新关键词；导出后即使更早的慢请求才返回，界面、导出状态与已写出的导出文件都不得被旧结果改写。
5. 搜索中删除当前选中项后，清空选中状态与详情。防抖等待期间删除后，查询结束时 `loading` 必须恢复为 `false`。
6. 搜索延迟桩行为与 `SNIPPET_SEARCH_DELAYS` 覆盖能力保持可用。

### BUG-10493-03｜附件图片路径漂移与删除条目缩略图残留

**现象**

- 种子条目与新建的富文本/图片条目在 `index.json` 中保存绝对路径（含本机 `userData` 前缀）；
- 将整个 `userData` 目录移动/复制到其他位置后，缩略图无法解析，`thumbnailDataUrl` 为空；
- 删除含附件图片的历史条目后，仅索引记录被移除，磁盘缩略图文件残留；
- 启动时不会清理未引用的孤儿缩略图，也不会修复索引中指向缺失文件的悬空引用。

**期望行为**

1. 索引中的 `thumbnail` 字段必须统一为相对于 `userData` 的 POSIX 路径（以 `thumbnails/` 开头，
   使用 `/` 分隔，不含绝对路径前缀或反斜杠）；运行时始终相对当前 `userData` 解析。
2. 种子初始化、图片/富文本入库、以及加载旧索引时的路径迁移都遵循上述格式：
   位于 `userData` 内的旧绝对路径应迁移为相对路径；若旧路径已失效但 `thumbnails/` 下存在同名文件，应修复为相对引用。
3. 图片片段落盘时保留原始 PNG 字节；富文本/图片片段无图片字节时生成占位 PNG；
   `getEntry`、`listEntries`、`search` 返回的条目在缩略图可读时提供 `thumbnailDataUrl`。
4. 删除含附件条目必须同步清除索引记录与磁盘缩略图文件：成功返回后条目不可再读取、文件不存在；
   若缩略图无法移除，删除操作必须失败并保持索引记录与文件同时完整（不得出现只删索引或只删文件的中间状态）。
5. 删除后重启应用：不得出现已删除条目复活、悬空引用或孤儿文件。
6. 启动（`init`）时执行一致性整理：删除 `thumbnails/` 下未被任何条目引用的文件；
   若某条目引用的缩略图文件缺失，则清除该条目的缩略图引用（保留条目文本）并持久化。
7. 整体移动/重命名 `userData` 目录后，重启应用所有缩略图引用仍可正常解析。

## 4. 模块分工与公开契约（摘要）

完整清单见 `01_task/MODULE_MAP_AND_REPRO.md`，修复时必须保持以下公开契约稳定：

- `src/main/core.js` 导出 `createAppCore({ userDataDir, fixtureDir? })`，返回对象保留
  `init / ingestClipboard / listEntries / getEntry / search / deleteEntry / exportHistory / getState`；
- `src/main/ipc.js` 导出 `registerIpcHandlers(ipcMain, core)`，注册 `history:list`、`history:get`、
  `history:search`、`history:delete`、`history:export`、`clipboard:ingest`、`app:state`；
- `src/renderer/controller.js` 保持 UMD 导出 `createRendererController({ api, elements, debounceMs? })`，
  通过 `elements` 中的 `searchInput` / `list` / `exportStatus` / `resultCount` / `detail` 渲染 DOM；
- `src/main/shortcuts.js` 保持 `registerGlobalShortcuts` 适配器契约；
- `src/main/clipboardStream.js` 保持 `loadClipboardStream` / `replayClipboardStream`；
- 数据文件位于 `userData/index.json`、`userData/thumbnails/*.png`、`userData/exports/*.json`；
- 20 条种子夹具与 8 张本地缩略图、模拟剪贴板事件流、IPC 通道名、`MAX_HISTORY = 50` 均不得改动。

## 5. 修改边界与禁止事项

- 只允许修改 `02_workspace_starter/` 内的实现代码；不得改动 `fixtures/` 夹具内容、预置缩略图与种子条目数量。
- 不得删除或重命名公开导出、IPC 通道、DOM 元素 ID；不得改变 `package.json` 中的运行方式与离线可运行性。
- 不引入需要联网的服务端、外部数据库账号或原生 C++ 编译依赖；如确需新增依赖，必须为 MIT/Apache-2.0 等宽松许可并同步更新 `package-lock.json`。
- 禁止通过硬编码搜索结果/条目 ID、伪造 DOM 文案、吞掉异常或仅改返回值的方式绕过缺陷；
  所有修复必须真实落盘，并在重新打开工作区/重启进程后保持正确。
- 核心模块必须继续支持纯 Node（无 Electron）环境加载，以适配 Linux 无头评测机；
  Electron GUI 启动仅作为桌面端集成检查。

## 6. 验收方式与回归保护

验收由独立自动化套件（`04_verifier/`）完成，全部通过公开入口、IPC 契约、落盘文件与渲染 DOM 驱动，
不读取实现内部私有变量。验收覆盖：

1. **缺陷用例**：BUG-10493-01/02/03 对应的正例、并发/边界反例与持久化复读；
2. **基础回归保护**：
   - 20 条种子条目与 8 张本地缩略图正常加载，索引原子写入无 `.tmp` 残留；
   - IPC 列表/读取/搜索/导出/删除基础功能与通道契约；空内容与不存在条目的错误语义；
   - 全局快捷键适配器注册/触发/释放；模拟剪贴板事件流加载与回放；
   - 渲染端初始化列表、详情缩略图、顺序搜索、清空筛选、导出状态联动、删除文本条目后刷新；
3. **反作弊检查**：动态随机关键词检索；修复结果必须重启后仍成立；删除必须真实移除磁盘文件；
   界面列表、导出状态与导出文件必须与真实搜索结果严格一致。

初始工作区应在三个缺陷类别上稳定失败、在基础回归/接口契约/渲染 DOM 用例上通过；
修复完成后全部用例通过，且连续两次运行结果一致。

## 7. 环境信息（交付验证记录）

- macOS arm64（本机交付验证环境），Node v26.12.1，npm 11.20.0，Electron 45.7.0（内置 Node 24.23.0），Google Chrome 159（无头截图）。
- 评测机若为 Linux 无头环境，`04_verifier` 的 `npm test` / Node 脚本完全不依赖 Electron 或图形会话；
  启动 Electron 时使用 `xvfb-run -a npm start` 或 `xvfb-run -a npm run smoke`。
