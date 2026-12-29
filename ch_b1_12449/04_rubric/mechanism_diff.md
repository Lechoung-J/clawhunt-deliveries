# 原创机制自查

本题的核心是唱臂状态与 16 频段极坐标刻痕的确定性时间步映射。创作与控制方式对照如下。

|维度|本题|one-more-layer 的基础叠高玩法|ch_b1_12823 的台灯选型|
|---|---|---|---|
|用户目标|落针、读拍、逐帧看痕迹|选择落块时机并叠高|拖动灯头查看桌面覆盖|
|输入|节拍偏移、拍速、拍号、16 路包络、高潮标志|落块操作与移动方块相对位置|杆长、关节限位、桌面、灯头参数|
|关键计算|按帧积分角度，针尖方位映射到旋转盘面，能量映射到 16 个同心半径和弧长|相交部分保留、错位部分切除、连续完美奖励|双连杆运动学与光锥覆盖投影|
|时间与历史|固定 60 步每秒，保留最近八拍，用事件年龄计算脉冲|按落块结果递进层数与剩余宽度|根据拖动和姿态更新关节角、光斑与边界|
|可视层|顶视黑胶、金属唱臂、盘标、同心频谱、粒子与包络窗|移动层、切割与掉落反馈|三维台灯、桌面、侧视与俯视标注|
|异常与恢复|错误文件原子拒绝，复位保留偏好，重播首帧可对比|完全错开结束，点击重开|达到限位、裁切或复位姿态|
|关键量测|转速、高潮次数、像素角度、首帧摘要|重合宽度、连击、分数|关节角度、投影落点误差和覆盖范围|

## 比较范围

本次自查比对 42 个独立创作源文件。对照项目只用说明辨别业务机制，并做字节摘要比对。未复用其业务代码、渲染、数据或截图。

|项目|比较文件数|相同 SHA-256 数|依据|
|---|---:|---:|---|
|one-more-layer|39|0|本地工作树中 src、games、variants、test、scripts 下受版本控制文件的字节摘要|
|ch_b1_12823|106|0|对照交付包的公开文件清单字段，仅使用摘要，与 README 描述的产品机制对照|

[全量自查 JSON](sha256_selfcheck.json) 含各模块字节数与摘要。对照集合摘要取全部小写十六进制值，升序后逐行加 LF，再做一次 SHA-256。相同文件摘要可发现逐字节复用，不能单独证明创意独立性。上表另按输入、目标、状态、图形、边界和量测核对。成品中源码与 dist、截图与其镜像的有意重复，由根清单分别保留。

## 核心文件指纹

|路径|字节|SHA-256|
|---|---:|---|
|`03_reference_solution/scripts/build.mjs`|1463|`2900d4a39148df9afbedbc49b06445ac852334648f73350bf929f498c3a56dbd`|
|`03_reference_solution/scripts/check-pack.mjs`|3736|`fdb63f6bb88c0563a8f4a529a1cb8fc33f2c46b74f3266e6d86b673117556ab3`|
|`03_reference_solution/scripts/chrome.mjs`|6068|`351d017d60671bb42f89674119b482141e3afcbb71a5cd70f9a1ad72490dc9ad`|
|`03_reference_solution/scripts/pixels.mjs`|2183|`b7fd117301404ed7335031eaac83f955c574a3d76d955c6f34521769c6051837`|
|`03_reference_solution/scripts/reproduce.mjs`|3241|`6a6f83c9961a70db9e29a408ec04f9fa860e6cb9f6f636e2cc5f9a4978925979`|
|`03_reference_solution/scripts/serve.mjs`|1237|`3f8d8ae3e6a4f86112040eced8f11f6ad874c5b4039744211897df0aa151c14d`|
|`03_reference_solution/scripts/verify.mjs`|17486|`fab304832d97d36ca9ff2ac1fbd0c83ae5a0f5b9ae0abf7ecaacb48485161776`|
|`03_reference_solution/src/app.js`|3821|`cad1678d417a9aecc5683da995fba2dd6fd37e7ef1228a581438b46c55e7731f`|
|`03_reference_solution/src/arm.js`|3666|`3478fccbe8fbb946d5722ff872293a2f4ae6ce9bff89aac4bfc0f4967778cf58`|
|`03_reference_solution/src/audio.js`|1400|`51c32b769848c3cf69b62ecc049e016183c868aa2b293d2bcacf07d3ece1dfa5`|
|`03_reference_solution/src/grain.svg`|286|`6933fecf40fb694d722a8d4570ea2c6f4f401b96704a9e79bb17a766bf68629a`|
|`03_reference_solution/src/index.html`|4919|`2f95c5eae400f4758170df97b23b9119d3fa258c29aed2fbe63d1a15407eba3d`|
|`03_reference_solution/src/mark.svg`|371|`7816ae39723f2882f82cf0f9522f239f79afbfe66cc0c3f80098cb2298d43e3d`|
|`03_reference_solution/src/model.js`|3866|`e2e96f8cb02fd7615b095f02add167c57010b45fbd06598c6b9d86aa5c91737d`|
|`03_reference_solution/src/render.js`|8292|`a289cac194ce5cf388108c8b31772517d886edfc014593f7ebfc006d69261007`|
|`03_reference_solution/src/style.css`|11421|`7b1d534a02419bf949adeea2243edf5d673eac4ee6b936e43454912ee9842bed`|
|`03_reference_solution/test/transport.test.mjs`|4240|`73549bb82c1830dd53133eea9030cd60d2a112a13fbdd6051c861f32a23f3444`|
