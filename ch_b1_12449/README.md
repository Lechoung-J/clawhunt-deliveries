# 黑胶唱盘几何声波生成器

B1 Visual Coding　·　音乐可视化　·　中等

按下播放，看唱臂落到唱片上。每一拍都在盘上写入 16 道由低频到高频排列的弧线，盘沿显示拍间起伏。切到「折线变拍」并停在第 276 帧，可以同时看见换拍、提速和高潮粒子。声音由本地振荡器合成，静音后仍能逐帧演示。

![折线变拍第 276 帧](04_rubric/screenshots/1280x720_12-peak.png)

## 立即体验

在本目录打开终端，运行以下命令。无需安装第三方软件包。浏览器打开终端打印的回环地址。按 Ctrl+C 关闭服务。

```sh
node 03_reference_solution/dist/serve.mjs --port 0
```

|操作|如何使用|
|---|---|
|播放、暂停|点击橙色按钮或按空格。第一次操作前不会出声|
|单步|暂停或待机时按右箭头。每次走 1/60 秒|
|重播、复位|重播立即从片头开始。R 或复位键清盘并停止，保留本次段落、配色和声音选择|
|换片与换色|点段名选择两份样本。点色片更换盘标和频谱，保留进度|
|导入、纠错|导入本地节拍 JSON。格式有误时页面提示原因，旧段落可继续播放|

## 四部分交付

|目录|入口和用途|
|---|---|
|[01_request](01_request/00_commission.md)|展厅原始委托、[第一轮](01_request/01_round1.md)和[第二轮](01_request/02_round2.md)，共 R01–R12。给出可观察行为和边界|
|[02_inputs](02_inputs/README.md)|两份节拍与能量表、配色、数据生成器、字段范围、坐标说明和[结构图](02_inputs/schematic.svg)|
|[03_reference_solution](03_reference_solution/README.md)|原生 SVG、Canvas、Web Audio 成品。含可独立带走的 dist、完整源码、构建脚本和验收工具|
|[04_rubric](04_rubric/README.md)|100 分二值清单、[追踪矩阵](04_rubric/requirement_trace.md)、用例、日志、机制对照和[双视口对照页](04_rubric/compare.html)|

`evidence_screenshots/` 另存 68 张原尺寸截图副本。`MANIFEST.sha256.json` 覆盖除自身以外的所有交付文件，逐项给出字节数和 SHA-256。完整授权见 [SOURCES_AND_LICENSES.md](SOURCES_AND_LICENSES.md)。原创内容可用于 AI 模型训练、评测及改写加工。

## 复跑与实测

```sh
cd 03_reference_solution
npm run audit:pack
npm ci && npm run build
npm test
node scripts/reproduce.mjs
```

最后一条命令自动建立空目录和新 npm 缓存，离线安装、重建、比对 dist、复制到独立目录、启动本地服务并验证两个全新 Chrome 配置。结果留在终端输出的临时目录。详细说明和 `CHROME_BIN` 选项见[运行手册](03_reference_solution/README.md)。

|门禁|实测结果|
|---|---|
|可复现安装|Node 26.12.1、npm 11.20.0，安装、构建和 25 项单元测试均退出 0。三份 dist 的 14 个文件逐一相同|
|双视口|1280×720 与 1440×900 各通过 97 条断言，共 194 条。两次浏览器会话和服务退出码为 0。外部请求、控制台消息、未捕获异常与请求失败均为 0|
|起转|F35 转速 0，F36 接触，F60 为 16.65，F84 为 33.3 RPM。截图独立反推 33.333 和 33.350 RPM，误差均小于 1%|
|换拍|F275、276、277 的两项计数均为 0、1、1。起始光环的有色角度数均为 0、360、0，F312 消退|
|恢复|待机与复位、初播 F1 与重播及复位再播 F1 的状态和各自 PNG 摘要一致。五类无效导入保留旧状态|

实测针对桌面 Chrome 的两个指定视口。无头验收检查 Web Audio 合成节点并关闭扬声器输出，未做音箱听感测评。页面时钟按整数帧运行，实时时钟的截图时刻受设备调度影响，精确比较采用手动时钟样本。
