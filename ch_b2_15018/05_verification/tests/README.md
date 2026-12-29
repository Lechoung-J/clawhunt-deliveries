# 自动化入口地图

可执行测试随各自工程分发。此处保存映射，避免两个脚本副本产生偏差。整包根目录运行 `bash 03_environment/run_verify.sh --capture`。无桌面环境去掉末尾参数，窗口部分跳过。输出目录与当前包隔离。

| 脚本 | 方法或输出 | 对应条目 |
| --- | --- | --- |
| `02_starter/tests/check_scene.gd` | `run` 检查节点、当前镜头、数据、导航与占位 | REQ-07，`starter_nodes.log` |
| `04_reference_solution/tests/replay.gd` | `key`、`click` 向根视口发送真实输入事件，`PLAN`、`play_day` 给出三夜序列 | 所有回放共用，P1–P3 |
| `04_reference_solution/tests/run_all.gd` | `case_heat`、`case_matrix` 覆盖两炉各四种起温和三种目标温的 24 个组合 | C1、C1.GRID |
| 同上 | `case_stock` 核对批次编号、跨夜失效、拆批扣料及余额 | C2 |
| 同上 | `case_peak`、`case_winning`、`case_losses`、`case_thresholds` 核对 8 人边界、三夜、破产和两条单项失败 | C3.PEAK、C3.WIN、C3.LOSS、C3.LIMIT |
| 同上 | `case_reset` 对比全新场景快照与三轮重开，另按 RRR。`case_controls` 固定注入经过时长，验证暂停、快进与切种子 | C3.RESET、INPUT |
| `04_reference_solution/tests/capture.gd` | `capture` 发按键和鼠标，渲染后读取窗口视口，保存 13 张 PNG | 界面轨，`window_capture.log` |

`logs/run_all.log` 的每个断言包含标签、夜、步、期望和实测。`TRACE` 中的 `input_before` 是推进到该行步号之前的指令。数组 `food` 顺序是可颂、吐司、黑麦，`stock` 顺序是粉、油，炉温编号 0/1/2/3 对应冷炉/160/200/240°C。`[heat,bake]` 记录剩余时间。每条路线重新创建局内数据，输入不能直接写库存、队列或胜负。断言失败累计后进程返回 1。脚本还检查启动错误、警告和完整结束标记。

信号计数依次表示按钮按下、移入、移出。每类 18 个是初始界面固定绑定，重开后新增连接必须为零。无 Timer 节点，经营时钟的累计余数另行检查。测试通过窗口输入核对一次点击只扣一次款。

负对照在一次性副本把 A 炉冷至 160°C 从 2 步改为 1 步，运行同一命令。退出码 1，具体首处偏差留在 [开发记录](../../06_trajectory/negative_control.md)。交付数据未作此修改。
