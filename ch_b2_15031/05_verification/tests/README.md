# 自动轨入口与脚本映射

可执行脚本与各自工程一起分发。运行入口是包根的 `bash 03_environment/run_verify.sh --window`。单轨命令见 [环境说明](../../03_environment/README.md)。

| 脚本位置 | 对应条件 | 实跑记录 |
|---|---|---|
| [预览节点](../../02_starter/tests/nodes.gd) | AC1，节点、镜头、导航、无模拟 | [节点日志](../logs/03_starter_nodes.log)，另见 01–02 导入启动 |
| [总套件](../../04_reference_solution/tests/run_all.gd) `cases` | C1 元素与 C2 掩体，非法输入、出生占用、冻住与溅射 | [06_suite](../logs/06_suite.log) 的 C1、C2、rules |
| 同文件 `replay`、`through_scene` | C3 双实例逐步一致、合法胜负、真实视口输入对照 | 同日志 `TRACE`、`UI.`、`settlement` |
| 同文件 `audit_reset`、`run` | AC2 重开、深快照、信号、计时与延迟 | 同日志 `R after`、`immediate`、`delayed`、`burst` |
| [输入驱动](../../04_reference_solution/tests/driver.gd) 和 [窗口采集](../../04_reference_solution/tests/window.gd) | AC3 键鼠与界面轨，窗口采集只读渲染图像 | [09 启动](../logs/09_window_start.log)、[10 采集](../logs/10_window.log) |
| [隔离执行器](../../03_environment/verify.py) | 在单独副本注入错误，必须报出期望 6、实际 7 | [07 导入](../logs/07_negative_import.log)、[08 负对照](../logs/08_negative.log) |

总套件累计失败并打印步骤、期望和实测，最终返回 0 或 1。断言总数是程序检查数，不等于评分项数。两个通关轨迹均从默认配置开始，不篡改 HP、CD、坐标或波次。仅局部边界单测摆放特定敌人或模拟被占的出生点。窗口采集只发视口事件、等待和保存图片，无状态回写。`WINDOW PASS` 表明采集成功，画面内容还须与试玩判据比对。
