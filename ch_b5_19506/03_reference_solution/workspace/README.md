# 本地片段剪贴板管理器 · 初始工作区

一个离线运行的 Electron 桌面端本地片段剪贴板管理器：
- 主进程维护 `userData/index.json` 历史索引与 `userData/thumbnails/` 本地缩略图；
- 预加载桥暴露固定 IPC 契约（`src/main/ipc.js`、`src/main/preload.js`）；
- 渲染端提供历史列表、关键词搜索、导出状态、详情预览与删除；
- 支持全局快捷键 `CommandOrControl+Shift+V`、剪贴板轮询与模拟事件流回放；
- 支持 `--user-data-dir=<dir>` 隔离用户数据目录。

## 环境

- Node.js >= 22.12.0（本机验证：Node v26.12.1 / npm 11.20.0）
- Electron 45.7.0（开发依赖，`npm ci` 安装）
- 无任何服务端依赖或外部数据库账号；核心模块只使用 Node 内置模块。

## 安装与运行

Linux 无图形会话时使用 `xvfb-run -a npm run smoke` 或 `xvfb-run -a npm start`。Linux root 启动时自动加 `--no-sandbox`，仅在可信的隔离环境使用。首次启动需要下载或预缓存 Electron 二进制文件。

`repro` 每轮都会清空指定目录中的 `bug1`、`bug2`、`bug3` 和 `bug3-moved`，请使用专用测试目录。

```bash
npm ci
npm run repro -- --user-data-dir=/tmp/snippet-repro-demo   # 命令行复现 3 个缺陷
npm run smoke -- --user-data-dir=/tmp/snippet-smoke-demo   # Electron 无窗口启动自检
npm start -- --user-data-dir=/tmp/snippet-app-demo        # 启动桌面窗口
```

若当前 shell 导出了 `ELECTRON_RUN_AS_NODE=1`，请使用 `npm run smoke` / `npm start`
（内部启动器会自动清理该变量后再拉起 Electron），不要直接执行 `./node_modules/.bin/electron`。

## 目录结构

```
src/
  main/
    main.js            Electron 主进程入口（窗口、托盘、快捷键、剪贴板轮询）
    preload.js         contextBridge 预加载脚本，暴露 window.snippetApi
    core.js            createAppCore：历史读取、入库、搜索、导出、删除
    store.js           index.json 原子读写与夹具初始化
    order.js           历史排序
    search.js          搜索与导出状态计算
    searchLatency.js   确定性异步查询延迟桩（可用 SNIPPET_SEARCH_DELAYS 覆盖）
    thumbnail.js       本地缩略图落盘、路径解析与 data URL
    png.js             纯 Node 占位 PNG 生成器
    ipc.js             registerIpcHandlers IPC 契约注册
    shortcuts.js       registerGlobalShortcuts 全局快捷键适配层
    clipboardStream.js 模拟剪贴板事件流加载与回放
  renderer/
    index.html         页面结构
    styles.css         样式
    controller.js      UMD 控制器（可在 Node 与浏览器中加载）
    renderer.js        DOM 绑定与 blur/focus 事件桥接
  shared/
    constants.js       常量与 IPC 通道名
    normalize.js       内容规范化与指纹
fixtures/
  seed-entries.json        原创 20 条历史夹具（12 条文本 + 8 条图片）
  seed-thumbnails/*.png    原创本地缩略图 PNG
  simulated-clipboard-stream.json  模拟剪贴板事件流
scripts/
  generate-fixtures.js  夹具生成脚本（纯 Node PNG 编码）
  repro-bugs.js         命令行缺陷复现诊断
  launch-electron.js    清理 ELECTRON_RUN_AS_NODE 后启动 Electron
```

## 公开契约（修复时请保持）

- `src/main/core.js`：`createAppCore({ userDataDir, fixtureDir? })` 返回对象需保留
  `init / ingestClipboard / listEntries / getEntry / search / deleteEntry / exportHistory / getState`。
- `src/main/ipc.js`：`registerIpcHandlers(ipcMain, core)` 注册 `history:list`、`history:get`、
  `history:search`、`history:delete`、`history:export`、`clipboard:ingest`、`app:state`。
- `src/renderer/controller.js`：UMD 导出 `createRendererController({ api, elements, debounceMs? })`，
  渲染 `#history-list`、`#export-status`、`#result-count`、`#detail-panel` 与 `#search-input`。
- 数据文件：`userData/index.json`、`userData/thumbnails/*.png`、`userData/exports/*.json`。
- 查询延迟桩：默认含 `legacy`/`slow` 为 400ms、`new`/`fast` 为 25ms、其余 40ms；
  可用环境变量 `SNIPPET_SEARCH_DELAYS`（JSON 对象）覆盖。
