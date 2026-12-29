# 灰烬编年史 · Ash Chronicle

Godot 4.7.2 离线战术 RPG 开发题，困难。你带领三人小队穿过断桥，只有 36 格战场、每人每轮 3 AP 和一条不能补血的远征路线。水雷连携能穿透掩体，卫士的站位决定谁会承受下一轮集火。

![开局实机画面](05_verification/screenshots/01_deployment.png)

## 运行和验证

本机准备标准版 `4.7.2.stable.official.ed1daf0bf`、Python 3 和 Bash。无联网依赖。请保留解压原件，以副本游玩或编辑。以下命令从本目录执行。

```sh
# 先校验原件，再自动建立独立副本并跑无头测试
bash 03_environment/run_verify.sh
# 有本地桌面时，一并启动真实窗口和截图回放
bash 03_environment/run_verify.sh --window
# 自己玩
out=$(mktemp -d)
cp -R 04_reference_solution "$out/game"
cd "$out/game"
godot --editor --headless --import
godot --path .
```

按 `1`、`S`，点 B2，再按 `2`、`S`，点同一目标。灰弩手将只剩 4 HP。按 `3`、`M`，点 E3，再用 `S` 攻击 E2。`A` 普攻，`D` 防御，空格结束回合。`H` 查手册，`V` 开关音效，`R` 随时重开。击退三波共 8 名敌人获胜，全队倒下失败。

## 内容导航

| 目录 | 用途 |
|---|---|
| [01_request](01_request/brief.md) | 完整委托和 REQ-01 至 07，另附 [规则与边界](01_request/rules.md) |
| [02_starter](02_starter/) | 独立起始工程，提供预览、绘制、数据与导航。空格切换预览编队，无战斗循环 |
| [03_environment](03_environment/README.md) | 精确环境、脚本、离线重绘、隔离复测、清单和 ZIP |
| [04_reference_solution](04_reference_solution/) | 完整工程。`battle.gd` 处理规则，`main.gd` 处理玩家输入、敌方节奏及反馈 |
| [05_verification](05_verification/agent_playtest_guide.md) | [自动轨映射](05_verification/tests/README.md)、[试玩指南](05_verification/agent_playtest_guide.md)、[评分表](05_verification/rubric.md)、[JSON](05_verification/rubric.json)、窗口和日志证据 |
| [06_trajectory](06_trajectory/rollout.md) | 设计改版、开发记录与多轮试玩修正 |

独立发题时只提供 `01_request/`、`02_starter/` 及适用的 [来源授权](SOURCES_AND_LICENSES.md)。验收方保管其余目录。两工程无需互相引用。`MANIFEST.sha256.json` 排除自身，`python3 03_environment/check_pack.py` 校验全包。

## 已记录的结果

[正向日志](05_verification/logs/06_suite.log) 共 269 项断言，失败 0。连携路线第 10 回合 [胜利](05_verification/screenshots/05_victory.png)，1018 分。连续空过 7 次 [失败](05_verification/screenshots/07_defeat.png)，0 分。中断敌方行动并重开三次后仍恢复开局。[负对照](05_verification/logs/08_negative.log) 特意在新副本改错掩体倍率，预期退出码为 1，外层检查仅在捕获指定差值后通过。采集记录来自 macOS 真实窗口，未经手工绘制或界面替换。
