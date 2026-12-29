# 验收入口

先打开 [同机位对照页](compare.html) 查看各步骤的两档截图。可用浏览器直接打开此 HTML。若阅读器不支持脚本，使用[逐帧索引](screenshot_index.md)。两栏截图均为实拍原尺寸 PNG，点击可放大。所有路径相对本目录，除非另有说明。

|依据|用途|
|---|---|
|[rubric.md](rubric.md) · [JSON](rubric.json)|20 条二值判据。视觉 25、交互与边界 32、定量 27、工程与来源 16|
|[requirement_trace.md](requirement_trace.md) · [JSON](requirement_trace.json)|R01–R12 与题面、数据、源码、判据、用例双向对应|
|[test_cases.md](test_cases.md) · [JSON](test_cases.json)|T01–T10 的前置状态、操作、阈值与反例|
|[assertion_log.json](evidence/assertion_log.json)|97 步 × 2。按 viewport 与 step 唯一定位，含输入、帧号、期望、实测、容差、截图和通过标记|
|[clean_install_log.json](evidence/clean_install_log.json)|版本、空目录与缓存设置、命令输出与退出码、构建输入和交付/重建/移动后三份清单|
|[requests_log.json](evidence/requests_log.json) · [console_log.json](evidence/console_log.json)|每个视口的请求、外链拦截以及控制台、加载失败和页面异常集合|
|[screenshots.json](evidence/screenshots.json)|34 个步骤 × 2 视口，操作、帧号、状态、路径与 SHA-256。根目录 `evidence_screenshots/` 保存同名副本|
|[mechanism_diff.md](mechanism_diff.md) · [sha256_selfcheck.json](sha256_selfcheck.json)|机制差异与原创模块摘要抽查入口，覆盖全部源模块|
|[sources_and_licenses_check.md](sources_and_licenses_check.md)|素材、软件来源和授权核查，参见[根目录授权](../SOURCES_AND_LICENSES.md)|

## 核对方法

1. 从 `03_reference_solution/` 运行 `npm run audit:pack`。该命令检查文件集合、字节数、摘要、引用和证据配对。`node scripts/reproduce.mjs` 会另建临时目录重跑测试，避免覆盖原始证据。
2. 复核 `assertion_log.json` 的 `pass`、`failed` 和 `sessions`。各截图步骤还会逐一比对可见帧号、转速、拍号、拍序、段名、按钮、配色、时间、高潮标志和 SVG 唱臂角，`actual` 为空数组表示没有不一致字段。角度读数浮点容差为 0.00001°，其他字段按其显示精度匹配。T10 沿用该视口最后一张真实播放暂停截图作会话定位，请同时看请求与控制台日志。
3. 复核独立像素证据。`scripts/pixels.mjs` 解压原始 PNG 的 RGB 行，按实际盘面边界还原图纸坐标。暖色定义为 R−B > 65。首拍在各层弧长的 25%、50%、75% 处取样，至少一点有色算该频带可见。F276 以半径 88 每度采样一次，至少 345 个方向点亮，前后两帧该半径应为零。粒子本身继续外扩。
4. 用待机盘标为模板，在半径 23–71 的多个圆周上匹配 F84 和 F144 的纹理，先按整度搜索，再按 0.1° 细化。两次盘角之差除以 6 为每分钟圈数。实测两档为 33.333 与 33.350，模型为 33.3。相同视口、相同会话才比较整屏哈希，跨系统允许字体抗锯齿差异。
5. 对照 [二值清单](rubric.md) 检查不能只凭运行次数判定的项目，例如盘面层次、许可和代码结构。截图与记录一旦矛盾，以失败处理。无头合成节点实测不等同于试听。

## AC 对应

|约定|主要证据|
|---|---|
|AC1 交付完整|E01、矩阵、根清单、整包只读校验|
|AC2 干净安装和离线|E02、T01、T09、T10、安装与网络日志|
|AC3 视觉交互和量化|V01–V05、F01–F08、Q01–Q03、E03、双视口断言与截图|
|AC4 来源授权|E04、来源核查表、根许可、空依赖锁文件|
|AC5 独立性|E03、E04、机制差异表与全量原创模块摘要|
