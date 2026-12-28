# 本地离线工单归档台（Electron 多窗体状态竞态修复）· B5 专家级缺陷修复题

- 交付编号：ClawHunt Studio / 任务 19510 / `ch_b5_19510`
- 技术栈：Electron 41 桌面端 · Node.js 内置 `node:sqlite` · 双渲染窗口（列表窗 + 详情编辑窗）· 完全离线、无外部服务与账号
- 题目类型：专家级缺陷修复（多窗口 IPC、SQLite 事务并发、草稿锁生命周期、批量导出取消与状态同步）
- 原创声明：全部业务代码、种子数据、500 条压测夹具、任务文档与验证器均为本项目从零原创编写；数据为虚构合成样例，不含真实生产数据、个人隐私或有效凭证。详见 `SOURCES_AND_LICENSES.md`。

## 1. 目录职责

```
ch_b5_19510/
├── README.md                       本文件：入口、环境、命令、交叉验证结果
├── SOURCES_AND_LICENSES.md         原创声明 + package-lock 逐项依赖来源与许可
├── MANIFEST.sha256.json            交付物全部文件 SHA-256 清单
├── 01_task/                        【题面】任务委托书、缺陷复现、需求追踪、验收标准（不泄露参考补丁）
│   ├── TASK.md
│   ├── BUG_REPORT.md
│   ├── REQUIREMENTS_TRACEABILITY.md
│   └── ACCEPTANCE.md
├── 02_workspace_starter/           【初始 workspace】带 4 个缺陷的可运行 Electron 工程
│   ├── package.json / package-lock.json
│   ├── src/main/                   主进程：main、preload、db、store、exporter、archive-scheduler、window-manager、ipc
│   ├── src/renderer/               列表窗与详情窗 HTML/CSS/JS
│   ├── data/                       schema.sql、seed-tickets.json、seed/tickets.seed.db（3 条关联历史工单 + 5 条附件索引）
│   ├── fixtures/tickets-500.json   500 条导出压测夹具
│   ├── scripts/                    种子/夹具构建、load-pressure-fixture、stress-concurrent-ipc、ensure-electron-binary
│   ├── docs/                       DATA_MODEL.md、IPC_CONTRACT.md（对外契约）
│   ├── tickets/                    4 个待修缺陷子工单描述（工单口吻）
│   └── README.md
├── 03_reference_solution/          【参考解】完整修复源码 + 修复补丁 fix.patch
│   ├── fix.patch                   聚焦 8 个应用源码文件的修复补丁
│   ├── workspace/                  完整可运行参考解工程（无 node_modules）
│   └── README.md
├── 04_verifier/                    【独立 verifier】真实 Electron 进程 + CDP 端到端 + SQLite/文件系统断言
│   ├── verify.js                   主验证器（--expect starter | all-pass）
│   ├── capture_evidence.js         生成复现 vs 修复对比截图
│   ├── cases/                      2 个基础回归用例 + 5 个缺陷/边界用例
│   ├── lib/                        CDP 客户端、Electron 启动、独立 DB 夹具、DOM 辅助
│   ├── anticheat/run_anticheat.js  反作弊变体拦截验证
│   └── logs/                       交叉验证日志（npm ci、verify、stress、anticheat）
└── evidence_screenshots/           4 组复现 vs 修复对比截图（defect1~4_compare.png）+ raw/ 原始窗口截图
```

## 2. 环境要求

- Node.js >= 22.13.0（使用内置 `node:sqlite`；本机实测 Node v26.12.1）
- npm（本机实测 11.20.0）
- Linux 验证器移除 `ELECTRON_RUN_AS_NODE`，并为 Electron 添加 `--no-sandbox` 和 `--disable-dev-shm-usage`。无 `DISPLAY` 时需安装 `xvfb-run`，验证器会使用 `xvfb-run -a`。本次实测平台为 macOS arm64，Linux 无头路径未经实机验证。
- 首次 `npm ci` 需联网下载 Electron 41 二进制；`postinstall` 中的 `scripts/ensure-electron-binary.js` 会对 Electron 二进制做二次校验与解压兜底（解决部分 Node 版本下 electron 自带 extract-zip 解压不完整问题，优先使用系统 `unzip`，并内置纯 Node ZIP 解压兜底）。

## 3. 快速开始

以下两段命令分别从交付根目录运行。每段都在 `/tmp` 新建独立副本。首次安装需要获取依赖，手动启动应用需要图形显示环境。

### 3.1 体验初始缺陷版本

```bash
work=$(mktemp -d /tmp/td-demo.XXXXXX)
cp -R 02_workspace_starter "$work/app"
cd "$work/app" || exit 1
unset ELECTRON_RUN_AS_NODE
npm ci
npm start -- --user-data-dir="$work/user"

# 退出应用后复现并发冲突，初始版本预期返回 1
npm run stress:ipc

# 加载 500 条工单，导出中途点击取消
node scripts/load-pressure-fixture.js --out "$work/pressure/tickets.db"
./node_modules/.bin/electron . --user-data-dir="$work/pressure"
```

### 3.2 独立验证与截图

```bash
work=$(mktemp -d /tmp/td-check.XXXXXX)
cp -R 02_workspace_starter 03_reference_solution 04_verifier "$work/"
cd "$work" || exit 1
unset ELECTRON_RUN_AS_NODE
starter="$work/02_workspace_starter"
ref="$work/03_reference_solution/workspace"
check="$work/04_verifier"
(cd "$starter" && npm ci)
bin=$(cd "$starter" && node -p "require('electron')")
node "$check/verify.js" --workspace "$starter" --electron-bin "$bin" --expect starter --json-out "$work/starter.json"
node "$check/verify.js" --workspace "$ref" --electron-bin "$bin" --expect all-pass --json-out "$work/reference.json"
node "$check/anticheat/run_anticheat.js" --base "$ref" --electron-bin "$bin" --out-dir "$work/anticheat"
node "$check/capture_evidence.js" --electron-bin "$bin" --out "$work/screenshots"
printf '结果目录 %s\n' "$work"
```

补丁应用和逐文件比对步骤见 `01_task/ACCEPTANCE.md`。所有验证共用临时副本中的 Electron。

## 4. 四个缺陷与对应验收

| 缺陷 | 复现入口 | 修复要点 | 对应用例 |
| --- | --- | --- | --- |
| 1. 并发保存与定时归档写竞态 / `SQLITE_BUSY` / 旧快照覆盖 | 保存后 25ms 触发归档；`npm run stress:ipc` | 保存、改状态和归档按序提交 + 单一连接 `BEGIN IMMEDIATE` 事务 + 事务内乐观版本校验，冲突返回 `VERSION_CONFLICT` | `defect1_concurrent_save_archive`、`defect1b_stale_save_conflict` |
| 2. 强关/崩溃详情窗草稿锁残留、脏草稿、快照恢复失效 | 输入未保存草稿后 `Page.crash` / 直接 `window.close()`，立即重开 | 监听窗口 `closed` / `render-process-gone` / `destroyed` 释放锁并清理 `draft_buffers`；启动与获取锁时清理陈旧状态 | `defect2_force_close_draft_lock` |
| 3. 500 条 CSV 导出中途取消卡死、`exporting` 未复位、`.tmp` 残留、双窗不同步 | 500 条压测库导出中途点“取消导出” | `finally` 清理全部 `*.tmp`；状态复位 `idle/cancelled/0/0`；全窗口广播；再次导出完整 500 行 | `defect3_export_cancel_500` |
| 4. 列表-详情广播不同步、重开详情窗重复注册 IPC 监听操作两次、附件摘要不一致 | 详情改状态看列表；关闭重开后再改状态/核验附件 | IPC 监听只注册一次；提交后 `broadcastToAll` 单源广播一次并去重 | `defect4_broadcast_dedup_attachment` |

## 5. 交付前交叉验证结果（本机实测）

环境：macOS arm64（Darwin 27.0.0）· Node v26.12.1 · npm 11.20.0 · Electron 41.0.0（内置 Node 24.14.0 / SQLite 3.51.2）

- **干净目录 `npm ci` 连续两次成功**：`04_verifier/logs/npm-ci-starter-run1.log`、`04_verifier/logs/npm-ci-starter-run2.log`（均退出码 0，`electron --version` 输出 v41.0.0）；参考解干净目录 `npm ci` 成功：`npm-ci-reference.log`。
- **初始 workspace 交叉验证**：基础 2/2 PASS，缺陷 5/5 FAIL，`--expect starter` 满足（`04_verifier/logs/verify-starter.log`、`.json`）。
- **参考解交叉验证**：7/7 PASS，`--expect all-pass` 满足（`verify-reference.log`、`.json`）。
- **补丁一致性**：在干净 starter 副本 `git apply 03_reference_solution/fix.patch` 后与参考解源码逐文件 `diff` 一致，verifier 7/7 PASS（`verify-patched.log`）。
- **并发压测夹具**：starter 退出码 1（2 条均 `saveCode=SQLITE_BUSY`、标题未保留）；参考解退出码 0（全部成功，finalVersion=3，标题保留）（`stress-starter.log`、`stress-reference.log`）。
- **反作弊**：验证器检查三个变体，分别为取消后残留 `.tmp`、伪造状态变更但不写库、启动时未清理旧锁与草稿。拦截结果见 `04_verifier/logs/anticheat/summary.json`。
- **证据截图**：`evidence_screenshots/defect1_compare.png` ~ `defect4_compare.png`，每组左侧为初始缺陷复现、右侧为参考解修复后真实窗口截图。

日志中的路径以隔离副本根目录为基准。`starter`、`starter2`、`reference` 和 `patched` 分别代表两份初始工程、参考解和补丁版。`runtime/` 表示临时用户数据或反作弊副本，已移除随机目录后缀。

## 6. 合规声明

- 无平台上传、无 GitHub 推送、无飞书外发（仅本地交付目录与本机报告）。
- 业务代码、测试、种子数据、截图与文档均为本项目原创；未使用真实生产数据、个人隐私、有效凭证或未授权第三方代码。
- npm 锁文件共记录 70 个依赖包，包括唯一直接依赖 `electron@41.0.0`（MIT）及其 69 个传递依赖，逐项登记见 `SOURCES_AND_LICENSES.md`；验证器与工具脚本仅使用 Node.js 内置模块，无额外依赖。
