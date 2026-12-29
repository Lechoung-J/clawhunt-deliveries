# 离线复现

已验证 macOS arm64，Godot 标准版 `4.7.2.stable.official.ed1daf0bf`，GDScript，Compatibility，Python 3.15.0 标准库，Bash。脚本面向 Python 3.10 及以上。窗口采集需要桌面会话、支持 OpenGL 的设备及可用中文系统字体，实测 Heiti SC。无需插件、安装包管理器、网络、密钥或账户。引擎与解释器由本机提供。

## 从解压后的包根运行

```sh
godot --version
python3 03_environment/check_pack.py
bash 03_environment/run_verify.sh
bash 03_environment/run_verify.sh --window
```

找不到引擎时可使用 `GODOT=/opt/homebrew/bin/godot bash 03_environment/run_verify.sh --window`。默认每次建立新的临时目录，打印位置。可传 `--out` 选择包外的空目录。副本、日志和窗口图都留在该位置。普通测试不需显示器。`--window` 会打开实际窗口，采集期间让脚本独占游戏输入。若环境没有图形桌面，先跑普通检查，换到桌面再验窗口。

脚本严格检查版本、文件和散列。先只复制起始工程，导入、启动并演练选人选格。通过后才复制成品，导入、启动、执行所有断言。在第三份临时副本将高掩承伤率从 50 改为 60，重新导入，要求出现指定的 B5 断言失败且进程退出 1。未报错、报错位置不符、崩溃或脚本解析错误都不算负对照通过。任一进程超时、引擎错误、警告或缺少成功标志会使外层失败。剩余窗口步骤检查正常启动、8 张视口 PNG 和日志，数字另按试玩指南核读。日志去掉终端色码、引擎横幅地址和本机路径。

## 单步复现与编辑

先将两个工程分别复制到包外。以下命令在各自副本内执行，首次运行必须导入自制 PNG。不要在验签用的原件内打开编辑器，它会写入缓存和资源标识。

```sh
# 起始工程
godot --editor --headless --import
godot --headless --path . --script res://tests/nodes.gd
godot --path .
```

```sh
# 成品
godot --editor --headless --import
godot --headless --path . --script res://tests/run_all.gd
godot --path .
# 采集到新建的包外目录
out=$(mktemp -d)
godot --path . --script res://tests/window.gd -- "$out"
```

`tests/driver.gd` 把输入表转换为真实视口事件。无头场景轨以 16 倍引擎时间缩短等待，窗口首两次施法用常速鼠标，其后 3 倍。行动顺序、伤害与计分不依赖帧率。默认游戏为常速。移除测试脚本仍可正常玩。

## 维护与本地归档

`paint.py` 用固定种子离线重画两份项目的 PNG，仅维护美术时在编辑副本中执行。`python3 03_environment/check_pack.py` 只读检查。维护者在授权变更并重做证据后方可用 `--write` 重建散列。清单覆盖包内所有普通文件，唯独排除清单自身。`python3 03_environment/pack_zip.py /tmp/ash-delivery.zip` 在包外生成单根 ZIP，拒绝覆盖已有文件，自动核对 CRC 和逐文件内容。固定归档时间仅用于可复现打包。脚本没有上传功能。
