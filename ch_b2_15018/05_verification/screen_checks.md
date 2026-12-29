# 窗口画面与状态核对

本轮使用真实图形窗口，Godot GL Compatibility 在窗口渲染后导出自身视口，分辨率 1152 × 720。图中没有桌面、其他程序或个人资料。`window_capture.log` 留存 13 次 PNG 保存结果。`run_all.log` 来自另一个无头进程。两条路径使用相同的按键表，窗口脚本还用鼠标点选两张配方卡。

| 图片 | 采样条件 | 界面核对值 | 事后比对 |
| --- | --- | --- | --- |
| [01_open](screenshots/01_open.png) | 新场景 | 现金 96，口碑 70，净利 0，两炉冷却 | 初始帧及 C3.RESET |
| [02_cold](screenshots/02_cold.png) | 第一夜 01，点 A 可颂、B 吐司 | 两炉预热剩 1、3 步 | C1 D1/01 |
| [03_change](screenshots/03_change.png) | 第一夜 08 按 FMWD，走到 10 | A 烘焙 4 步，B 预热 1 步 | C1 D1/10 |
| [04_expired](screenshots/04_expired.png) | 第一夜空等至 36 | 黄油报废 5，处理费 5，现金 69，粉结转 12 | C2 expiry on close |
| [05_blocked](screenshots/05_blocked.png) | 第二夜 00，按 Q | 提示差 2 份黄油，现金 69 | C2 no use after expiry |
| [06_fifo](screenshots/06_fifo.png) | 继上，按 FMQT | 粉 10 份至第二夜、6 份至第三夜，黄油 2 份 | C2 lot balances |
| [07_peak](screenshots/07_peak.png) | P1、P2 后第三夜空等至 15 | 八人排队，口碑 75，现金 206 | C3.PEAK D3/15 |
| [08_left](screenshots/08_left.png) | 再走一步 | 等餐 0，8 位离店，每位扣 5，口碑 35，现金 206 | C3.PEAK D3/16 |
| [09_statement](screenshots/09_statement.png) | P1 日结 | 现金 169，净利 73，口碑 90 | C3.WIN D1/36 |
| [10_win](screenshots/10_win.png) | P1 至 P3 走完 | 弹窗获胜，现金 252，净利 156，口碑 95 | C3.WIN D3/36 |
| [11_reset](screenshots/11_reset.png) | 获胜后 RRR | 与 01_open 文件内容逐字节相同 | status.log、C3.RESET |
| [12_broke](screenshots/12_broke.png) | 空买八包黄油，空等至 36 | 弹窗破产，黄油报废 37，现金 −59 | C3.LOSS bankruptcy |
| [13_loss](screenshots/13_loss.png) | 第三夜省略 20、22 步操作 | 未达标，净利 108，口碑 65 | C3.LOSS late |

**核对方式**　开局、高峰、换温和取胜画面通过缩小的 JPEG 预览检查构图。离线 Tesseract 5.5.3 从截图识别数字和提示，整图误读的炉温、分批数量及口碑使用局部裁切复核。OCR 仅辅助核对所列字段，不用于自动打分或识别未显示的内部状态。开局与重开图用字节比较。不同机器的字体、缩放或装饰动画帧可能不同，跨机器复测应看数值和弹窗。
