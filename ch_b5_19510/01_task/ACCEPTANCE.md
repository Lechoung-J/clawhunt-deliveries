# 验收标准与交叉验证指引

## 1. 交付物清单

| 路径 | 内容 | 验收要点 |
| --- | --- | --- |
| `01_task/` | `TASK.md`、`BUG_REPORT.md`、`REQUIREMENTS_TRACEABILITY.md`、`ACCEPTANCE.md` | 工单口吻任务说明、4 个子工单描述、标书 3 条验收用例及第 4 项缺陷回归、需求追踪，不含参考补丁 |
| `02_workspace_starter/` | 完整可运行 Electron 工程、SQLite 种子库、500 条夹具、定时触发器、并发压测夹具、4 个待修工单 | `npm ci` 后可启动；缺陷用例稳定失败；基础功能可用 |
| `03_reference_solution/` | 完整参考解 `workspace/` + 聚焦 8 个源码文件的补丁 `fix.patch` | 应用 patch 后与参考解一致；verifier 全部通过 |
| `04_verifier/` | 独立交叉验证套件（CDP 驱动真实 Electron 进程）+ 反作弊脚本 + 日志 | 不依赖参考解私有变量；初始失败/参考通过/作弊拦截 |
| `evidence_screenshots/` | 4 组复现 vs 修复对比截图 + `raw/` 原始窗口截图 | 可直观对照每个缺陷修复前后差异 |
| 根目录 | `README.md`、`SOURCES_AND_LICENSES.md`、`MANIFEST.sha256.json` | 入口说明、来源与许可、关键文件 SHA-256 |

## 2. 验证环境

- 本机：macOS arm64（Darwin 27.0.0）、Node v26.12.1、npm 11.20.0、Electron 41.0.0（内置 Node 24.14.0、SQLite 3.51.2）
- Node.js >= 22.13.0，脚本直接使用内置 `node:sqlite`。
- Linux 验证器移除 `ELECTRON_RUN_AS_NODE`，并为 Electron 添加 `--no-sandbox` 和 `--disable-dev-shm-usage`。无 `DISPLAY` 时需安装 `xvfb-run`，验证器会使用 `xvfb-run -a`。本次实测平台为 macOS arm64，Linux 无头路径未经实机验证。

## 3. 交叉验证命令

从交付根目录整段执行。先比对干净源码，再安装依赖。初始版本的并发压测预期返回 1，日志中应出现 `SQLITE_BUSY` 和 `titlePreserved=false`。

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
(cd "$starter" && npm ci)
bin=$(cd "$starter" && node -p "require('electron')")
status=0
(cd "$starter" && npm run stress:ipc) || status=$?
test "$status" -eq 1
node "$check/verify.js" --workspace "$starter" --electron-bin "$bin" --expect starter --json-out "$work/starter.json"
node "$check/verify.js" --workspace "$ref" --electron-bin "$bin" --expect all-pass --json-out "$work/reference.json"
node "$check/verify.js" --workspace "$work/patched" --electron-bin "$bin" --expect all-pass --json-out "$work/patched.json"
node "$check/anticheat/run_anticheat.js" --base "$ref" --electron-bin "$bin" --out-dir "$work/anticheat"
printf '结果目录 %s\n' "$work"
)
```

## 4. 判定规则

- `--expect all-pass`：7 个用例（2 基础 + 5 缺陷/边界）全部 PASS 才退出 0。
- `--expect starter`：2 个基础用例全部 PASS 且 5 个缺陷用例全部 FAIL 才退出 0（证明确陷稳定复现且基础功能不退化）。
- 反作弊：三个变体（取消后残留 `.tmp`、伪造状态广播不写库、启动时未清理旧锁与草稿）的 `verify.js` 必须退出非 0 且目标缺陷用例判 FAIL。
- 任何断言均读取外部可观测结果：SQLite 落盘数据与 `audit_log`、`exports/` 文件系统、IPC 回执、真实窗口 DOM 文本/属性/截图、应用 stderr 日志；不读取参考解内部私有变量。
