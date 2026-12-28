# 机制与结构差异对照表（对照 own 项目 `one-more-layer`）

> 对照基准：团队已有《再来一层 / One More Layer》（`Coding/Projects/one-more-layer`，一个仓库内含叠高、Ballz、再贪一个、一坠到底、无尽下坠等休闲游戏）。
> 核查方式：机制/状态转移/输入结构逐项对照 + 全量文件 SHA-256 碰撞扫描（详见 `sha256_selfcheck.json`）。对照时排除依赖、版本库及 3 个自引用记录，交付侧 104 个文件，对照侧 131 个文件。相同摘要为 0。

## 一、题目机制对比

| 维度 | 本题《折叠台灯选型台》 | 对照基准《one-more-layer》系列 | 差异判定 |
| --- | --- | --- | --- |
| 题型与场景 | B1 Visual Coding 3D 场景 · 产品展示 · 困难：双关节限位约束灯头位姿，光锥与桌面相交生成覆盖区，用于产品选型/展示 | 休闲 H5 / 微信小游戏原型合集：叠高、弹球砖块、坠落连射、Three.js 旋转下坠（一坠到底/无尽下坠） | 题型与使用场景完全不同（产品选型工具 vs 娱乐游戏） |
| 难度来源 | 真实几何与交互复杂度：以 P3 为拖动目标的双关节限位求解和 P2→F→P3→A 坐标联动、倾斜圆锥-平面解析求交与矩形裁切、3D/2D 多视图同源状态、折叠路径上灯罩与灯臂、叉架、底座和桌面保持间隙、重置清理与离线可复现验收 | 游戏循环与手感：点击时机/切块宽度恢复、瞄准反弹、连杀兑现/受伤、旋转找缺口/层数/崩塌追赶 | 难度机制不同（几何约束与参数化展示 vs 游戏规则与关卡/物理循环） |
| 输入结构 | 外部 JSON 预设（`default_lamp.json` / `boundary_lamp.json`）+ JSON Schema + 字段说明 + SVG 示意：杆长、颈杆长度和偏角、分叉位置、发光面偏移、双铰链限位、折叠停靠姿态、光锥半角/柔边、桌面尺寸、色温配置；页面入口可切换并支持损坏回退 | 游戏常量/关卡参数内嵌于各游戏 engine（如叠高恢复宽度与速度、helix 层高/危险面/28 层通关、endless 追赶速度等），无外部数据预设与 Schema，也无参数切换入口 | 输入驱动 vs 代码常量；本题可由评测者切换输入数据集，已有项目无此结构 |
| 状态转移 | 确定性几何状态机：`open → folding → folded → unfolding → open` + 姿态 `(θ₁, θ₂, headTilt)` × 色温 × 输入预设；转移由拖拽 IK、滑杆输入、折叠缓动与重置驱动；无物理 tick、无随机、无分数 | 游戏回合/物理循环：时间步进、碰撞/反弹/消除、连杀计时、层数下坠、游戏结束/通关/最高分存档；存在随机（无尽层生成）与连续物理模拟 | 状态空间与转移函数完全不同；无共用状态机代码 |
| 交互目标 | 拖拽灯头观察双关节联动与机械限位，调节俯仰，切换暖白/冷白对比光色，折叠/展开，切换输入预设；目标是「看懂台灯姿态—覆盖区—限位关系」 | 点击/拖动/按键完成游戏目标（叠高得分、瞄准消砖、坠落射击、旋转下坠通关/生存、刷新最高分） | 交互目标不同（参数化观察与选型 vs 技巧性玩法得分） |
| 失败条件 | 验收失败：关节越限或越限后未停 120°、拖拽跳变、色温切换改变姿态、光斑中心与光轴落点差 ≥1 场景单位、折叠穿桌或恢复姿态不符、重置残留动画/监听器、双分辨率裁切、外部请求或控制台异常 | 游戏失败：错位完全切掉/叠高结束、球掉落/轮末、受伤断连/撤离失败、未找到缺口/塔堆满、无尽被崩塌追上 | 失败判定完全不同（几何/状态/离线合规断言 vs 游戏规则判负） |
| 视觉与输出 | Three.js WebGL2 三视图（透视主视口 + 侧视/俯视正交）+ 2D Canvas 标注叠加层 + DOM 读数卡片；照度光斑着色器、程序化台灯/选型垫 | Canvas 2D 绘制为主（叠高/Ballz/贪心）+ Three.js 圆柱塔场景（helix-drop/helix-endless，带单文件 HTML 内联构建）；游戏 HUD 与结算层 | 渲染结构不同：多相机产品展示 + 同源状态多视图标注 vs 单场景游戏相机/2D 画布游戏 |
| 代码组织 | 独立 ESM 模块：`kinematics.js` / `state.js` / `inputs.js` / `renderer.js` / `overlays.js` / `main.js`；esbuild 打包为 `dist/assets/app.js` + 独立数据与 `serve.mjs`；playwright-core 无头验收 + node:test 单元测试 | 各游戏独立 `engine.js`/`view.js`/`app.js`，单文件 HTML 构建（`scripts/build.js` 内联），`scripts/playtest-*.js` 逐一试玩脚本；无本题模块、数据结构或验收契约 | 目录/模块/测试结构独立；无共享业务逻辑文件 |

## 二、结论

- **机制不重合**：本题核心为「双关节限位约束灯头位姿 + 光锥与桌面相交生成覆盖区 + 多视图单一事实来源」，one-more-layer 各游戏均为玩法/关卡/物理循环，无任何一条共用业务规则。
- **结构不重合**：本题为模块化 ESM + 数据预设 + 三相机 3D 展示 + 独立静态服务器 + 无头断言脚本；one-more-layer 为游戏集合 + 单文件 HTML 构建 + 试玩脚本。
- **摘要不重合**：全量 SHA-256 碰撞为 0；通用的 `three`/`esbuild`/`playwright-core` 属于开源第三方依赖（版本登记见 `SOURCES_AND_LICENSES.md`），不构成题目机制复用。

## 三、关键模块 SHA-256（原创文件）

| 交付内相对路径 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `03_reference_solution/src/app/kinematics.js` | 21603 | `3fdd9870cdaeef26e701157159c7b19888db4e7fb01b86ea01c97c8066b05b61` |
| `03_reference_solution/src/app/state.js` | 9835 | `45e3b87a8a449b4e5bd161f88ba673576be1061401893505ba03956d494c8ebd` |
| `03_reference_solution/src/app/inputs.js` | 2185 | `f264096697e8ae7e94c42e4d9f15e04421c86f81c1b28acf624c59f51d48a6ff` |
| `03_reference_solution/src/app/renderer.js` | 40742 | `f7003abfe359bfb6d90c8521789ce8ae259d74e3481814117442002cd80bfc58` |
| `03_reference_solution/src/app/overlays.js` | 24648 | `a65fdd5b87832611f9ce775d6cc3f00eb139bbee671bc23a3e8d37767479ffe5` |
| `03_reference_solution/src/main.js` | 28990 | `53e1367a894f414657c7101c033ce35893b4016dc13acd35f2e53ddfd7a1d883` |
| `03_reference_solution/src/index.html` | 10283 | `2b68e37dea946f9f92b2a61a01d542fedc8c701fbaee0399aa579d1a77679ba3` |
| `03_reference_solution/src/styles.css` | 18158 | `661c22d1c9efa8deb6671dd2d5ab7156eb9b15caa990685f18f18c6b7dd87437` |
| `03_reference_solution/scripts/build.js` | 6958 | `ebbd0a85ed48cef21d99f6e4b391a599fe277ba3b53e1d0e9af81af8747aa2ea` |
| `03_reference_solution/scripts/serve.js` | 6356 | `361a86fdefd33b66c08bc963fa90735c358c5dccebb5f0dbe90fd8545e40c713` |
| `03_reference_solution/scripts/verify_headless.js` | 74881 | `31fe80b049fb0cd2b945c83f40e149ab72abf0698b73249bf2b0163069e550ef` |
| `03_reference_solution/test/kinematics.test.js` | 22934 | `c70837a8d309dfabedf35917ff742a8da4ea25e45b138848f83f525c741f859b` |
| `03_reference_solution/package.json` | 574 | `db77ef699db4b9973992b0189d03ac97711509b54e55ddba8f6fd6ea5f65d4e5` |
| `03_reference_solution/package-lock.json` | 15305 | `7b2e64b1e6818e5de78435401f1a94c5509f8e1e8bc0d143b1d10689e8be90b9` |
| `03_reference_solution/dist/assets/app.js` | 1339164 | `fd017359f8acf0dea516b9eef7e1447e0b212a10eb0d110a1ddc80bffb79ed42` |
| `03_reference_solution/dist/serve.mjs` | 6356 | `361a86fdefd33b66c08bc963fa90735c358c5dccebb5f0dbe90fd8545e40c713` |
| `03_reference_solution/dist/BUILD_MANIFEST.json` | 1605 | `1ace82d15bc0864a3e8d013aab5e750d2ab7181585b670d5f6bd6abb2c496d28` |
| `03_reference_solution/dist/assets/styles.css` | 18158 | `661c22d1c9efa8deb6671dd2d5ab7156eb9b15caa990685f18f18c6b7dd87437` |
| `03_reference_solution/dist/index.html` | 10283 | `2b68e37dea946f9f92b2a61a01d542fedc8c701fbaee0399aa579d1a77679ba3` |
| `03_reference_solution/dist/data/default_lamp.json` | 2043 | `e8022e2b747615c00ad9355bc6ede6b47095e4121e3e213876d246fb0ed0880e` |
| `03_reference_solution/dist/data/boundary_lamp.json` | 2103 | `abeead879c25ec589a8f21eb1fc1c9cae42bb382e498a66719b13eb1a0f2b4f5` |
| `02_inputs/default_lamp.json` | 2043 | `e8022e2b747615c00ad9355bc6ede6b47095e4121e3e213876d246fb0ed0880e` |
| `02_inputs/boundary_lamp.json` | 2103 | `abeead879c25ec589a8f21eb1fc1c9cae42bb382e498a66719b13eb1a0f2b4f5` |
| `02_inputs/schema.json` | 4835 | `a0c0dfb7f7b008c56b4cfafbdfce2929d45029d62b422525804a9c1c358f3e65` |
| `02_inputs/schematic.svg` | 10360 | `c7144b57ac51f85780f9222149d14940e0d588a0cf9fa7b96bbfd97448dbb936` |
| `01_request/03_final_brief.md` | 19988 | `5608c8204adc6431e10f240e4faab48354aa31df760c5bb66b2771e9f7325df3` |

> 其余原创文档、数据、验收日志与截图的 SHA-256 见 `sha256_selfcheck.json`（`originalFiles`）与根目录 `MANIFEST.sha256.json`。

## 四、对照基准关键模块 SHA-256（人工比对参考）

| 相对路径 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `one-more-layer/src/engine.js` | 3015 | `10d034206d020f4aff60cfdb325f45ef1f9df585ed0cbd5e8e16da0456a3ce0d` |
| `one-more-layer/src/app.js` | 10495 | `cfb089190c3ca3565f5c7ca5fee2b130a1f6ea9a08e1f1ace98f2f820b8ef0d2` |
| `one-more-layer/games/helix-drop/engine.js` | 5116 | `685b8095ddb1fc0eebf69262bf6565ccd8459389f21d848519529f042592478f` |
| `one-more-layer/games/helix-drop/view.js` | 11752 | `2a6a7e68ee6d4dbcf397d085c042fd59ab9cae86c34efd871e9ef5e1ec119c75` |
| `one-more-layer/games/helix-drop/app.js` | 10522 | `ba3bd0260327e83e4cffc81251131424ec1ebdd0f74c4de1b5a4e54f1b795d38` |
| `one-more-layer/games/helix-endless/engine.js` | 11932 | `ddf7af6e6428bc0fe7b15fd588965adceea8f003fc71ab313097fbd21f3359ff` |
| `one-more-layer/games/helix-endless/view.js` | 14752 | `a1a08fce39b72a758e7bd29de5c932ce18faeaebe65d0ef29666acd5533ce645` |
| `one-more-layer/games/ballz-lab/engine.js` | 7249 | `795b56e5bf670336b27e42ab5ca53b6a7b84130041bf3dd0ec6447204968c18f` |
| `one-more-layer/games/greed-dive/engine.js` | 8024 | `56c37e0e0322936f5f4992f48e3189d8a52713e932a0b5b9ab01b408f567c419` |

## 五、通用依赖（非原创，不在碰撞比对范围）

| 依赖 | 版本 | 来源 | 许可 | 作用域 |
| --- | --- | --- | --- | --- |
| three | 0.187.0 | npm registry / https://github.com/mrdoob/three.js | MIT | 运行时（打包进 dist/assets/app.js） |
| esbuild | 0.28.2 | npm registry / https://github.com/evanw/esbuild | MIT | 构建期（不随 dist 分发） |
| @esbuild/darwin-arm64 等可选平台二进制 | 0.28.2 | npm registry（esbuild 官方平台包） | MIT | 构建期（不随 dist 分发） |
| playwright-core | 1.65.1 | npm registry / https://github.com/microsoft/playwright | Apache-2.0 | 验收期（不随 dist 分发） |

> 通用依赖版本与 one-more-layer 的 `three@0.187.0` / `esbuild@0.28.2` / `playwright-core@1.65.1` 相同属于合理的技术栈复用；其打包产物（`dist/assets/app.js`）已与本题独创源码合并，哈希与 one-more-layer 产物不同。
