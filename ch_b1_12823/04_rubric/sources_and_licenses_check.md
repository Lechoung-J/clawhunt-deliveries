# SOURCES_AND_LICENSES 核查表

> 核查对象：根目录 `SOURCES_AND_LICENSES.md` 与整包交付物。
> 核查方式：目录扫描、锁文件与安装树比对、许可证文件逐项核对、验收网络日志核对。

| # | 核查项 | 结果 | 证据 / 命令 |
| --- | --- | --- | --- |
| 1 | 四部分交付目录齐全且非空 | 通过 | `01_request/`（4 文件）、`02_inputs/`（5 文件）、`03_reference_solution/`（源码+脚本+测试+dist）、`04_rubric/`（判据/追踪/用例/证据/截图/许可/差异表） |
| 2 | 根目录 README / SOURCES_AND_LICENSES / MANIFEST | 通过 | 三个文件均存在；`MANIFEST.sha256.json` 覆盖除自身外全部交付文件 |
| 3 | 原创内容授权覆盖 AI 训练、评测与改写 | 通过 | `SOURCES_AND_LICENSES.md` 第 1 节明确授权委托方及平台用于训练、评测、改写加工与再分发 |
| 4 | 运行时依赖清单与锁文件一致 | 通过 | `package.json` 声明 `three@0.187.0`；`package-lock.json`（lockfileVersion 3）仅含 three、esbuild、playwright-core 与可选 `@esbuild/*`；`npm ls --all --json` 核对无额外传递依赖（见 `evidence/clean_install_log.json`） |
| 5 | 运行时依赖许可文本随包提供 | 通过 | `04_rubric/licenses/three.LICENSE.txt`（MIT，© 2010-2026 three.js authors）；`dist/THIRD_PARTY_NOTICES.txt` 同步附带；打包产物末尾保留 legal comments |
| 6 | 开发/构建/验收依赖许可文本随包提供 | 通过 | `esbuild.LICENSE.md`（MIT，© 2020 Evan Wallace）、`playwright-core.LICENSE.txt`（Apache-2.0，Microsoft）、`playwright-core.NOTICE.txt`（Puppeteer 衍生声明）、`@esbuild-darwin-arm64.LICENSE-NOTE.txt` |
| 7 | 间接依赖登记完整 | 通过 | `SOURCES_AND_LICENSES.md` §2.3 与 `package-lock.json` 对照；`@esbuild/*` 可选平台包统一登记为 esbuild MIT 官方二进制；无其他传递依赖 |
| 8 | `dist/` 不含开发期依赖代码或 node_modules | 通过 | `dist/` 仅含 `index.html`、`assets/app.js`、`assets/styles.css`、`data/*.json`、`serve.mjs`、`THIRD_PARTY_NOTICES.txt`、`BUILD_MANIFEST.json`；`serve.mjs` 仅用 Node 标准库 |
| 9 | 无外部图片/字体/模型/音频等第三方素材 | 通过 | 交付目录文件类型扫描仅含 JSON/SVG/HTML/CSS/JS/MD/TXT/PNG（截图）/许可证文本；渲染所需纹理全部由 Canvas 2D 代码确定性生成（选型垫网格、背景渐变） |
| 10 | 无外部联网请求与 CDN/字体/统计 | 通过 | `04_rubric/evidence/requests_log.json`：全部请求均为 `http://127.0.0.1:<port>/` 下静态资源，外部请求 0、被阻断外部尝试 0；`04_rubric/evidence/console_log.json` 为空 |
| 11 | 无真实品牌/商标/真实产品素材 | 通过 | 页面文案与 SVG 仅使用通用名称与虚构代号「FOLD-01」；`SOURCES_AND_LICENSES.md` §3 逐项记录 |
| 12 | 无真实生产数据、有效凭证、个人隐私 | 通过 | 输入数据及颈杆、叉架、灯罩均由参数生成，未引入外部模型；已将项目和交付目录改为相对标识，日志记录 Node/Chrome 版本与验收数值，无账号、密钥、邮箱或用户数据 |
| 13 | 交付目录不含 `node_modules`、`.git`、临时缓存 | 通过 | 交付前已清理 `03_reference_solution/node_modules`；交付目录无 `.git`、`.DS_Store`、临时文件或测试缓存；根 `MANIFEST.sha256.json` 覆盖全部交付文件（不含自身） |
| 14 | JSON Schema 的 `$schema` URL 不产生运行时请求 | 通过 | `02_inputs/schema.json` 为离线文档；页面运行时不读取该 URL。浏览器请求日志仅含 index/assets/data |
| 15 | 第三方许可证原文与上游一致 | 通过 | 从 `node_modules` 原始文件直接复制（three LICENSE、esbuild LICENSE.md、playwright-core LICENSE/NOTICE）；SHA-256 见 `sha256_selfcheck.json` |
| 16 | 与已有项目机制/文件不重复 | 通过 | `mechanism_diff.md` 与 `sha256_selfcheck.json`：全量文件 SHA-256 碰撞 0；机制/状态转移/输入结构/交互/失败条件逐项独立 |

## 结论

`SOURCES_AND_LICENSES.md` 覆盖全部交付内容与第三方依赖，许可文本齐全，授权范围明确覆盖 AI 模型训练、评测与改写加工；交付物无真实品牌、无外部素材、无隐私数据、无外部联网请求。核查通过。
