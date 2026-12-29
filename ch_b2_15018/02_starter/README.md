# 可独立加载的起始工程

在此目录用 Godot 4.7.2 打开 `project.godot`。`godot --editor --headless --import` 导入后，可用 `godot --path .` 启动，或用 `godot --headless --path . --script res://tests/check_scene.gd` 检查场景和基础导航。

`main.tscn` 定义镜头、橱窗、两台炉、仓库和操作区。`ui/shop.gd` 提供绘图原语与像素插画，`ui/deck.gd` 提供按钮、按键映射及布局组件。`main.gd` 只显示静态样例、订单表和帮助。T 翻看订单，← / → 切换夜次，H 打开说明，Enter 或 Esc 返回，R 回到首页。其他按钮显示占位提示。

`data/` 下四份表分别描述客流、炉温与配方、原料与经济参数、峰值边界。原型没有经营时钟、扣料、成品交易、耐心计算或胜负判定。这些是待完成的开发工作。只需本目录即可启动。中文显示需要系统已有的中文字体。
