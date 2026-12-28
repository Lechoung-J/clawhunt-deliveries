# CH-B5-19506｜本地片段剪贴板管理器（Electron 快捷键与持久化索引修复）

一道完整的 Electron 桌面端 B5 缺陷修复题：初始工作区是一个可离线运行、自带 20 条原创夹具与本地缩略图的
本地片段剪贴板管理器，默认稳定复现 3 个缺陷；参考解以最小补丁修复根因；独立 verifier 不依赖 Electron/Chrome，
可在 Linux 无头评测机与 macOS 本机直接运行。

## 目录职责

| 路径 | 内容 |
| --- | --- |
| `01_task/` | `TASK.md` 工单委托书与缺陷单、`MODULE_MAP_AND_REPRO.md` 模块分工/契约/复现步骤、`REQUIREMENTS_TRACE.md` 需求追踪表（不含修复方案或补丁） |
| `02_workspace_starter/` | 完整可运行的初始 Electron 工程：`package.json`、`package-lock.json`、主进程/预加载/渲染模块、20 条种子夹具 + 8 张原创 PNG 缩略图、模拟剪贴板事件流、查询延迟桩、复现脚本；默认复现缺陷 1/2/3，基础功能正常 |
| `03_reference_solution/` | `fix.patch`（相对初始工作区的最小必要 unified diff）、应用补丁后的完整 `workspace/`（含锁文件）、`FIX_NOTES.md` 根因与修复说明 |
| `04_verifier/` | 零第三方依赖的独立验收套件：24 条用例覆盖 3 个缺陷、边界反例、回归保护、IPC 契约、渲染 DOM 反作弊；另含无头截图脚本与交付自检脚本 |
| `evidence_screenshots/` | 初始工作区 vs 参考解的界面截图（连续复制去重、搜索竞态两个场景共 4 张） |
| `evidence_logs/` | 初始/参考解验证 JSON+日志、干净 `/tmp` 目录连续两次复跑日志、等价替代实现验证日志（路径已脱敏为 `<DELIVERABLE_ROOT>` / `<TMPDIR>`） |
| `VERIFICATION_REPORT.md` | 交叉验证、干净目录复跑、截图对照、问题定位与合规核查报告 |
| `SOURCES_AND_LICENSES.md` | 原创声明、授权范围、全部依赖版本/许可证/来源登记 |
| `MANIFEST.sha256.json` | 全量交付文件 SHA-256 与字节数清单（不含清单自身） |

## 快速开始

需要 Node.js >= 22.12.0 和 npm。以下各节从交付根目录开始，建议先复制到临时目录。安装依赖和首次获取 Electron 二进制文件需要网络或预热缓存。

Linux 无图形会话时用 `xvfb-run -a npm run smoke` 或 `xvfb-run -a npm start`。Linux root 下启动器自动加入 `--no-sandbox`，仅在可信隔离环境使用。`repro` 会清空指定目录下的 `bug1`、`bug2`、`bug3` 和 `bug3-moved`，请使用专用测试目录。

verifier 在 Node 中运行核心模块、模拟 IPC 和 DOM 元素，派发事件检查控制器监听器。Electron smoke 与 Chrome 截图单独运行。

### 1. 运行初始工作区（复现 3 个缺陷）

```bash
cd 02_workspace_starter
npm ci
npm run repro -- --user-data-dir=/tmp/snippet-repro-check
npm run smoke -- --user-data-dir=/tmp/snippet-smoke-check
npm start -- --user-data-dir=/tmp/snippet-app-check        # 桌面窗口（需要图形会话）
```

预期 `npm run repro` 输出 3 个 `[DEFECT]`，`reproducedCount: 3`、`allFixed: false`。
若 shell 导出了 `ELECTRON_RUN_AS_NODE=1`，请始终使用 `npm run smoke` / `npm start`（内部启动器会自动清除该变量）。

### 2. 应用参考解

```bash
cp -R 02_workspace_starter /tmp/snippet-fixed
cd /tmp/snippet-fixed
git apply --verbose /abs/path/to/03_reference_solution/fix.patch
npm ci
npm run repro -- --user-data-dir=/tmp/snippet-fixed-repro
```

预期输出 3 个 `[FIXED]`，`reproducedCount: 0`、`allFixed: true`。
也可以直接使用 `03_reference_solution/workspace/` 作为修复后工作区。

### 3. 运行独立 verifier

```bash
cd 04_verifier
npm ci
npm test -- --workspace ../02_workspace_starter \
  --json ../evidence_logs/verifier-starter.json \
  --log  ../evidence_logs/verifier-starter.log \
  --label starter

npm test -- --workspace ../03_reference_solution/workspace \
  --json ../evidence_logs/verifier-reference.json \
  --log  ../evidence_logs/verifier-reference.log \
  --label reference
```

预期结果：

- 初始工作区：`total=24 passed=9 failed=15 verdict=FAIL`
  - `bug1_dedup_pin_cap` 4/4 失败、`bug2_search_race` 3/3 失败、`bug3_thumbnail_lifecycle` 5/5 失败；
  - `regression` 4/4、`ipc_contract` 1/1、`renderer_dom` 3/3 全部通过；
  - `anticheat` 3 条去重、搜索导出与文件删除检查失败、1 条动态查询通过。
- 参考解：`total=24 passed=24 failed=0 verdict=PASS`。
- Linux 无头环境可直接运行，不需要 Electron、Chrome、Xvfb 或网络。

## 验证结论摘要

| 检查项 | 结果 |
| --- | --- |
| 缺陷用例（bug1/bug2/bug3） | 初始工作区 12/12 失败；参考解 12/12 通过 |
| 回归 / IPC / 渲染 DOM | 初始工作区 8/8 通过；参考解 8/8 通过（无退化） |
| 反作弊用例 | 初始工作区 1/4 通过（3 条落盘/真实文件类失败）；参考解 4/4 通过 |
| 等价替代实现（AbortController、反向落盘、按条目 ID 命名种子图） | 24/24 通过（见 `evidence_logs/alt_abort_controller_verifier.*`） |
| 干净 `/tmp` 目录 `npm ci` | 初始工作区/参考解/verifier 退出码均为 0 |
| Electron smoke（隔离 `--user-data-dir`） | 初始与参考解各连续 2 次退出码 0，输出字段一致 |
| 连续两次运行一致性 | smoke / repro / verifier 状态完全一致（`clean_validation_summary.json` 中 `allExpectationsMet=true`） |
| 补丁应用 | `fix.patch` 可干净应用到初始工作区，应用后与 `03_reference_solution/workspace/` 完全一致 |
| 交付自检 | `node 04_verifier/scripts/check-delivery.js` 全部通过 |

详细日志、截图对照与问题定位记录见 `VERIFICATION_REPORT.md`。

## 截图证据

4 张图均由 Chrome 无头 + mock IPC 回放渲染。脚本加载工作区页面、样式和渲染脚本，使用核心模块生成的快照并回传 `requestId`。截图未经过 Electron 窗口或 preload。

| 场景 | 初始工作区（缺陷复现） | 参考解（修复后） |
| --- | --- | --- |
| 连续快速/跨来源复制相同内容 | `evidence_screenshots/starter_01_history_dedup.png`（25 条结果，重复 4 条） | `evidence_screenshots/reference_01_history_dedup.png`（22 条结果，重复内容仅余 1 条，最新内容在首行） |
| 高延迟旧搜索词 vs 低延迟新搜索词 | `evidence_screenshots/starter_02_search_race.png`（输入 new-shot，列表/导出状态仍为 legacy-shot 1 条） | `evidence_screenshots/reference_02_search_race.png`（输入 new-shot，列表/导出状态为 new-shot 2 条） |

## 环境与合规

- 验证环境：macOS arm64、Node v26.12.1、npm 11.20.0、Electron 45.7.0（Node 24.23.0）、Google Chrome 159。
- 初始/参考解工作区唯一开发依赖为 `electron@45.7.0`（MIT）；核心模块与 verifier 运行时零第三方依赖。
- 所有源码、夹具、PNG 缩略图、模拟事件流、截图均为本题原创合成内容，不含真实生产数据、个人隐私、凭证或未授权第三方代码；许可证登记见 `SOURCES_AND_LICENSES.md`。
- `node_modules/` 不随交付包分发，按 `package-lock.json` 执行 `npm ci` 还原。
