# 缺陷复现步骤与预期结果

本文件只描述客户可见现象、复现步骤与期望行为，不包含修复补丁。初始工作区 `02_workspace_starter/` 无需修改源码即可稳定复现以下 4 个缺陷。

## 公共环境

从交付根目录运行。每次复现缺陷 1、2、4 之前都重新运行最后一行，确保使用新的用户目录。缺陷 3 在同一工程副本中单独加载压测库。

```bash
work=$(mktemp -d /tmp/td-repro.XXXXXX)
cp -R 02_workspace_starter "$work/app"
cd "$work/app" || exit 1
unset ELECTRON_RUN_AS_NODE
npm ci
./node_modules/.bin/electron . --user-data-dir="$(mktemp -d /tmp/td-user.XXXXXX)"
```

首次启动会从 `data/seed/tickets.seed.db` 复制 3 条关联历史工单到 `<userData>/tickets.db`：

| 工单 | 标题 | 初始状态 | 初始版本 | 附件 |
| --- | --- | --- | --- | --- |
| `T-2024-0001` | 北区门禁控制器离线告警复盘 | archived | v2 | 2 个（均已核验） |
| `T-2024-0002` | 门禁控制器固件回滚核对 | in_progress | v1 | 1 个（未核验） |
| `T-2024-0003` | 离线补录批次差异核对单 | open | v1 | 2 个（均未核验） |

关联关系：`T-2024-0001 ↔ T-2024-0002`、`T-2024-0001 ↔ T-2024-0003`、`T-2024-0002 ↔ T-2024-0003`。

## 缺陷 1：并发保存与定时归档写竞态

**复现步骤**

1. 打开工单 `T-2024-0003` 详情窗，修改标题与描述并点击“保存编辑”；
2. 在约 25ms 内点击列表窗该行的“立即归档”（或调用 `window.ticketDesk.archive.run('T-2024-0003')`）；
3. 也可直接运行 `npm run stress:ipc` 批量复现。

**当前结果**

- 保存请求返回 `{ ok:false, code:'SQLITE_BUSY', message:'SQLITE_BUSY: database is locked' }`，详情窗出现红色错误提示；
- 归档任务成功，但落盘标题/描述仍是旧内容，`version` 为 `2`（只递增一次），最新编辑丢失；
- 若换一种调度时序让保存后写，旧快照会把 `status` 写回 `open` 并覆盖归档标记；
- 主进程日志出现未捕获的 `SQLITE_BUSY`。

**期望行为**

- 保存先发起、归档随后触发：两者都成功，最终 `version = 3`、标题/描述为最新修改、`status='archived'`、`archived_at` 非空、审计 `edit_save` 与 `scheduled_archive` 各 1 条、无 `SQLITE_BUSY`；
- 归档先提交、旧版本保存随后到达：保存返回 `VERSION_CONFLICT` 且不修改数据；读取最新版本后重试保存成功且保留归档状态。

## 缺陷 2：强关/崩溃详情窗后草稿锁残留与快照恢复失效

**复现步骤**

1. 打开 `T-2024-0002` 详情窗，在标题输入框输入任意内容（不点击保存）；
2. 直接强关详情窗（渲染进程崩溃、直接 `window.close()` 或系统结束窗口，不走“关闭窗口”按钮）；
3. 立即在列表窗重新点击该工单“打开详情”。

**当前结果**

- 重开返回 `{ ok:false, code:'TICKET_LOCKED', message:'工单 T-2024-0002 正在另一个详情窗口中编辑，请先保存并关闭该窗口。' }`；
- 数据库 `draft_locks` 仍保留该工单锁记录，`draft_buffers` 仍保留脏草稿 JSON；
- 即使能重新打开，标题栏仍可能显示上次未保存的内容。

**期望行为**

- 直接关闭详情窗、渲染进程崩溃或点击关闭按钮后，该工单的锁和草稿缓存都应清空；
- 应用重启/启动时清理上次会话遗留的锁与草稿缓存；
- 崩溃或直接关窗后立即重开成功，控件可用，标题恢复为已持久化值“门禁控制器固件回滚核对”（不是脏草稿），继续编辑保存后版本 v1→v2、`edit_save` 仅 1 条。

## 缺陷 3：500 条 CSV 导出中途取消后卡死与临时文件残留

**复现步骤**

```bash
pressure=$(mktemp -d /tmp/td-pressure.XXXXXX)
node scripts/load-pressure-fixture.js --out "$pressure/tickets.db"
./node_modules/.bin/electron . --user-data-dir="$pressure"
```

1. 列表加载 500 条工单（`EXP-0001` ~ `EXP-0500`）后，打开任意工单详情窗（如 `EXP-0001`）；
2. 列表窗点击“导出全部 CSV”；
3. 等待进度达到中途（如 `60 / 500`）点击“取消导出”。

**当前结果**

- 列表窗状态停在“状态：导出中”，进度条卡在取消时的百分比（如 12%）；
- `window.ticketDesk.exporter.status()` 长期返回 `state.status='exporting'`，再次点击导出返回 `EXPORT_BUSY`；
- `<userData>/exports/` 残留 `tickets-export-*.csv.tmp`；
- 详情窗导出镜像不更新（仍为空闲 0/0）。

**期望行为**

- 取消后 `status='idle'`、`lastResult='cancelled'`、`processed=0`、`total=0`、`file=null`；
- 列表窗与详情窗均显示“已取消 0/0”，进度条复位 0%；
- `exports/` 下无任何 `*.tmp` 且取消的导出无半成品 `.csv`；
- 500 条工单与 100 条附件数据内容哈希不变；
- 再次导出完整完成（500 行 + 表头，无重复 ID，无 `.tmp`），双窗口同步“已完成”。

## 缺陷 4：列表-详情 IPC 广播不同步与重复操作

**复现步骤**

1. 打开 `T-2024-0002` 详情窗，将状态从“处理中”改为“待处理”；
2. 观察列表窗该行状态/版本；
3. 点击详情窗“关闭窗口”按钮，重新打开同一工单，再次修改状态或点击附件“标记已核验”。

**当前结果**

- 第一次改状态后，数据库已更新为 `open / v2`，详情窗也更新，但列表窗仍显示“处理中 v1”；
- 关闭并重开详情窗后，再次改状态时同一次请求被执行两次：`version` 从 2 直接跳到 4、`audit_log` 新增 2 条 `status_update`；
- 附件核验同样会写 2 条 `attachment_verify` 审计，列表窗附件摘要不刷新。

**期望行为**

- 详情窗改状态/保存/核验附件后，列表窗同步刷新；
- 重开详情窗后一次操作只执行一次：改状态时版本只 +1、对应审计只 +1 条；
- 列表窗附件摘要 `已核验/总数` 与详情窗一致（`T-2024-0002` 核验后为 `1/1`）。
