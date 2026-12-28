# inputs/ · 构建快照说明

本目录是 `../../02_inputs/default_lamp.json` 与 `../../02_inputs/boundary_lamp.json` 的**同字节构建快照**。

- 构建脚本 `scripts/build.js` 与单元测试 `test/kinematics.test.js` 优先读取同交付包的 `../../02_inputs/`（唯一数据源）；
- 当只把 `03_reference_solution/` 单独复制到其它目录（缺少同级 `02_inputs/`）时，自动回退到本快照，仍可完成 `npm ci && npm run build && npm test`；
- 快照与 `dist/data/` 中的文件字节一致，哈希对照见 `../../04_rubric/evidence/build_input_hashes.json`。
