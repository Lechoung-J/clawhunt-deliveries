# 需求追踪表（REQ ↔ 输入 ↔ 实现 ↔ 验收 ↔ Rubric）

> 正向：从每条最终需求（`01_request/03_final_brief.md`）定位输入字段、实现入口、预设用例与判据；反向：任一判据/用例均可回溯到需求编号。

| 需求 | 需求文档位置 | 关联输入字段 | 实现入口（相对 03_reference_solution/） | 验收用例 | 自动断言用例 | Rubric 判据 |
| --- | --- | --- | --- | --- | --- | --- |
| **REQ-01** 离线 3D 主视口与首帧展示 | `01_request/03_final_brief.md#req-01-离线-3d-主视口与首帧展示` | 全部预设 | src/index.html<br>src/styles.css<br>src/main.js<br>src/app/renderer.js<br>scripts/build.js<br>scripts/serve.js<br>dist/index.html<br>dist/assets/app.js<br>dist/serve.mjs | TC-01、TC-11、TC-13、TC-14 | VIS-01、GLOBAL-11 | V-01、V-10、F-01、F-21、F-22 |
| **REQ-02** 拖拽灯头与双关节联动 | `01_request/03_final_brief.md#req-02-拖拽灯头与双关节联动` | lamp.lowerArmLengthCm、lamp.upperArmLengthCm、lamp.baseHeightCm、lamp.joints.*、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/app/kinematics.js#solveConstrainedIK<br>src/app/state.js#withDragTarget<br>src/main.js#onPointerDown/onPointerMove/onPointerUp<br>src/app/renderer.js#pointerToArmPlane/hitTestHead<br>src/app/kinematics.js#forwardKinematics<br>src/main.js#getHeadClientPoint<br>scripts/verify_headless.js#independentGeometry | TC-02、TC-03、TC-12 | FUNC-02、FUNC-03、UNIT | F-03、F-04、F-05 |
| **REQ-03** 机械限位硬约束与限位反馈 | `01_request/03_final_brief.md#req-03-机械限位硬约束与限位反馈` | lamp.joints.lowerArm、lamp.joints.upperArm、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/app/kinematics.js#solveConstrainedIK<br>src/app/state.js#withDragTarget<br>src/app/overlays.js#drawSideOverlay<br>src/main.js#updateDom<br>src/app/kinematics.js#forwardKinematics<br>test/kinematics.test.js<br>src/app/renderer.js | TC-02、TC-08、TC-12 | FUNC-02、FUNC-08、UNIT | V-05、V-09、F-06、F-07、F-20、Q-01、Q-02 |
| **REQ-04** 桌面照度光斑与几何示意覆盖区 | `01_request/03_final_brief.md#req-04-桌面照度光斑与几何示意覆盖区` | lamp.beam、table.*、colorTemperatures.*、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/app/renderer.js#makeBeamMaterial/updateCoverageObjects<br>src/app/overlays.js#drawTopOverlay<br>src/main.js#updateSpotLabelPosition<br>src/app/kinematics.js#forwardKinematics | TC-01、TC-02、TC-12 | UNIT、QUANT-05 | V-04、Q-06 |
| **REQ-05** 侧视图双关节夹角读数 | `01_request/03_final_brief.md#req-05-侧视图双关节夹角读数` | lamp.joints.*、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/app/overlays.js#drawSideOverlay<br>src/app/state.js#deriveState<br>src/app/kinematics.js#forwardKinematics | TC-02、TC-06、TC-12 | FUNC-02、FUNC-06 | V-05、F-08 |
| **REQ-06** 俯视图覆盖区与光斑中心定量要求 | `01_request/03_final_brief.md#req-06-俯视图覆盖区与光斑中心定量要求` | lamp.joints.*、lamp.lensOffsetCm、lamp.beam.coneHalfAngleDeg、table.*、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm | src/app/kinematics.js#computeCoverage/computeAxisLanding/clipPolygonToRect<br>src/app/overlays.js#drawTopOverlay<br>src/main.js#updateSpotLabelPosition<br>src/app/kinematics.js#forwardKinematics | TC-01、TC-02、TC-05、TC-08、TC-12 | VIS-01、FUNC-02、QUANT-05、FUNC-08、UNIT | V-04、V-06、F-09、Q-04、Q-05、Q-06、Q-07 |
| **REQ-07** 色温切换严格保留姿态 | `01_request/03_final_brief.md#req-07-色温切换严格保留姿态` | colorTemperatures.warm、colorTemperatures.cool | src/app/state.js#withColorTemp<br>src/main.js#onTempClick<br>src/app/renderer.js#update | TC-04、TC-06、TC-12 | FUNC-04、FUNC-06、UNIT | V-07、F-10、Q-03 |
| **REQ-08** 折叠收起 | `01_request/03_final_brief.md#req-08-折叠收起` | lamp.foldPose、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/app/state.js#beginFold/withFoldProgress/computeBeamIntensity<br>src/main.js#onFoldClick/frame<br>src/app/overlays.js<br>src/app/kinematics.js#forwardKinematics<br>test/kinematics.test.js<br>src/app/renderer.js | TC-06、TC-12 | FUNC-06、UNIT | V-08、F-12、Q-08 |
| **REQ-09** 折叠恢复条件与折叠态约束 | `01_request/03_final_brief.md#req-09-折叠恢复条件与折叠态约束` | lamp.foldPose、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/app/state.js#beginUnfold/withFoldProgress/resetState<br>src/main.js#onPointerDown/onFoldClick<br>src/app/kinematics.js#forwardKinematics<br>test/kinematics.test.js<br>src/app/renderer.js | TC-06、TC-12 | FUNC-06、UNIT | V-08、F-13、Q-08 |
| **REQ-10** 灯头俯仰调节与限位 | `01_request/03_final_brief.md#req-10-灯头俯仰调节与限位` | lamp.joints.headTilt、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/app/state.js#withHeadTilt<br>src/main.js#onTiltInput/updateDom<br>src/app/overlays.js<br>src/app/kinematics.js#forwardKinematics | TC-05、TC-06、TC-12 | QUANT-05、FUNC-06、UNIT | V-09、F-07、F-11 |
| **REQ-11** 重置、事件与动画清理及幂等性 | `01_request/03_final_brief.md#req-11-重置事件与动画清理及幂等性` | 全部预设 | src/app/state.js#resetState<br>src/main.js#onResetClick/cancelAnimation/cancelInteraction/clearToastTimer | TC-07、TC-12 | FUNC-07、UNIT | F-14、Q-09 |
| **REQ-12** 输入预设入口切换 | `01_request/03_final_brief.md#req-12-输入预设入口切换` | default_lamp.json、boundary_lamp.json、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/app/inputs.js#loadInputPreset<br>src/main.js#switchPreset/onPresetClick<br>src/app/renderer.js#setInput<br>scripts/build.js<br>src/app/kinematics.js#forwardKinematics | TC-01、TC-08、TC-12 | VIS-01、FUNC-08、UNIT | V-06、V-09、F-02、F-15、Q-07 |
| **REQ-13** 双分辨率布局与窗口缩放坐标换算 | `01_request/03_final_brief.md#req-13-双分辨率布局与窗口缩放坐标换算` | table.widthCm、table.depthCm | src/styles.css<br>src/main.js#handleResize/updateSpotLabelPosition<br>src/app/renderer.js#resize<br>src/app/overlays.js#prepareOverlay<br>scripts/verify_headless.js | TC-01、TC-09 | VIS-01、FUNC-09 | V-02、V-03、F-16、Q-10 |
| **REQ-14** 单一事实来源与状态一致 | `01_request/03_final_brief.md#req-14-单一事实来源与状态一致` | 全部预设 | src/app/state.js#deriveState<br>src/main.js#refreshAll/updateDom/buildSnapshot<br>src/app/overlays.js | TC-01、TC-02、TC-04、TC-05、TC-06、TC-07、TC-08、TC-09 | VIS-01、FUNC-02、FUNC-03、FUNC-04、QUANT-05、FUNC-06、FUNC-07、FUNC-08、FUNC-09 | F-08、F-09、F-17、Q-05 |
| **REQ-15** 只读验收调试接口与稳定测试钩子 | `01_request/03_final_brief.md#req-15-只读验收调试接口与稳定测试钩子` | 全部预设、lamp.neckLengthCm、lamp.neckAngleOffsetDeg、lamp.neckStemLengthCm、lamp.lensOffsetCm | src/main.js#createDebugApi<br>src/index.html<br>src/app/kinematics.js#forwardKinematics<br>src/main.js#getHeadClientPoint<br>scripts/verify_headless.js#independentGeometry | TC-01、TC-10 | FUNC-10 | F-18 |
| **REQ-16** 产品展示视觉品质、无品牌合规与可访问性 | `01_request/03_final_brief.md#req-16-产品展示视觉品质无品牌合规与可访问性` | colorTemperatures.* | src/app/renderer.js#buildDesk/buildLamp/makeDeskMatTexture<br>src/styles.css<br>src/index.html | TC-01、TC-04、TC-11 | VIS-01、FUNC-04、GLOBAL-11 | V-01、V-03、V-07、V-10、F-10 |
| **REQ-17** 异常路径与降级回退 | `01_request/03_final_brief.md#req-17-异常路径与降级回退` | 全部预设 | src/app/inputs.js#loadInputPreset<br>src/main.js#showFatal/showToast<br>src/app/kinematics.js#validateInputPreset/computeCoverage | TC-10、TC-11、TC-12 | FUNC-10、GLOBAL-11、UNIT | V-09、F-19 |

## 反向索引（Rubric 判据 → 需求）

| 判据 | 类别 | 需求 | 判定方法摘要 |
| --- | --- | --- | --- |
| V-01 | 视觉 | REQ-01、REQ-16 | 检查 VIS-01（ready/WebGL2/初始断言）+ 截图 01_initial_default（1280×720、1440×900）。 |
| V-02 | 视觉 | REQ-13 | VIS-01 的 layoutAudit（scrollWidth/Height、textOverflow、keyRects、panelScroll）+ 双分辨率截图目视复核。 |
| V-03 | 视觉 | REQ-13、REQ-16 | VIS-01 灯头投影点与 hintChip/hudChips/spotLabel 矩形相交检查 + 截图复核。 |
| V-04 | 视觉 | REQ-04、REQ-06 | 截图 01/02/03/05/07/09/10 目视复核 + 快照 coverage 字段与 overlayAudit 一致性断言。 |
| V-05 | 视觉 | REQ-05、REQ-03 | 截图 01/02/05/06/10 目视复核 + FUNC-02/06 的 overlayAudit.side 断言。 |
| V-06 | 视觉 | REQ-06、REQ-12 | 截图 01/02/05/06/09/10 目视复核 + FUNC-02/QUANT-05/FUNC-08 的 overlayAudit.top 断言。 |
| V-07 | 视觉 | REQ-07、REQ-16 | 同机位截图 03_mid_pose_warm 与 04_cool_same_pose 对比 + FUNC-04 姿态/覆盖区数值断言。 |
| V-08 | 视觉 | REQ-08、REQ-09 | 截图 06_folded 与 07_restored_pose_cool 目视复核 + FUNC-06 状态/DOM/overlayAudit 断言。 |
| V-09 | 视觉 | REQ-03、REQ-10、REQ-12、REQ-17 | 截图 02_upper_limit_120、05_tilt_limit、09_boundary_initial、10_boundary_limit_clipped、12_fallback_embedded + 对应 DOM 断言。 |
| V-10 | 视觉 | REQ-16、REQ-01 | 截图全套目视复核 + SOURCES_AND_LICENSES.md 素材清单 + requests_log.json 零外部请求核对。 |
| F-01 | 功能 | REQ-01、REQ-16 | verify_headless.js 的 GLOBAL-11 与 VIS-01 断言 + requests_log.json / console_log.json。 |
| F-02 | 功能 | REQ-12、REQ-14 | VIS-01 断言 + 截图 01_initial_default。 |
| F-03 | 功能 | REQ-02、REQ-14 | FUNC-03 断言。 |
| F-04 | 功能 | REQ-02 | FUNC-03 断言。 |
| F-05 | 功能 | REQ-02、REQ-03 | 单元测试「网格目标扫描：任意拖拽目标均不越限，且连续路径无跳变」。 |
| F-06 | 功能 | REQ-03、REQ-12 | FUNC-02、FUNC-08 断言 + 单元测试「拖拽目标越过上臂 120° 限位时严格停在 120°」。 |
| F-07 | 功能 | REQ-03、REQ-10、REQ-14 | FUNC-02、QUANT-05、FUNC-08 断言 + 截图。 |
| F-08 | 功能 | REQ-05、REQ-14 | FUNC-02 等用例的 overlayAudit.side 断言 + 截图。 |
| F-09 | 功能 | REQ-06、REQ-14 | FUNC-02、QUANT-05、FUNC-06 断言 + 截图。 |
| F-10 | 功能 | REQ-07、REQ-16 | FUNC-04 断言 + 单元测试「切换色温严格保留双关节姿态…」。 |
| F-11 | 功能 | REQ-10 | QUANT-05、FUNC-06 断言 + 单元测试「灯头俯仰受输入限位约束…」。 |
| F-12 | 功能 | REQ-08 | FUNC-06 断言 + 单元测试折叠路径检查 + 截图 06_folded。 |
| F-13 | 功能 | REQ-09、REQ-07 | FUNC-06 断言 + 单元测试「折叠动画路径不穿过桌面…」。 |
| F-14 | 功能 | REQ-11 | FUNC-07 断言 + 单元测试「重置在任意阶段取消折叠动画…」。 |
| F-15 | 功能 | REQ-12 | FUNC-08 断言 + 截图 09/10/11。 |
| F-16 | 功能 | REQ-13 | FUNC-09 断言。 |
| F-17 | 功能 | REQ-14 | VIS-01/FUNC-02/FUNC-03/FUNC-04/QUANT-05/FUNC-06/FUNC-07/FUNC-08 的 DOM/审计一致性断言。 |
| F-18 | 功能 | REQ-15 | FUNC-10 断言。 |
| F-19 | 功能 | REQ-17 | FUNC-10 断言 + 单元测试输入校验用例 + 截图 12_fallback_embedded。 |
| F-20 | 功能 | REQ-02、REQ-03、REQ-06、REQ-08、REQ-09、REQ-11、REQ-12 | clean_install_log.json 中 npm test 记录。 |
| F-21 | 功能 | REQ-01 | clean_install_log.json（含构建清单与 SHA-256 对照）。 |
| F-22 | 功能 | REQ-01、REQ-17 | clean_install_log.json + 最终 assertion_log.json / requests_log.json / console_log.json（对独立副本运行）。 |
| Q-01 | 定量 | REQ-03 | 默认预设实测 120.0000°（FUNC-02）；边界预设实测 120.0000°（FUNC-08）；单元测试精确等于 120。 |
| Q-02 | 定量 | REQ-03 | 单元测试网格目标扫描（x∈[-40,60], y∈[-10,80]，步长 5，两份预设）全部通过；FUNC-02/FUNC-08 下臂/上臂范围断言。 |
| Q-03 | 定量 | REQ-07 | FUNC-04 实测角度差 0、光斑差 0、面积差 0；单元测试同阈值通过。 |
| Q-04 | 定量 | REQ-06 | VIS-01、FUNC-02、QUANT-05（俯仰 −116°）、FUNC-08（边界预设）均由验收脚本内置独立几何实现交叉计算，实测误差 < 0.001 scene unit。 |
| Q-05 | 定量 | REQ-06、REQ-14 | FUNC-02、QUANT-05 断言实测误差 < 0.01 px。 |
| Q-06 | 定量 | REQ-04、REQ-06 | 单元测试「光斑中心等于光轴落点，外接椭圆满足光锥方程」与「水平桌面正下方照射时覆盖区为圆…」。 |
| Q-07 | 定量 | REQ-06、REQ-12 | FUNC-08 断言 + 单元测试「标准初态沿 X 裁切，边界初态沿 X、Z 裁切」。 |
| Q-08 | 定量 | REQ-08、REQ-09 | FUNC-06 实测恢复误差 0；单元测试对两份预设的 24 段路径采样均满足 y > 0（最低前缘点：默认 8.96 cm，边界 7.68 cm 之上采样路径中）。 |
| Q-09 | 定量 | REQ-11 | FUNC-07 断言全部通过。 |
| Q-10 | 定量 | REQ-13 | VIS-01 两档分辨率 layoutAudit 断言全部通过。 |

## 反向索引（验收用例 → 需求）

| 用例 | 标题 | 需求 |
| --- | --- | --- |
| TC-01 | 首帧、布局与初始读数（VIS-01） | REQ-01、REQ-13、REQ-14、REQ-16 |
| TC-02 | 拖拽越过上臂 120° 限位（FUNC-02） | REQ-02、REQ-03、REQ-05、REQ-06、REQ-14 |
| TC-03 | 重置后可达拖拽与命中测试（FUNC-03） | REQ-02、REQ-11、REQ-14 |
| TC-04 | 色温切换保留姿态与键盘触发（FUNC-04） | REQ-07、REQ-14、REQ-16 |
| TC-05 | 俯仰调节与光斑中心定量校验（QUANT-05） | REQ-06、REQ-10、REQ-14 |
| TC-06 | 折叠收起、折叠态约束与展开恢复（FUNC-06） | REQ-07、REQ-08、REQ-09、REQ-14 |
| TC-07 | 重置清理、监听器与幂等（FUNC-07） | REQ-11、REQ-14 |
| TC-08 | 边界预设入口与切回默认（FUNC-08） | REQ-03、REQ-06、REQ-12、REQ-14 |
| TC-09 | 窗口动态缩放坐标换算（FUNC-09） | REQ-13、REQ-14 |
| TC-10 | 异常回退与只读调试接口（FUNC-10） | REQ-15、REQ-17 |
| TC-11 | 全局离线、请求白名单与控制台零异常（GLOBAL-11） | REQ-01、REQ-17 |
| TC-12 | 单元测试（npm test） | REQ-02、REQ-03、REQ-04、REQ-05、REQ-06、REQ-07、REQ-08、REQ-09、REQ-10、REQ-11、REQ-12、REQ-17 |
| TC-13 | 干净安装与构建（npm ci && npm run build） | REQ-01 |
| TC-14 | dist 单独离线运行验收 | REQ-01、REQ-17 |

## 一致性自检

- 需求总数：17；全部需求均有 ≥1 项判据、≥1 个预设操作用例与 ≥1 个自动断言/检查项。
- 判据总数：42（视觉 10 / 功能 22 / 定量 10）；每条判据均至少关联 1 条需求并出现在追踪表中。
- 预设操作用例：14 个；编号与 `test_cases.md`、`test_cases.json` 与验收日志中的 `caseId` 对应（自动用例：VIS-01、FUNC-02..10、QUANT-05、GLOBAL-11）。
