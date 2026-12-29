# 双向追踪矩阵

需求文件相对 `01_request`，数据相对 `02_inputs`，模块相对 `03_reference_solution`。反查时可从判据的 requests 或用例的 criteria 回到相应行，JSON 内为完整包内路径。

|需求|原文|输入字段与文件|模块|用例|判据|
|---|---|---|---|---|---|
|R01 展台|`00_commission.md`|离线入口与默认设置 · `sunset.json`、`palettes.json`|`src/index.html`、`src/style.css`、`scripts/serve.mjs`、`scripts/build.mjs`、`scripts/reproduce.mjs`、`scripts/check-pack.mjs`、`scripts/verify.mjs`|T01 T07 T09 T10|V01 E01 E02 E04|
|R02 唱盘辨识|`00_commission.md`|盘心与针尖 · `schematic.svg`、`palettes.json`|`src/arm.js`、`src/render.js`、`src/mark.svg`、`src/grain.svg`、`scripts/verify.mjs`|T01 T02 T10|V01 V02 E04|
|R03 落针|`01_round1.md`|offset 和 RPM · `README.md`、`sunset.json`|`src/model.js`、`src/arm.js`、`scripts/pixels.mjs`、`scripts/verify.mjs`|T01 T02 T03 T05 T09|V02 F01 Q01 E03|
|R04 刻痕|`01_round1.md`|energy[0…15] · `sunset.json`、`crossing.json`、`schematic.svg`|`src/model.js`、`src/render.js`、`scripts/pixels.mjs`、`scripts/verify.mjs`|T02 T03 T05 T09|V03 F01 Q01 E03|
|R05 节拍与高潮|`01_round1.md`、`02_round2.md`|bpm、meter、peak · `crossing.json`、`sunset.json`|`src/model.js`、`src/render.js`、`src/app.js`、`scripts/verify.mjs`|T02 T03 T05 T08 T09|V04 F05 Q02 E03|
|R06 步进|`01_round1.md`|60 帧每秒 · `README.md`|`src/app.js`、`src/model.js`、`scripts/verify.mjs`|T02 T03 T05 T09|V04 F02 E03|
|R07 恢复|`01_round1.md`、`02_round2.md`|总时长和偏好 · `crossing.json`、`palettes.json`|`src/app.js`、`src/model.js`、`test/transport.test.mjs`、`scripts/verify.mjs`|T04 T06 T08 T09|F03 F06 Q03|
|R08 声音与键盘|`01_round1.md`|bpm、energy、peak · `sunset.json`、`crossing.json`|`src/audio.js`、`src/app.js`、`src/index.html`、`scripts/chrome.mjs`、`scripts/verify.mjs`|T01 T06 T09 T10|F04 E02 E04|
|R09 切片|`02_round2.md`|title、beats · `sunset.json`、`crossing.json`|`src/app.js`、`src/render.js`、`scripts/verify.mjs`|T05 T06 T08 T09|V05 F05|
|R10 颜色|`02_round2.md`|id、name、ink、light、paper · `palettes.json`|`src/render.js`、`src/style.css`、`src/app.js`、`scripts/verify.mjs`|T05 T06 T08 T09|V05 F06|
|R11 导入|`02_round2.md`|title、beats · `sunset.json`、`README.md`|`src/app.js`、`src/model.js`、`scripts/verify.mjs`|T01 T07 T08 T10|F07 E01|
|R12 错误保护|`02_round2.md`|offset、energy、文件字节数 · `README.md`、`crossing.json`|`src/model.js`、`src/app.js`、`test/transport.test.mjs`、`scripts/verify.mjs`|T07|F08|
