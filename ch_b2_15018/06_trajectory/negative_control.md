# 负对照 · 独立临时副本

为检验自动化程序能发现预热少算一步的问题，仅在一次性副本修改 `data/ovens.json` 中 A 炉的冷炉到 160°C 耗时，从 2 改为 1。运行 `godot --headless --path . --script res://tests/run_all.gd`。以下保留原始输出节选。该副本进程退出码为 1。

```text
FAIL [C1 D1/00] A/B [zone,heat,bake] +served expected=[0, 2, 3, 0, 4, 4, 0] actual=[0, 1, 3, 0, 4, 4, 0]
FAIL [C1 D1/01] A/B [zone,heat,bake] +served expected=[0, 1, 3, 0, 3, 4, 0] actual=[1, 0, 3, 0, 3, 4, 0]
FAIL [C1 D1/02] A/B [zone,heat,bake] +served expected=[1, 0, 3, 0, 2, 4, 0] actual=[1, 0, 2, 0, 2, 4, 0]
FAIL [C1 D1/03] A/B [zone,heat,bake] +served expected=[1, 0, 2, 0, 1, 4, 0] actual=[1, 0, 1, 0, 1, 4, 0]
FAIL [C1 D1/04] A/B [zone,heat,bake] +served expected=[1, 0, 1, 2, 0, 4, 0] actual=[1, 0, 0, 2, 0, 4, 0]
FAIL [C1 D1/04] no spare goods expected=[0, 0, 0] actual=[2, 0, 0]
FAIL [C1.GRID D1/00] oven0 zone0->1 load expected=[0, 0, 2, 3] actual=[0, 0, 1, 3]
FAIL [C1.GRID D1/02] oven0 zone0->1 preheated expected=[1, 0, 3] actual=[1, 0, 2]
FAIL [C1.GRID D1/04] oven0 zone0->1 not yet expected=[0, 1] actual=[-1, 0]
FAIL [C3.PEAK D1/10] ready on deadline loses sale expected=[5, 45, 2, 96] actual=[3, 57, 0, 110]
FAIL [INPUT D1/00] pointer loads A expected=[0, 2] actual=[0, 1]
SUITE FAIL checks=200 failures=11 exit=1
```

正向干净副本使用 2 步。其 `run_all.log` 记录所有 200 项检查和 108 步三夜轨迹，退出码 0。
