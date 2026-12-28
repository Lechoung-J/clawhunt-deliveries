# 本地离线工单归档台

Electron 41 + Node.js 内置 `node:sqlite` 的本地离线工单归档桌面端。主进程维护 SQLite 与写操作，渲染端包含两个窗口：列表窗（`list.html`）与详情编辑窗（`detail.html`）。本目录为完整可运行工程；初始缺陷复现步骤与验收契约见 `tickets/`、`docs/IPC_CONTRACT.md` 与题目根目录 `01_task/`。

## 环境要求

- Node.js >= 22.13.0（使用内置 `node:sqlite`；本机验证版本 Node v26.12.1）
- npm（本机验证版本 11.20.0）
- Linux 无头环境需安装 `xvfb-run`（或提供 Xvfb DISPLAY），首次 `npm ci` 需能获取 Electron 41 二进制；`postinstall` 会再次校验并补齐解压结果。

## 安装与启动

在本 README 所在的工程根目录运行。后续命令也在这个临时副本中执行。手动启动 Electron 需要图形显示环境。

```bash
work=$(mktemp -d /tmp/ticketdesk.XXXXXX)
cp -R . "$work/app"
cd "$work/app" || exit 1
unset ELECTRON_RUN_AS_NODE
npm ci
npm start -- --user-data-dir="$work/user"
```

首次启动会把 `data/seed/tickets.seed.db` 复制为 `<userData>/tickets.db`，其中包含 3 条互相关联的虚构历史工单与 5 条附件索引。

## 目录职责

```
src/main/       主进程：main.js、preload.js、db.js、store.js、exporter.js、archive-scheduler.js、window-manager.js、ipc.js
src/renderer/   渲染端：list.html/css/js、detail.html/css/js
data/           schema.sql、seed-tickets.json、seed/tickets.seed.db（预置 SQLite 种子库）
fixtures/       tickets-500.json（500 条导出压测夹具）
scripts/        种子与夹具构建、并发 IPC 压测夹具、Electron 解压保障
docs/           DATA_MODEL.md、IPC_CONTRACT.md
tickets/        4 个待修缺陷子工单描述
```

## 常用命令

```bash
# 重新生成种子库（3 条关联工单 + 附件索引）
npm run build:seed

# 重新生成 500 条压测夹具
npm run generate:fixtures

# 构造 500 条压测数据库并独立启动
pressure=$(mktemp -d /tmp/td-pressure.XXXXXX)
node scripts/load-pressure-fixture.js --out "$pressure/tickets.db"
./node_modules/.bin/electron . --user-data-dir="$pressure"

# 并发 IPC 压测夹具（保存与定时归档并发；缺陷版本退出码 1）
npm run stress:ipc

# 模拟周期定时归档（默认关闭；设置毫秒间隔开启）
TICKET_DESK_ARCHIVE_TICK_MS=5000 npm start -- --user-data-dir="$work/timer"
```

## 可调环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `TICKET_DESK_ARCHIVE_TICK_MS` | `0` | >0 时按间隔自动执行定时归档扫描 |
| `TICKET_DESK_EXPORT_BATCH_SIZE` | `20` | 每批写入 CSV 的工单条数 |
| `TICKET_DESK_EXPORT_BATCH_DELAY_MS` | `40` | 每批之间的异步等待（毫秒），便于中途取消 |
| `TICKET_DESK_SQLITE_TIMEOUT_MS` | `0` | 初始缺陷版本的 SQLite busy timeout |

## 数据与契约

- 数据模型、CSV 格式、审计动作名见 `docs/DATA_MODEL.md`
- 预加载桥、IPC 通道、界面 `data-testid`、业务语义见 `docs/IPC_CONTRACT.md`
- 4 个待修缺陷描述见 `tickets/`；完整任务要求见题目根目录 `01_task/`
