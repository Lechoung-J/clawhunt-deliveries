# 模块分工与复现步骤

## 1. 模块分工

| 模块 | 路径 | 职责 |
| --- | --- | --- |
| 主进程入口 | `src/main/main.js` | Electron 窗口、托盘、全局快捷键、剪贴板轮询、生命周期 |
| 预加载桥 | `src/main/preload.js` | `contextBridge` 暴露 `window.snippetApi` |
| 应用核心 | `src/main/core.js` | `init / ingestClipboard / listEntries / getEntry / search / deleteEntry / exportHistory / getState` |
| 持久化存储 | `src/main/store.js` | `index.json` 原子读写、夹具初始化、目录管理 |
| 排序 | `src/main/order.js` | 历史顺序计算 |
| 搜索服务 | `src/main/search.js` | 关键词过滤、导出状态、延迟桩调用 |
| 延迟桩 | `src/main/searchLatency.js` | 按关键词映射确定性延迟，支持 `SNIPPET_SEARCH_DELAYS` |
| 缩略图 | `src/main/thumbnail.js` | 缩略图落盘、路径归一化/解析、data URL、删除 |
| 占位图 | `src/main/png.js` | 纯 Node 生成原创占位 PNG |
| 规范化 | `src/shared/normalize.js` | 文本规范化、内容指纹、导出文件名 slug |
| IPC 契约 | `src/main/ipc.js` | `registerIpcHandlers(ipcMain, core)` |
| 快捷键适配 | `src/main/shortcuts.js` | `registerGlobalShortcuts` 注册/释放 |
| 事件流 | `src/main/clipboardStream.js` | 加载/回放模拟剪贴板事件流 |
| 渲染控制器 | `src/renderer/controller.js` | 列表/详情/导出状态渲染、防抖搜索、blur/focus、删除、导出 |
| 渲染绑定 | `src/renderer/renderer.js` | DOM 绑定、窗口 focus/blur 事件接线 |
| 页面与样式 | `src/renderer/index.html`, `styles.css` | 界面结构（`#search-input`、`#history-list`、`#export-status`、`#result-count`、`#detail-panel`） |
| 夹具 | `fixtures/` | 20 条种子条目（12 文本 + 8 图片）、8 张原创 PNG、模拟事件流 |
| 脚本 | `scripts/` | 夹具生成、缺陷复现诊断、Electron 启动器 |

## 2. 数据与接口契约

### 2.1 `userData/index.json`

```json
{
  "schemaVersion": 1,
  "entries": [
    {
      "id": "seed-01 或 clip-...",
      "kind": "text | rich | image",
      "title": "片段标题",
      "content": "规范化文本内容",
      "contentHash": "sha256 十六进制",
      "thumbnail": "thumbnails/xxx.png 或 null",
      "createdAt": 1767600000000,
      "updatedAt": 1767600000000,
      "source": "seed | poll | shortcut | clipboard"
    }
  ]
}
```

- 索引写入必须保持原子性（同目录临时文件 fsync 后 rename），不得残留 `.tmp` 文件。
- 修复后 `thumbnail` 必须是相对 `userData` 的 POSIX 路径（`thumbnails/` 前缀），不得出现绝对路径。

### 2.2 主进程公开 API（`createAppCore`）

| 方法 | 入参 | 返回 / 行为 |
| --- | --- | --- |
| `init()` | — | 初始化目录、首次运行写入种子夹具、启动一致性整理；返回 `{ entryCount, ... }` |
| `ingestClipboard(clip)` | `{ type?, kind?, text?, html?, imageBase64?, source? }` | 返回 `{ entry, deduped, total }`；空内容 reject `EMPTY_CLIP` |
| `listEntries()` | — | 按最新更新倒序返回条目数组，每条附带可读时的 `thumbnailDataUrl` |
| `getEntry(id)` | `id` | 返回条目；不存在 reject `ENTRY_NOT_FOUND:<id>` |
| `search(query, options?)` | `query`, `{ requestId? }` | 经延迟桩后返回 `{ requestId, query, results, exportState, ... }`；`exportState` 含 `query/count/entryIds/ready/file` |
| `deleteEntry(id)` | `id` | 返回 `{ ok, id, removedThumbnail, total }`；不存在 reject `ENTRY_NOT_FOUND:<id>`；失败时保持事务一致 |
| `exportHistory(query?)` | `query` | 写出 `exports/snippets-<slug>.json`，返回 `{ ok, query, count, file }`，`file` 为相对 `userData` 路径 |
| `getState()` | — | 返回 `{ entryCount, maxHistory, schemaVersion }` |

### 2.3 IPC 通道（`registerIpcHandlers`）

| 通道 | 请求 payload | 响应 |
| --- | --- | --- |
| `history:list` | — | 条目数组 |
| `history:get` | `{ id }` | 条目 |
| `history:search` | `{ query, requestId? }` | 搜索响应（回显 `requestId`） |
| `history:delete` | `{ id }` | `deleteEntry` 结果 |
| `history:export` | `{ query }` | `exportHistory` 结果 |
| `clipboard:ingest` | `clip` | `ingestClipboard` 结果 |
| `app:state` | — | `getState` 结果 |

预加载桥 `window.snippetApi` 暴露：`list()`、`get(id)`、`search(query, options?)`、
`remove(id)`、`exportHistory(query)`、`ingest(clip)`、`getState()`、`onHistoryChanged(cb)`。

### 2.4 渲染控制器（`createRendererController`）

- `createRendererController({ api, elements, debounceMs? })`，其中 `elements` 包含
  `searchInput`、`list`、`exportStatus`、`resultCount`、`detail`。
- 方法：`init()`、`refresh()`、`handleSearchInput(value)`、`handleBlur()`、`handleFocus()`、
  `performSearch(query)`、`selectEntry(id)`、`deleteEntry(id)`、`exportCurrent()`、`getState()`、`dispose()`。
- 列表行结构：`<article class="snippet-row" data-id="...">...`，选中行带 `is-selected`；
  导出状态文本形如 `导出状态：<query> · <count> 条 · exports/snippets-<slug>.json`。
- `api.search(query, options?)` 接收可选 `{ requestId }`。

### 2.5 延迟桩

- 默认：包含 `legacy`/`slow`/`旧` 的查询延迟 400ms；包含 `new`/`fast`/`新` 的查询延迟 25ms；其余 40ms。
- 可用 `SNIPPET_SEARCH_DELAYS='{"default":0,"legacy":450,"new":25}'` 覆盖；
  键按查询子串匹配（最长键优先），未匹配时使用 `default`。

## 3. 复现步骤

### 3.1 安装与基础自检

```bash
cd 02_workspace_starter
npm ci
node -v && npm -v
npm run smoke -- --user-data-dir=/tmp/snippet-smoke-demo
```

预期：`npm ci` 退出码 0；smoke 输出 JSON 包含 `"ok":true`、`"entryCount":20`、
7 个 IPC 通道与 `"accelerator":"CommandOrControl+Shift+V"`。

### 3.2 命令行复现 3 个缺陷

```bash
npm run repro -- --user-data-dir=/tmp/snippet-repro-demo
```

初始工作区预期输出（节选）：

```text
[DEFECT] bug1_dedup_pin_cap
  {"duplicateCountForA":4,"topEntryIsA":false,"totalAfterCap":51,"maxHistory":50,"capRespected":false}
[DEFECT] bug2_search_race
  {"finalExportStateQuery":"legacy-repro","listShowsNew":false,"listShowsOld":true,"exportedFileQuery":"legacy-repro",...}
[DEFECT] bug3_thumbnail_lifecycle
  {"storedIsAbsolute":true,"fileExistsAfterDelete":true,"movedDirectoryThumbnailReadable":false,"orphanFilesAfterRestart":[...]}
```

复现脚本分别构造：并发/跨来源/规范化变体复制与 35 条上限压力；高延迟旧词与低延迟新词
先后输入并导出；图片入库、删除与整目录移动后重启。修复完成后同一脚本应输出
`reproducedCount: 0` 与 `allFixed: true`。

### 3.3 模拟事件流与桌面启动

```bash
node -e "const s=require('./fixtures/simulated-clipboard-stream.json'); console.log(s.events.length)"
npm run smoke -- --user-data-dir=/tmp/snippet-smoke-demo-2
npm start -- --user-data-dir=/tmp/snippet-app-demo
```

- 事件流含 6 条事件（跨来源重复、空白变体重复、富文本、图片）。
- `npm start` 启动真实桌面窗口；可用搜索框输入关键词，观察列表与导出状态联动。
- 所有运行均通过 `--user-data-dir` 隔离，不同目录之间互不影响。
