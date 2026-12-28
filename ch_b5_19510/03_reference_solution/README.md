# 参考解（03_reference_solution）

本目录包含两部分：

- `fix.patch`：相对 `02_workspace_starter/` 的修复补丁，聚焦 6 个主进程文件和 2 个渲染端文件。
- `workspace/`：应用修复后的完整可运行工程源码（与 starter 同结构，未包含 `node_modules`）。

## 修复概览

| 文件 | 修复要点 |
| --- | --- |
| `src/main/store.js` | 保存、改状态和归档共用串行队列（Promise 链）+ 单一长连接 `BEGIN IMMEDIATE` 事务；保存/状态变更在事务内校验 `expectedVersion`，冲突返回 `VERSION_CONFLICT`；归档事务内读取最新版本递增版本号且只更新归档字段；启动/重开清理陈旧草稿锁与草稿缓存；草稿更新校验锁归属。 |
| `src/main/window-manager.js` | 详情窗监听 `closed`、`render-process-gone`、`webContents destroyed`，自动释放草稿锁并清理草稿缓存；获取草稿锁时识别并清理非活动窗口的陈旧锁；广播辅助函数按 webContents 去重。 |
| `src/main/exporter.js` | 导出取消/失败/完成统一在 `finally` 清理 `exports/*.tmp`；取消后复位 `status='idle'`、`lastResult='cancelled'`、`processed=0,total=0,file=null`；开始导出前清理历史残留 `.tmp`。 |
| `src/main/ipc.js` | IPC 监听仅在启动时注册一次；成功提交的工单变更通过 `broadcastToAll` 向所有窗口单源广播一次；归档成功同样广播。 |
| `src/main/main.js` | 启动时清理陈旧草稿状态；导出广播接入 `broadcastToAll`；仅调用一次 `ipc.registerIpc()`。 |
| `src/main/archive-scheduler.js` | 手动扫描和定时扫描均通知窗口刷新实际归档的工单。 |
| `src/renderer/detail.js` | 同步版本徽标与消息，保护未保存的输入并提示版本冲突。 |
| `src/renderer/list.js` | 导出结束后，列表提示与导出结果保持一致。 |

## 应用补丁与运行验证

从交付根目录执行。需要 Node.js >= 22.13.0、npm 和 Git。`diff` 无输出表示补丁应用结果与参考源码一致。下列命令在临时目录安装一次依赖，分别验证补丁副本与完整参考解。

```bash
(
set -e
work=$(mktemp -d /tmp/td-check.XXXXXX)
cp -R 02_workspace_starter 03_reference_solution 04_verifier "$work/"
cd "$work" || exit 1
unset ELECTRON_RUN_AS_NODE
starter="$work/02_workspace_starter"
ref="$work/03_reference_solution/workspace"
check="$work/04_verifier"
cp -R "$starter" "$work/patched"
(cd "$work/patched" && git apply "$work/03_reference_solution/fix.patch")
diff -ru "$ref" "$work/patched"
(cd "$ref" && npm ci)
bin=$(cd "$ref" && node -p "require('electron')")
node "$check/verify.js" --workspace "$work/patched" --electron-bin "$bin" --expect all-pass
node "$check/verify.js" --workspace "$ref" --electron-bin "$bin" --expect all-pass
)
```

## 修复语义说明

- **并发保存与定时归档**：保存与归档进入同一 FIFO 队列；先发起的保存先提交并保留最新编辑，随后归档提交，最终版本号相对初始版本 +2、状态为 `archived`。若归档先提交，旧版本保存返回 `VERSION_CONFLICT` 且不落盘，调用方读取最新版本后重试成功。
- **草稿锁与快照恢复**：强关、直接关窗、渲染进程崩溃与关闭按钮路径均释放 `draft_locks` 并删除 `draft_buffers`；重开详情窗展示 `tickets` 表最近持久化快照并可继续编辑保存。
- **批量导出取消**：取消在下一批次边界生效，状态立即复位为 `idle`（`lastResult='cancelled'`），所有 `*.tmp` 清理，双窗口同步；500 条工单数据不变；再次导出完整生成 500 行 CSV。
- **广播去重与附件索引**：IPC 只注册一次；每次操作仅执行一次并记一条审计，保存和改状态各增加一个版本；`td:tickets-changed` 单源广播到列表窗与详情窗，列表窗附件核验摘要同步。
