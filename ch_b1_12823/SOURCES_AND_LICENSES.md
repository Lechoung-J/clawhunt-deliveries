# 来源与授权说明（SOURCES_AND_LICENSES）

本文档覆盖《折叠台灯选型台》整包交付物（`01_request/`、`02_inputs/`、`03_reference_solution/`、`04_rubric/` 及根目录文件）的素材、数据、代码与第三方依赖来源及授权。

## 1. 原创声明与授权范围

除下文列出的开源运行时/开发期依赖外，本项目以下内容均由本团队独立原创制作，不含任何真实生产数据、真实品牌标识、有效凭证、个人隐私或无权对外交付的第三方内容：

| 类别 | 内容 | 本地路径 | 来源 |
| --- | --- | --- | --- |
| 题面与需求文档 | 原始委托、两轮需求、最终确认稿与变更记录 | `01_request/` | 团队原创（脱敏虚构委托，产品线代号 FOLD-01，无真实品牌） |
| 输入数据 | 杆长、关节限位、折叠姿态、光锥锥角、桌面尺寸、色温配置、JSON Schema、字段说明与 SVG 示意图 | `02_inputs/` | 团队原创、手工编写与手工绘制 |
| 业务代码与视觉 | 运动学、状态机、Three.js 场景与程序化台灯/桌面、照度光斑着色器、2D 标注叠加层、UI 样式、构建/服务/验收脚本、单元测试 | `03_reference_solution/src/`、`scripts/`、`test/` | 团队原创（仅引入下表开源依赖） |
| 程序化素材 | 选型垫网格纹理、背景渐变、台灯几何、色温样板、电源线等 | 运行时由 `src/app/renderer.js` 代码生成 | 团队原创，无外部图片/字体/模型 |
| 验收依据与截图 | Rubric、需求追踪表、预设操作序列、验收日志与无头 Chrome 截图 | `04_rubric/`、`evidence_screenshots/` | 团队原创生成 |
| 离线构建产物 | `dist/`（打包了原创代码与 three.js） | `03_reference_solution/dist/` | 由 `scripts/build.js` 构建生成 |

**授权**：上述原创内容授权委托方及平台用于 AI 模型训练、评测、改写加工与再分发；无需额外署名（保留本说明与第三方许可文本即可）。原创内容不附带任何真实商标、肖像或第三方版权素材；页面内所有品牌词均为通用描述（「折叠台灯选型台」「FOLD-01」为虚构代号）。

## 2. 第三方软件依赖清单

依赖版本以 `03_reference_solution/package-lock.json`（lockfileVersion 3）为准。`npm ls --all` 核对结果：`three@0.187.0`、`esbuild@0.28.2`（含可选平台二进制 `@esbuild/darwin-arm64@0.28.2` 等）、`playwright-core@1.65.1`，无其他传递依赖。

### 2.1 随 `dist/` 分发的运行时依赖

| 包名 | 版本 | 来源 | 用途 | 许可证 | 本地许可文本 | 须保留声明 |
| --- | --- | --- | --- | --- | --- | --- |
| `three` | `0.187.0` | npm registry：https://registry.npmjs.org/three/-/three-0.187.0.tgz；上游 https://github.com/mrdoob/three.js | WebGL2 3D 渲染（场景、相机、材质、几何、灯光） | MIT（Copyright © 2010-2026 three.js authors） | `04_rubric/licenses/three.LICENSE.txt`；`03_reference_solution/dist/THIRD_PARTY_NOTICES.txt`；打包产物 `dist/assets/app.js` 末尾保留 legal comments | 保留 MIT 版权声明与许可文本 |

### 2.2 仅在开发 / 构建 / 验收阶段使用的依赖（不随 `dist/` 分发）

| 包名 | 版本 | 来源 | 用途 | 许可证 | 本地许可文本 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| `esbuild` | `0.28.2` | npm registry：https://registry.npmjs.org/esbuild/-/esbuild-0.28.2.tgz；上游 https://github.com/evanw/esbuild | 构建时打包 ESM 产物 | MIT（Copyright (c) 2020 Evan Wallace） | `04_rubric/licenses/esbuild.LICENSE.md` | 仅 `npm run build` 使用，产物中不含 esbuild 代码 |
| `@esbuild/darwin-arm64` 及其他可选 `@esbuild/*` 平台二进制 | `0.28.2` | npm registry（package-lock.json 列出全部可选平台包，实际仅安装当前平台包） | esbuild 的平台二进制 | MIT（包元数据声明；归属 esbuild，Copyright (c) 2020 Evan Wallace） | `04_rubric/licenses/@esbuild-darwin-arm64.LICENSE-NOTE.txt`、`esbuild.LICENSE.md` | 仅构建期使用，不随 `dist/` 分发 |
| `playwright-core` | `1.65.1` | npm registry：https://registry.npmjs.org/playwright-core/-/playwright-core-1.65.1.tgz；上游 https://github.com/microsoft/playwright | 无头 Chrome 自动化验收脚本驱动 | Apache-2.0（Copyright (c) Microsoft Corporation；NOTICE 含 Puppeteer 衍生声明） | `04_rubric/licenses/playwright-core.LICENSE.txt`、`04_rubric/licenses/playwright-core.NOTICE.txt` | 仅验收脚本使用，不随 `dist/` 分发 |

### 2.3 间接依赖核对

- `package-lock.json` 中除上述包与 `@esbuild/*` 可选平台二进制外无其他条目（`npm ls --all --json` 已核对）。
- 验收使用本机已安装的 Google Chrome（`/Applications/Google Chrome.app`），不随包分发浏览器二进制，不增加许可义务。
- 本地开发运行环境：Node.js v26.12.1、npm 11.20.0、macOS（Apple Silicon）；均不随包分发。

## 3. 素材来源核查

| 检查项 | 结果 |
| --- | --- |
| 是否存在外部图片、视频、字体、模型或音频文件 | 否（`find` 核对交付目录仅含 JSON/SVG/HTML/CSS/JS/MD/TXT/PNG 截图/许可证文本；运行时无外部 URL 请求） |
| 是否存在 CDN、在线字体、远程 API 或第三方统计 | 否（`04_rubric/evidence/requests_log.json` 记录全部请求均为 `http://127.0.0.1:<port>/` 下静态文件） |
| SVG 示意图与 favicon | `02_inputs/schematic.svg` 手工绘制；`index.html` 中 favicon 为内联 `data:image/svg+xml`，均原创 |
| 截图 | 全部由 `03_reference_solution/scripts/verify_headless.js` 在本机无头 Chrome 中对原创成品实时截取 |
| 真实品牌/商标 | 无。页面标题、产品名、代号均为虚构通用名称；three.js 版权声明仅在 about/许可文本与打包 legal comments 中出现 |
| 个人信息/生产数据/凭证 | 无。输入数据为团队自制参数，日志仅含本机路径、浏览器版本与验收数值 |

## 4. 许可证文本索引

| 文件 | 覆盖组件 |
| --- | --- |
| `04_rubric/licenses/three.LICENSE.txt` | three@0.187.0（MIT） |
| `04_rubric/licenses/esbuild.LICENSE.md` | esbuild@0.28.2（MIT） |
| `04_rubric/licenses/@esbuild-darwin-arm64.LICENSE-NOTE.txt` | @esbuild/* 可选平台二进制（MIT，归属 esbuild） |
| `04_rubric/licenses/playwright-core.LICENSE.txt` | playwright-core@1.65.1（Apache-2.0） |
| `04_rubric/licenses/playwright-core.NOTICE.txt` | playwright-core NOTICE（Puppeteer 衍生声明） |
| `03_reference_solution/dist/THIRD_PARTY_NOTICES.txt` | 随 dist 分发的 three.js 版权与许可文本 |

## 5. 合规复核记录

- 核对 `package-lock.json` 与 `node_modules` 实际安装树一致（`npm ci` 干净安装验证日志见 `04_rubric/evidence/clean_install_log.json`）。
- 核对 `dist/` 中不包含 `esbuild` / `playwright-core` 代码或 `node_modules` 目录；`dist/BUILD_MANIFEST.json` 列出全部产物文件与哈希。
- 核对交付目录不含 `node_modules`、`.git`、临时文件或测试缓存。
- 详细核查表见 `04_rubric/sources_and_licenses_check.md`。
