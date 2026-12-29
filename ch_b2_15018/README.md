# 夜班烘焙坊

一款三夜排程经营游戏，也是一道可独立发放的 Godot 困难开发题。两台烤炉共享原料，每种面包需要不同温区。你要在六点打烊前备货，争取三夜结束时 **累计净利至少 $107，口碑至少 84**。

![第一夜开局](05_verification/screenshots/01_open.png)

## 开始与验证

使用官方 Godot `4.7.2.stable.official.ed1daf0bf`。在本目录运行下面的命令。第一条检查交付清单，第二条在临时目录独立导入并测试，第三条启动可玩版本。

```sh
python3 03_environment/check_pack.py
bash 03_environment/run_verify.sh --capture
godot --path 04_reference_solution
```

无图形环境时省略 `--capture` 和窗口启动命令。检查原包时请先校验清单，避免把编辑器新增的本地缓存当作交付文件。两个工程都可脱离整包运行。

**第一次开店**　游戏打开时已暂停。按 T 看客流，Enter 返回。先试 Q 和 S，让小炉做可颂、大炉烤吐司。按 → 看预热与第一波成交，或按空格连续开工。F 买面粉，M 买黄油，V 切换四倍速，H 查看手册。接近打烊时留意过期库存与未售面包。随时可按 R 重新开局。

## 发放与验收

仅向答题方发放 `01_request/` 与 `02_starter/`，附必要的版本与授权说明。其余目录供出题方、评测方复现成品及核对答案。

| 位置 | 用途 |
| --- | --- |
| [开发委托](01_request/README.md) · [数值规则](01_request/rules.md) | 需求编号、操作、边界和三夜完整输入 |
| [起始工程](02_starter/README.md) | 布局、镜头、图形、导航与四张只读配置表 |
| [运行环境](03_environment/README.md) | 精确版本、离线导入、测试、截图与本地打包 |
| [参考工程](04_reference_solution/project.godot) | `main.tscn` 主场景，`main.gd` 交互与时钟，`game/night.gd` 经营规则，`ui/` 程序绘图 |
| [测试映射](05_verification/tests/README.md) · [试玩路线](05_verification/agent_playtest_guide.md) | 预设输入、窗口核验和重开步骤 |
| [评分细则](05_verification/rubric.md) · [JSON](05_verification/rubric.json) | 三项共 100 分，附采样步与失败示例 |
| [结果摘要](05_verification/logs/status.log) · [逐步日志](05_verification/logs/run_all.log) · [截图核对](05_verification/screen_checks.md) | 原始运行数据与界面证据 |
| [改版记录](06_trajectory/design.md) · [开发轨迹](06_trajectory/rollout.md) · [试玩反馈](06_trajectory/playtest.md) | 数值调整、错误复现和回归结果 |
| [来源与授权](SOURCES_AND_LICENSES.md) · [清单](MANIFEST.sha256.json) | 创作归属、授权范围、文件大小与哈希 |

本包实测起始工程的 19 项检查和成品的 200 项断言通过。标准通关回放 108 步，最终现金 $252、净利 $156、口碑 95。窗口回放导出 13 帧。上述结果来自自动化回放和窗口画面核对，不包含真人签字或平台提交回执。
