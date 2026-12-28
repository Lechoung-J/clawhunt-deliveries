# 来源与授权说明（SOURCES_AND_LICENSES）

## 1. 交付物原创声明

本交付物《本地离线工单归档台（Electron 多窗体状态竞态修复）》（任务 19510 / `ch_b5_19510`）中的以下内容均由 ClawHunt Studio 团队从零原创编写，未复制或改写任何第三方业务代码、未引入真实生产数据、个人隐私、有效凭证或未授权素材：

- 任务文档：`01_task/TASK.md`、`BUG_REPORT.md`、`REQUIREMENTS_TRACEABILITY.md`、`ACCEPTANCE.md`
- 初始 Electron 工程：`02_workspace_starter/src/`、`scripts/`、`docs/`、`tickets/`、`README.md`
- 种子数据与夹具：`data/schema.sql`、`data/seed-tickets.json`、`data/seed/tickets.seed.db`、`fixtures/tickets-500.json`（全部为虚构合成工单、虚构附件名、虚构 SHA-256 占位值，无真实人员姓名、无真实设备信息、无凭证）
- 参考解：`03_reference_solution/fix.patch`、`03_reference_solution/workspace/`
- 独立验证器：`04_verifier/verify.js`、`capture_evidence.js`、`cases/`、`lib/`、`anticheat/`
- 对比截图：`evidence_screenshots/`（由本项目 Electron 应用真实渲染并由验证器自动截取）

## 2. 授权范围

上述原创内容授权范围覆盖：AI 模型训练、评测基准构建与执行、二次改写与加工、内部研发复现与验收演示；交付平台可按其客户交付协议向买方交付单包 ZIP。素材与代码来源可追溯，全部为本项目原创或来自公开 npm 注册表的 MIT/BSD/Apache-2.0 等宽松许可依赖。

## 3. 运行时与依赖

- Node.js 内置模块：`node:sqlite`、`node:http`、`node:net`、`node:fs`、`node:path`、`node:crypto`、`node:zlib`、`node:child_process`、`node:os`、全局 `WebSocket` 等（Node.js 本身为 MIT 许可，SQLite 为 Public Domain）。验证器与辅助脚本不依赖任何额外 npm 包。
- Electron：`electron@41.0.0`（MIT 许可，来源 npmjs / GitHub Releases `electron/electron`），通过 `02_workspace_starter/package.json` 与 `package-lock.json` 锁定；其下载的二进制内附 Electron、Chromium（BSD-style 及第三方组件）与 Node.js（MIT）许可文件。
- 字体与图标：界面仅使用操作系统内置无衬线字体与纯 CSS 图形，不引入外部字体、图片或图标库；无外部 CDN 资源（页面 CSP 限制 `default-src 'self'`）。

## 4. 依赖逐项登记（对应 `02_workspace_starter/package-lock.json`）

以下为 `package-lock.json` 中全部 70 个 npm 依赖包（含直接依赖 `electron@41.0.0` 与其传递依赖），均为开发/运行时安装依赖（`devDependencies` 树），来源为 npm 官方注册表 `https://registry.npmjs.org/`，许可类型摘自各包 `package.json`：

| 包名 | 版本 | 许可 | 来源 |
| --- | --- | --- | --- |
| `@electron/get` | 2.0.3 | MIT | npmjs (https://registry.npmjs.org/@electron/get/-/get-2.0.3.tgz) |
| `@sindresorhus/is` | 4.6.0 | MIT | npmjs (https://registry.npmjs.org/@sindresorhus/is/-/is-4.6.0.tgz) |
| `@szmarczak/http-timer` | 4.0.6 | MIT | npmjs (https://registry.npmjs.org/@szmarczak/http-timer/-/http-timer-4.0.6.tgz) |
| `@types/cacheable-request` | 6.0.3 | MIT | npmjs (https://registry.npmjs.org/@types/cacheable-request/-/cacheable-request-6.0.3.tgz) |
| `@types/http-cache-semantics` | 4.2.0 | MIT | npmjs (https://registry.npmjs.org/@types/http-cache-semantics/-/http-cache-semantics-4.2.0.tgz) |
| `@types/keyv` | 3.1.4 | MIT | npmjs (https://registry.npmjs.org/@types/keyv/-/keyv-3.1.4.tgz) |
| `@types/node` | 24.19.5 | MIT | npmjs (https://registry.npmjs.org/@types/node/-/node-24.19.5.tgz) |
| `@types/responselike` | 1.0.3 | MIT | npmjs (https://registry.npmjs.org/@types/responselike/-/responselike-1.0.3.tgz) |
| `@types/yauzl` | 2.10.3 | MIT | npmjs (https://registry.npmjs.org/@types/yauzl/-/yauzl-2.10.3.tgz) |
| `boolean` | 3.2.0 | MIT | npmjs (https://registry.npmjs.org/boolean/-/boolean-3.2.0.tgz) |
| `buffer-crc32` | 0.2.13 | MIT | npmjs (https://registry.npmjs.org/buffer-crc32/-/buffer-crc32-0.2.13.tgz) |
| `cacheable-lookup` | 5.0.4 | MIT | npmjs (https://registry.npmjs.org/cacheable-lookup/-/cacheable-lookup-5.0.4.tgz) |
| `cacheable-request` | 7.0.4 | MIT | npmjs (https://registry.npmjs.org/cacheable-request/-/cacheable-request-7.0.4.tgz) |
| `clone-response` | 1.0.3 | MIT | npmjs (https://registry.npmjs.org/clone-response/-/clone-response-1.0.3.tgz) |
| `debug` | 4.4.3 | MIT | npmjs (https://registry.npmjs.org/debug/-/debug-4.4.3.tgz) |
| `decompress-response` | 6.0.0 | MIT | npmjs (https://registry.npmjs.org/decompress-response/-/decompress-response-6.0.0.tgz) |
| `defer-to-connect` | 2.0.1 | MIT | npmjs (https://registry.npmjs.org/defer-to-connect/-/defer-to-connect-2.0.1.tgz) |
| `define-data-property` | 1.1.4 | MIT | npmjs (https://registry.npmjs.org/define-data-property/-/define-data-property-1.1.4.tgz) |
| `define-properties` | 1.2.1 | MIT | npmjs (https://registry.npmjs.org/define-properties/-/define-properties-1.2.1.tgz) |
| `detect-node` | 2.1.0 | MIT | npmjs (https://registry.npmjs.org/detect-node/-/detect-node-2.1.0.tgz) |
| `electron` | 41.0.0 | MIT | npmjs (https://registry.npmjs.org/electron/-/electron-41.0.0.tgz) |
| `end-of-stream` | 1.4.5 | MIT | npmjs (https://registry.npmjs.org/end-of-stream/-/end-of-stream-1.4.5.tgz) |
| `env-paths` | 2.2.1 | MIT | npmjs (https://registry.npmjs.org/env-paths/-/env-paths-2.2.1.tgz) |
| `es-define-property` | 1.0.1 | MIT | npmjs (https://registry.npmjs.org/es-define-property/-/es-define-property-1.0.1.tgz) |
| `es-errors` | 1.3.0 | MIT | npmjs (https://registry.npmjs.org/es-errors/-/es-errors-1.3.0.tgz) |
| `es6-error` | 4.1.1 | MIT | npmjs (https://registry.npmjs.org/es6-error/-/es6-error-4.1.1.tgz) |
| `escape-string-regexp` | 4.0.0 | MIT | npmjs (https://registry.npmjs.org/escape-string-regexp/-/escape-string-regexp-4.0.0.tgz) |
| `extract-zip` | 2.0.1 | BSD-2-Clause | npmjs (https://registry.npmjs.org/extract-zip/-/extract-zip-2.0.1.tgz) |
| `fd-slicer` | 1.1.0 | MIT | npmjs (https://registry.npmjs.org/fd-slicer/-/fd-slicer-1.1.0.tgz) |
| `fs-extra` | 8.1.0 | MIT | npmjs (https://registry.npmjs.org/fs-extra/-/fs-extra-8.1.0.tgz) |
| `get-stream` | 5.2.0 | MIT | npmjs (https://registry.npmjs.org/get-stream/-/get-stream-5.2.0.tgz) |
| `global-agent` | 3.0.0 | BSD-3-Clause | npmjs (https://registry.npmjs.org/global-agent/-/global-agent-3.0.0.tgz) |
| `globalthis` | 1.0.4 | MIT | npmjs (https://registry.npmjs.org/globalthis/-/globalthis-1.0.4.tgz) |
| `gopd` | 1.2.0 | MIT | npmjs (https://registry.npmjs.org/gopd/-/gopd-1.2.0.tgz) |
| `got` | 11.8.6 | MIT | npmjs (https://registry.npmjs.org/got/-/got-11.8.6.tgz) |
| `graceful-fs` | 4.2.12 | BlueOak-1.0.0 | npmjs (https://registry.npmjs.org/graceful-fs/-/graceful-fs-4.2.12.tgz) |
| `has-property-descriptors` | 1.0.2 | MIT | npmjs (https://registry.npmjs.org/has-property-descriptors/-/has-property-descriptors-1.0.2.tgz) |
| `http-cache-semantics` | 4.3.0 | BSD-2-Clause | npmjs (https://registry.npmjs.org/http-cache-semantics/-/http-cache-semantics-4.3.0.tgz) |
| `http2-wrapper` | 1.0.3 | MIT | npmjs (https://registry.npmjs.org/http2-wrapper/-/http2-wrapper-1.0.3.tgz) |
| `json-buffer` | 3.0.1 | MIT | npmjs (https://registry.npmjs.org/json-buffer/-/json-buffer-3.0.1.tgz) |
| `json-stringify-safe` | 5.0.1 | ISC | npmjs (https://registry.npmjs.org/json-stringify-safe/-/json-stringify-safe-5.0.1.tgz) |
| `jsonfile` | 4.0.0 | MIT | npmjs (https://registry.npmjs.org/jsonfile/-/jsonfile-4.0.0.tgz) |
| `keyv` | 4.5.4 | MIT | npmjs (https://registry.npmjs.org/keyv/-/keyv-4.5.4.tgz) |
| `lowercase-keys` | 2.0.0 | MIT | npmjs (https://registry.npmjs.org/lowercase-keys/-/lowercase-keys-2.0.0.tgz) |
| `matcher` | 3.0.0 | MIT | npmjs (https://registry.npmjs.org/matcher/-/matcher-3.0.0.tgz) |
| `mimic-response` | 1.0.1 | MIT | npmjs (https://registry.npmjs.org/mimic-response/-/mimic-response-1.0.1.tgz) |
| `mimic-response` | 3.1.0 | MIT | npmjs (https://registry.npmjs.org/mimic-response/-/mimic-response-3.1.0.tgz) |
| `ms` | 2.1.3 | MIT | npmjs (https://registry.npmjs.org/ms/-/ms-2.1.3.tgz) |
| `normalize-url` | 6.1.0 | MIT | npmjs (https://registry.npmjs.org/normalize-url/-/normalize-url-6.1.0.tgz) |
| `object-keys` | 1.1.1 | MIT | npmjs (https://registry.npmjs.org/object-keys/-/object-keys-1.1.1.tgz) |
| `once` | 1.4.0 | ISC | npmjs (https://registry.npmjs.org/once/-/once-1.4.0.tgz) |
| `p-cancelable` | 2.1.1 | MIT | npmjs (https://registry.npmjs.org/p-cancelable/-/p-cancelable-2.1.1.tgz) |
| `pend` | 1.2.0 | MIT | npmjs (https://registry.npmjs.org/pend/-/pend-1.2.0.tgz) |
| `progress` | 2.0.3 | MIT | npmjs (https://registry.npmjs.org/progress/-/progress-2.0.3.tgz) |
| `pump` | 3.0.4 | MIT | npmjs (https://registry.npmjs.org/pump/-/pump-3.0.4.tgz) |
| `quick-lru` | 5.1.1 | MIT | npmjs (https://registry.npmjs.org/quick-lru/-/quick-lru-5.1.1.tgz) |
| `resolve-alpn` | 1.2.1 | MIT | npmjs (https://registry.npmjs.org/resolve-alpn/-/resolve-alpn-1.2.1.tgz) |
| `responselike` | 2.0.1 | MIT | npmjs (https://registry.npmjs.org/responselike/-/responselike-2.0.1.tgz) |
| `roarr` | 2.15.4 | BSD-3-Clause | npmjs (https://registry.npmjs.org/roarr/-/roarr-2.15.4.tgz) |
| `semver` | 6.3.2 | ISC | npmjs (https://registry.npmjs.org/semver/-/semver-6.3.2.tgz) |
| `semver` | 7.8.6 | ISC | npmjs (https://registry.npmjs.org/semver/-/semver-7.8.6.tgz) |
| `semver-compare` | 1.0.0 | MIT | npmjs (https://registry.npmjs.org/semver-compare/-/semver-compare-1.0.0.tgz) |
| `serialize-error` | 7.0.1 | MIT | npmjs (https://registry.npmjs.org/serialize-error/-/serialize-error-7.0.1.tgz) |
| `sprintf-js` | 1.1.3 | BSD-3-Clause | npmjs (https://registry.npmjs.org/sprintf-js/-/sprintf-js-1.1.3.tgz) |
| `sumchecker` | 3.0.1 | Apache-2.0 | npmjs (https://registry.npmjs.org/sumchecker/-/sumchecker-3.0.1.tgz) |
| `type-fest` | 0.13.1 | (MIT OR CC0-1.0) | npmjs (https://registry.npmjs.org/type-fest/-/type-fest-0.13.1.tgz) |
| `undici-types` | 7.24.6 | MIT | npmjs (https://registry.npmjs.org/undici-types/-/undici-types-7.24.6.tgz) |
| `universalify` | 0.1.2 | MIT | npmjs (https://registry.npmjs.org/universalify/-/universalify-0.1.2.tgz) |
| `wrappy` | 1.0.2 | ISC | npmjs (https://registry.npmjs.org/wrappy/-/wrappy-1.0.2.tgz) |
| `yauzl` | 2.10.0 | MIT | npmjs (https://registry.npmjs.org/yauzl/-/yauzl-2.10.0.tgz) |

> 说明：`BlueOak-1.0.0`（`graceful-fs`）为宽松模型许可；`(MIT OR CC0-1.0)`（`type-fest`）可任选其一；表中所有传递依赖均为 MIT / BSD-2-Clause / BSD-3-Clause / ISC / Apache-2.0 / BlueOak-1.0.0 / CC0-1.0 等宽松许可，无 GPL/AGPL/SSPL 等强传染性许可。
>
> 校验方式：`cd 02_workspace_starter && npm ci` 将按 `package-lock.json` 完整还原 70 个依赖包；交付包不内嵌 `node_modules` 以控制体积并确保干净目录可复现。
