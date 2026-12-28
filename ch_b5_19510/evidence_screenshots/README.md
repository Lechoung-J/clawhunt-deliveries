# 复现 vs 修复对比截图

本目录由 `04_verifier/capture_evidence.js` 在真实 Electron 41 进程中自动截取（隔离 `--user-data-dir`，合成测试数据），每组图左侧为 `02_workspace_starter` 初始缺陷复现，右侧为 `03_reference_solution/workspace` 修复后效果；原始单窗口截图保存在 `raw/`。

| 对比图 | 对应缺陷 | 左侧（初始缺陷复现） | 右侧（参考解修复后） |
| --- | --- | --- | --- |
| `defect1_compare.png` | 并发保存与定时归档写竞态 | 列表窗 T-2024-0003 被归档但版本停在 v2、标题仍为旧值；详情窗保存报 `SQLITE_BUSY: database is locked` | 列表窗状态已归档、版本 v3、标题为最新并发修改；详情窗保存成功并同步已归档 v3 |
| `defect2_compare.png` | 强关/崩溃详情窗草稿锁残留 | 渲染进程崩溃后 `draft_locks` 残留，重开提示“正在另一个详情窗口中编辑”（TICKET_LOCKED） | 崩溃后自动释放锁并清理草稿缓存，立即重开成功并显示已持久化快照，可继续编辑保存 |
| `defect3_compare.png` | 500 条导出取消卡死与 `.tmp` 残留 | 列表窗取消后仍为“导出中”并卡在 12%（60/500），`exports/` 残留 `.tmp`；详情窗镜像仍为空闲 0/0 | 双窗口同步“已取消 0/0”，进度归零，全部 `.tmp` 清理，500 条工单数据零丢失 |
| `defect4_compare.png` | 重开详情窗，改回“处理中”并核验附件 | 列表仍为 v1、附件 `0/1`，详情已跳到 v4 | 列表和详情均为 v3，列表附件摘要更新为 `1/1` |

截图展示窗口状态。截图时的数据库版本、审计次数和临时文件见 `04_verifier/logs/capture-evidence.log`。完整回归结果见 `04_verifier/logs/verify-*.json` 和对应的 `.log`。

## 重新生成

从交付根目录执行。生成的截图保存在临时目录，不覆盖本目录。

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
node "$check/capture_evidence.js" --electron-bin "$bin" --out "$work/screenshots"
printf '截图目录 %s/screenshots\n' "$work"
```
