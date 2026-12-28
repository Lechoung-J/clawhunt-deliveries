# 子工单 03：500 条 CSV 导出中途取消后进度卡死、状态未复位、临时文件残留

- 严重级别：P1（导出功能不可恢复）
- 复现入口见下方命令。请在按工程 README 安装依赖后的临时副本中运行。

```bash
pressure=$(mktemp -d /tmp/td-pressure.XXXXXX)
node scripts/load-pressure-fixture.js --out "$pressure/tickets.db"
./node_modules/.bin/electron . --user-data-dir="$pressure"
```

在列表窗点击“导出全部 CSV”，等待进度超过 0（导出 500 条，每批 20 条、批间 40ms），点击“取消导出”；同时打开任意工单详情窗观察导出镜像状态。

## 现象

1. 取消后列表窗进度条卡在取消时的百分比，状态标签一直显示“导出中”，`exporter.status()` 的 `state.status` 永远停留在 `exporting`，再次导出返回 `EXPORT_BUSY`；
2. `<userData>/exports/` 下残留写了一半的 `tickets-export-*.csv.tmp`；
3. 详情窗的导出进度镜像不更新；
4. 取消后用户无法确认工单数据是否受损。

## 期望

- 取消导出后：`status` 复位为 `idle`、`lastResult` 为 `cancelled`、进度归零（`processed = 0, total = 0, file = null`），列表窗与详情窗 DOM 同步显示“已取消”且进度条复位；
- 清理 `exports/` 下所有残留 `*.tmp` 临时文件（取消、失败、下次启动导出时都应清理），取消的导出不得留下半成品 `.csv`；
- 已落盘的 500 条工单与附件数据零丢失（内容哈希不变）；
- 取消后再次发起导出应正常完成：生成唯一 `.csv`，表头 `id,title,status,priority,assignee,version,updated_at`，包含全部 500 条数据且无重复，双窗口同步显示“已完成”。
