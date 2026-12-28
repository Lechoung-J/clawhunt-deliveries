# 折叠台灯选型台 · Folding Lamp Selector

> B1 Visual Coding 3D 场景 · 产品展示 · 困难
> 一句话：拖动双关节台灯的灯头，在机械限位内观察双臂联动与桌面光锥覆盖区的实时变化。

本目录是一道完整的可训练、可评测 3D 创意编程题目，包含四部分交付物、离线参考成品、自动化验收证据与合规清单。所有题面、数据、代码、程序化素材与截图均由团队独立原创制作；无真实品牌、无外部素材、无隐私/生产数据；原创内容授权用于 AI 模型训练、评测与改写加工（详见 `SOURCES_AND_LICENSES.md`）。

## 目录结构

```text
ch_b1_12823/
├── README.md                     本文件
├── SOURCES_AND_LICENSES.md       原创声明、授权范围、第三方依赖与素材来源
├── MANIFEST.sha256.json          整包文件大小与 SHA-256 清单（不含自身）
├── 01_request/                   原始委托与两轮演进需求（不泄露参考实现）
│   ├── 00_commission.md          虚构产品线 FOLD-01 的原始委托
│   ├── 01_round1_requirements.md 首轮核心动作 REQ-01…REQ-07
│   ├── 02_round2_evolution.md    保留/变更/新增与需求覆盖对照
│   └── 03_final_brief.md         最终确认稿 REQ-01…REQ-17 + 调试接口/测试钩子契约
├── 02_inputs/                    自制的可替换输入数据与说明
│   ├── default_lamp.json         默认输入（标准选型，桌面 124×72，杆长 26/24，暖白）
│   ├── boundary_lamp.json        边界测试输入（长臂、桌面 80×52、冷白、初始即裁切）
│   ├── schema.json               JSON Schema（draft 2020-12）
│   ├── README.md                 字段类型/单位/坐标约定/取值范围/样例/异常约定
│   └── schematic.svg             原创几何与坐标示意图
├── 03_reference_solution/        参考成品（Three.js 0.187.0 + WebGL2）
│   ├── src/                      模块化源码（运动学、状态机、渲染、2D 标注、入口与样式）
│   ├── scripts/                  build.js、serve.js、verify_headless.js
│   ├── test/kinematics.test.js   16 项 node:test 单元测试
│   ├── dist/                     预构建纯离线产物（含 serve.mjs 与 BUILD_MANIFEST.json）
│   ├── package.json / package-lock.json
│   └── README.md                 构建、运行、验收与代码结构说明
├── 04_rubric/                    评测端依据
│   ├── README.md                 索引与复核方法
│   ├── rubric.md / rubric.json   42 项二值判据（视觉 10 / 功能 22 / 定量 10）
│   ├── requirement_trace.md/.json REQ ↔ 输入 ↔ 实现 ↔ 用例 ↔ 判据 双向追踪
│   ├── test_cases.md/.json       TC-01…TC-14 预设操作序列、取样点、容差、失败示例
│   ├── evidence/                 assertion_log / requests_log / console_log / clean_install_log / build_input_hashes
│   ├── screenshots/              24 张双分辨率同机位状态截图（12 状态 × 2 分辨率）+ 索引
│   ├── licenses/                 three、esbuild、@esbuild、playwright-core 许可原文
│   ├── mechanism_diff.md         与 one-more-layer 的机制/结构差异表 + 关键模块 SHA-256
│   ├── sha256_selfcheck.json     全量文件摘要自查、碰撞检查（0）与通用依赖分类
│   └── sources_and_licenses_check.md
└── evidence_screenshots/         与 04_rubric/screenshots 同名的 24 张截图副本
```


## 快速体验（纯离线）

```bash
# 方式一：只使用预构建 dist，不安装任何依赖
cd 03_reference_solution/dist
node serve.mjs --port 8787          # 或 --port 0 自动选择端口
# 浏览器打开终端输出的 LAMP_SERVER_READY URL（默认 http://127.0.0.1:8787/）

# 方式二：从源码构建（需要 npm ci）
cd 03_reference_solution
npm ci
npm run build
npm run serve
npm test
```

页面右上角可切换两份输入预设：**标准选型**（`default_lamp`）与**边界测试**（`boundary_lamp`），无需修改源码。主视口直接拖拽灯头；右侧可切换暖白/冷白、调节灯头俯仰、折叠收起/展开与重置。下方侧视图与俯视图实时显示角度/覆盖区标注。

## 验收结果摘要

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| 干净目录 `npm ci && npm run build` | 退出码 0，重建 dist 与交付 dist 8/8 文件 SHA-256 完全一致 | `04_rubric/evidence/clean_install_log.json` |
| 单元测试 `npm test` | 16/16 通过 | `clean_install_log.json` |
| `dist/` 单独复制到空 `/tmp` 目录离线运行 | 通过；内置 `serve.mjs` 在回环地址提供，零外部请求 | `assertion_log.json`、`requests_log.json` |
| 无头 Chrome 双分辨率验收（1280×720、1440×900） | **208/208 断言通过**，21 个用例，24 张截图 | `04_rubric/evidence/assertion_log.json` |
| 上臂拖过 120° 限位 | 停在 `120.0000°`（容差 ±0.05°），限位反馈可见 | `assertion_log.json`（FUNC-02 / FUNC-08） |
| 色温切换保留姿态 | 角度差 0°、光斑中心差 0、面积差 0 | `assertion_log.json`（FUNC-04） |
| 俯视光斑中心 vs 独立光轴落点 | 差 `< 0.001` 场景单位（要求 `< 1`） | `assertion_log.json`（VIS-01 / FUNC-02 / QUANT-05 / FUNC-08） |
| 折叠/展开恢复 | 恢复姿态误差 0°，路径不穿桌，折叠态照明 0、覆盖隐藏 | `assertion_log.json`（FUNC-06） |
| 重置清理 | 动画/RAF/指针/定时器归零，监听器不增，重复拖拽幂等 | `assertion_log.json`（FUNC-07） |
| 控制台与异常 | 0 error、0 warning、0 pageerror、0 requestfailed | `console_log.json` |
| 与 one-more-layer 差异 | 全量文件 SHA-256 碰撞 0；机制/输入/状态/失败条件均独立 | `04_rubric/mechanism_diff.md`、`sha256_selfcheck.json` |

## 校验整包完整性

```bash
node -e '
const fs=require("fs"),crypto=require("crypto"),path=require("path");
const m=JSON.parse(fs.readFileSync("MANIFEST.sha256.json","utf8"));
let bad=0;
for(const f of m.files){
  const p=path.join(".",f.path);
  if(!fs.existsSync(p)){console.log("MISSING",f.path);bad++;continue;}
  const h=crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
  if(h!==f.sha256){console.log("MISMATCH",f.path);bad++;}
}
console.log(`checked ${m.files.length} files, mismatches=${bad}`);
process.exit(bad?1:0);
'
```

## 交付边界说明

- 本题只包含一件作品《折叠台灯选型台》；不包含平台上传、GitHub 推送、飞书外发或额外衍生题。
- 参考成品不依赖开发服务器、云服务、账号或在线素材；`dist/` 自包含全部资源与数据。
- 参考资料对比范围限于团队可核验的 `one-more-layer` 项目（`Coding/Projects/one-more-layer`），比较记录与摘要见 `04_rubric/mechanism_diff.md`。
