# 04_rubric · 验收依据索引

本目录只用于评测端，包含逐项是非判据、需求追踪、预设操作序列、运行日志、截图与合规自查。题面（`01_request/`）与输入（`02_inputs/`）可以单独交给被测模型；本目录与 `03_reference_solution/` 留给评测端。

| 文件 / 目录 | 内容 |
| --- | --- |
| `rubric.md` / `rubric.json` | 42 项二值判据：视觉 10 项（V-01…V-10）、功能 22 项（F-01…F-22）、定量 10 项（Q-01…Q-10），每项写明判定方法、是/否条件、需求追踪与证据 |
| `requirement_trace.md` / `requirement_trace.json` | REQ-01…REQ-17 与输入字段、实现入口、预设用例、自动断言、Rubric 判据的双向追踪表 |
| `test_cases.md` / `test_cases.json` | TC-01…TC-14 预设操作序列：起始输入、等待条件、取样时点、操作步骤、预期状态、允许误差、失败示例 |
| `evidence/assertion_log.json` | 无头 Chrome 双分辨率验收的结构化断言日志（用例编号、步号、输入值、预期值、实际值、容差、截图路径、通过标志、首个分歧步骤） |
| `evidence/requests_log.json` | 全部本地请求清单、允许白名单与被阻断的外部请求记录 |
| `evidence/console_log.json` | 控制台消息、页面异常与失败请求记录（均为空） |
| `evidence/clean_install_log.json` | 干净目录 `npm ci && npm run build && npm test` 记录、版本、退出码、重建产物与交付 `dist/` 的哈希对照、独立副本离线验收结果 |
| `evidence/build_input_hashes.json` | 交付 `dist/BUILD_MANIFEST.json` 与输入数据哈希快照 |
| `screenshots/` | 24 张双分辨率（1280×720、1440×900 各 12 张）同机位状态截图与索引 `README.md` |
| `licenses/` | 第三方许可证原文（three MIT、esbuild MIT、@esbuild 说明、playwright-core Apache-2.0 + NOTICE） |
| `mechanism_diff.md` | 与团队已有项目 `one-more-layer` 的机制/状态转移/输入结构/交互目标/失败条件对照表 + 关键模块 SHA-256 |
| `sha256_selfcheck.json` | 交付全量文件 SHA-256 清单（按类别）、与 `one-more-layer` 全量文件的碰撞检查结果（0 碰撞）与通用依赖列表 |
| `sources_and_licenses_check.md` | `SOURCES_AND_LICENSES.md` 与许可证、锁文件、`dist/` 的逐项核查表 |

## 如何复核

1. 在干净目录按 `03_reference_solution/README.md` 执行 `npm ci && npm run build && npm test`，与 `evidence/clean_install_log.json` 及 `dist/BUILD_MANIFEST.json` 对照；
2. 将 `dist/` 单独复制到空目录，用目录内 `serve.mjs` 离线启动，按 `test_cases.md` 手动或脚本复核；
3. 对照 `screenshots/` 两档分辨率截图检查视觉判据（V-01…V-10），并用 `evidence/assertion_log.json` 核对功能与定量判据（F-01…F-22、Q-01…Q-10）；
4. 用 `sha256_selfcheck.json`、`mechanism_diff.md`、`SOURCES_AND_LICENSES.md` 核对原创性、无品牌/无外部素材与授权覆盖。
