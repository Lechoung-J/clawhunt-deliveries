# 来源与许可说明（SOURCES_AND_LICENSES）

## 1. 项目原创内容与授权

本题《本地片段剪贴板管理器（Electron 快捷键与持久化索引修复）》的以下内容均由交付团队
（ClawHunt Studio）工程师为任务 #19506 从零原创构建，未复制任何第三方项目代码或素材：

- `02_workspace_starter/` 与 `03_reference_solution/workspace/` 的业务代码、脚本与样式；
- `04_verifier/` 的独立验证套件与截图脚本；
- `01_task/`、根目录文档、`VERIFICATION_REPORT.md`；
- `fixtures/seed-entries.json` 的 20 条种子历史条目（12 条通用开发备忘文本 + 8 条图片片段说明）；
- `fixtures/seed-thumbnails/*.png` 的 8 张缩略图（由 `scripts/generate-fixtures.js` 使用纯 Node zlib
  与手写 PNG 编码原生成，无外部图片素材、无字体/图标库）；
- `fixtures/simulated-clipboard-stream.json` 的模拟剪贴板事件流（含原创 32×20 PNG 字节）；
- `evidence_screenshots/*.png` 的渲染截图（由本机 Google Chrome 无头模式渲染本项目页面生成）。

**合规声明**：上述内容不含真实生产数据、真实剪贴板/浏览历史、个人隐私、邮箱/手机号、有效凭证、
密钥、Cookie 或无权对外交付的第三方内容。所有文本、ID、时间戳、缩略图均为合成数据。

**授权范围**：交付物中的原创代码与素材以 MIT License 授权，并授权需求方用于 AI 模型训练、评测、
改写加工及平台交付验收；交付团队保证拥有相应权利。

## 2. 依赖清单（与 `package-lock.json` 一致）

- 初始工作区与参考解工作区的 `package.json` 仅包含一个开发依赖 `electron@45.7.0`；
  主进程核心模块、渲染端与验证套件**运行时零第三方依赖**，只使用 Node.js 内置模块。
- `04_verifier` 无任何 dependencies/devDependencies，`package-lock.json` 为空依赖锁文件。
- 以下版本与 `02_workspace_starter/package-lock.json`、`03_reference_solution/workspace/package-lock.json`、
  `04_verifier/package-lock.json` 中记录的 resolved/integrity 一致。安装后各包的 LICENSE 文件位于
  `node_modules/<包名>/LICENSE`（交付包不包含 `node_modules/`，由 `npm ci` 按锁文件还原）。

| 包名 | 版本 | 许可证 | 来源（npm registry） | 用途 |
| --- | --- | --- | --- | --- |
| `electron` | 45.7.0 | MIT | https://registry.npmjs.org/electron/-/electron-45.7.0.tgz | 桌面端运行时（主进程/预加载/渲染窗口） |
| `@electron/get` | 5.1.1 | MIT | https://registry.npmjs.org/@electron/get/-/get-5.1.1.tgz | Electron 安装脚本下载/校验运行时（electron 依赖） |
| `@electron-internal/extract-zip` | 1.0.11 | MIT | https://registry.npmjs.org/@electron-internal/extract-zip/-/extract-zip-1.0.11.tgz | 解压 Electron 运行时压缩包（electron 依赖） |
| `@types/node` | 24.19.5 | MIT | https://registry.npmjs.org/@types/node/-/node-24.19.5.tgz | Electron 包自带的类型声明依赖 |
| `debug` | 4.4.3 | MIT | https://registry.npmjs.org/debug/-/debug-4.4.3.tgz | 安装期调试日志（@electron/get 依赖） |
| `env-paths` | 3.0.0 | MIT | https://registry.npmjs.org/env-paths/-/env-paths-3.0.0.tgz | 安装期缓存目录定位（@electron/get 依赖） |
| `graceful-fs` | 4.2.12 | BlueOak-1.0.0 | https://registry.npmjs.org/graceful-fs/-/graceful-fs-4.2.12.tgz | 文件系统兼容封装（安装期依赖） |
| `ms` | 2.1.3 | MIT | https://registry.npmjs.org/ms/-/ms-2.1.3.tgz | 时间格式化（debug 依赖） |
| `progress` | 2.0.3 | MIT | https://registry.npmjs.org/progress/-/progress-2.0.3.tgz | 下载进度显示（安装期依赖） |
| `semver` | 7.8.6 | ISC | https://registry.npmjs.org/semver/-/semver-7.8.6.tgz | 版本范围解析（安装期依赖） |
| `sumchecker` | 3.0.1 | Apache-2.0 | https://registry.npmjs.org/sumchecker/-/sumchecker-3.0.1.tgz | 校验下载校验和（@electron/get 依赖） |
| `undici` | 7.30.5 | MIT | https://registry.npmjs.org/undici/-/undici-7.30.5.tgz | 安装期 HTTP 客户端（@electron/get 依赖） |
| `undici-types` | 7.24.6 | MIT | https://registry.npmjs.org/undici-types/-/undici-types-7.24.6.tgz | undici 类型声明（安装期依赖） |

许可证说明：以上均为 OSI 认可/宽松许可（MIT、Apache-2.0、ISC、BlueOak-1.0.0），允许商用、修改与再分发；
其中 `electron` 运行时自身还包含 Chromium/Node 等第三方开源组件，其许可清单随 Electron 分发包提供
（`node_modules/electron/dist/LICENSES.chromium.html`）。本题交付物不修改、不静态链接这些组件，
仅通过 npm 锁文件声明开发依赖。

## 3. 运行环境与外部资源

- 未使用外部网络服务、云端 API、数据库账号、商业字体或付费素材。
- 验证环境：macOS arm64、Node v26.12.1、npm 11.20.0、Electron 45.7.0（Node 24.23.0）、
  Google Chrome 159（仅用于证据截图；验证套件本身不依赖 Chrome）。
- 评测机 Linux 无头环境运行 `04_verifier` 的 `npm test` 无需 Electron、Chrome 或图形会话；
  核心模块仅依赖 Node 内置模块（`node:fs`、`node:path`、`node:crypto`、`node:zlib`、`node:os`）。

## 4. 来源可追溯性

- 需求来源：任务号 #19506 标书 `bid/SUBMISSION.request.json` 与 `ASSIGNED_PROBLEM.json`（本地留档，不随包分发）。
- 代码、夹具、截图、验证日志生成时间与校验值见 `MANIFEST.sha256.json` 与 `VERIFICATION_REPORT.md`。
- 复现方式：在干净目录执行 `npm ci` 即可按锁文件还原全部依赖；夹具可由
  `node scripts/generate-fixtures.js` 确定性重新生成。
