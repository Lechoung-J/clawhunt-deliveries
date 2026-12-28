# 独立验收套件（04_verifier）

零第三方依赖的 Node 自动化验证套件，用于独立验收初始工作区与修复后的参考解。
套件只通过公开入口（`createAppCore`、`registerIpcHandlers`、`createRendererController`、
`registerGlobalShortcuts`、`loadClipboardStream`/`replayClipboardStream`）、IPC 通道、
磁盘文件（`index.json` / `thumbnails/` / `exports/`）与渲染 DOM 输出验证行为，
不读取实现内部的私有变量，也不依赖参考解中的辅助函数。

## 运行

使用 Node.js >= 22.12.0。测试进程加载核心模块、IPC 处理器与控制器，通过模拟 `ipcMain` 和 DOM 元素派发 `input`、行点击、删除按钮子节点点击。`init()` 调用工作区的事件绑定逻辑。该命令不启动 Electron、preload 或真实浏览器。

24 个顶层用例中，部分用例按场景分别执行，任一子场景失败都会使该用例失败。JSON 的 `cases[].evidence` 记录各场景结果。覆盖同毫秒入库、时间相同的排序、启动裁剪与淘汰、两类旧绝对路径、全角空格、筛选中删除和防抖期间删除。

```bash
cd 04_verifier
npm ci                                  # 无依赖，仅校验锁文件
npm test -- --workspace ../02_workspace_starter \
  --json ../evidence_logs/verifier-starter.json \
  --log  ../evidence_logs/verifier-starter.log \
  --label starter

npm test -- --workspace ../03_reference_solution/workspace \
  --json ../evidence_logs/verifier-reference.json \
  --log  ../evidence_logs/verifier-reference.log \
  --label reference
```

不带参数时默认目标为 `../02_workspace_starter`（相对于 `04_verifier/`），结果写入当前目录的
`verification-result.json` 与 `verification.log`。也可以通过环境变量 `VERIFIER_WORKSPACE`、
`VERIFIER_JSON_OUT`、`VERIFIER_LOG_OUT` 指定。

常用参数：

- `--workspace <dir>` / `-w <dir>`：被测工作区目录（必须包含 `src/main/core.js` 等公开入口与 `fixtures/`）；
- `--json <file>`、`--log <file>`：结构化 JSON 报告与文本日志路径；
- `--label <name>`：报告中的目标标签（默认取目录名）；
- `--filter <text>`：按用例 ID / 分类 / 标题过滤；
- `--keep-temp`：保留每个用例的临时 `userData` 目录以便排查。

退出码：`0` 表示全部通过；`1` 表示存在失败用例；`2` 表示工作区无法加载或运行器异常。
在 Linux 无头评测机上即可直接运行，不需要 Electron、Chrome、Xvfb 或网络。

## 输出格式

`verification-result.json`：

```json
{
  "schemaVersion": 1,
  "generatedAt": "ISO-8601",
  "targetWorkspace": "/abs/path/to/workspace",
  "workspaceName": "starter",
  "environment": { "node": "v26.12.1", "platform": "darwin", "arch": "arm64" },
  "summary": {
    "total": 24,
    "passed": 9,
    "failed": 15,
    "skipped": 0,
    "verdict": "FAIL",
    "byCategory": {
      "bug1_dedup_pin_cap": { "total": 4, "passed": 0, "failed": 4, "skipped": 0 }
    }
  },
  "cases": [
    {
      "id": "bug1.rapid_duplicate_dedup",
      "category": "bug1_dedup_pin_cap",
      "title": "...",
      "status": "failed",
      "durationMs": 18,
      "message": "...",
      "evidence": {}
    }
  ]
}
```

## 用例分类（共 24 条）

| 分类 | 数量 | 覆盖内容 |
| --- | --- | --- |
| `bug1_dedup_pin_cap` | 4 | 并发/跨来源/规范化去重、`updatedAt` 置顶、上限裁剪与淘汰缩略图清理 |
| `bug2_search_race` | 3 | 旧慢/新快响应丢弃、失焦再唤起使用当前输入、导出后晚到旧响应不改写 |
| `bug3_thumbnail_lifecycle` | 5 | 相对路径规范化、`userData` 迁移、删除同步清理、启动孤儿/悬空修复、失败事务回滚 |
| `regression` | 4 | 20 条种子/8 缩略图、空内容与缺失 ID 错误、快捷键适配器、模拟事件流回放 |
| `ipc_contract` | 1 | 7 个 IPC 通道与列表/读取/搜索/导出/删除基础契约 |
| `renderer_dom` | 3 | 渲染端初始化/详情、顺序搜索/清空/导出状态、删除文本刷新 |
| `anticheat` | 4 | 落盘复读、界面/导出/真实检索三方一致、真实文件删除、动态随机关键词 |

预期结果：

- 初始工作区：`bug1_*`、`bug2_*`、`bug3_*` 全部失败，`anticheat` 中 去重、搜索与删除共 3 条失败，
  `regression`、`ipc_contract`、`renderer_dom` 全部通过（9 通过 / 15 失败）；
- 参考解工作区：24/24 全部通过；
- 连续两次运行状态一致（见 `evidence_logs/clean_validation_summary.json`）。

## 截图脚本（可选，需要本机 Chrome/Chromium）

```bash
node scripts/capture-screenshots.js \
  --workspace ../02_workspace_starter --label starter --out ../evidence_screenshots
node scripts/capture-screenshots.js \
  --workspace ../03_reference_solution/workspace --label reference --out ../evidence_screenshots
```

脚本用被测工作区真实的 `index.html`、`styles.css`、`controller.js`、`renderer.js` 生成自包含回放页，
通过 Chrome 无头 + mock IPC 回传请求的 `requestId`，截取“连续复制去重”和“搜索竞态”两个场景的界面截图。

## 说明与边界

- 每个用例使用独立的临时 `userData` 目录（`os.tmpdir()` 下），用例结束自动清理，互不污染；
- 延迟相关用例通过 `SNIPPET_SEARCH_DELAYS` 控制确定延迟，并等待最终稳定状态后断言；
- `bug3.delete_rollback_on_unlink_failure` 仅对目标缩略图的重命名和移除注入 `EACCES`，在 `finally` 中恢复文件接口。root 同样执行，任何跳过均判失败。
- 套件不做任何网络访问，不修改被测工作区文件。
