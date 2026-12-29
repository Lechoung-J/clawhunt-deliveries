# 离线环境与复测

本地实测环境为 macOS 27.0.1、Apple Silicon，Godot `4.7.2.stable.official.ed1daf0bf` 官方标准版，GDScript，GL Compatibility。没有 .NET、插件、包管理器、在线服务、外部素材下载或运行时网络请求。运行游戏只需本机已有的引擎和中文字体。窗口实测使用系统黑体。其他桌面系统需有引擎可识别的简体中文字体，例如 Noto Sans CJK SC 或 Microsoft YaHei。未做其他系统实机认证。

## 一键检查

从整包根目录执行。脚本另用 Bash、tar、grep、tee、mktemp 和 Python 3.9 以上标准库。可用 `GODOT` 指定本地可执行文件，默认使用 PATH 中的 `godot`。版本不完全一致时退出 2。不要求管理员权限。

```sh
python3 03_environment/check_pack.py
bash 03_environment/run_verify.sh
```

有图形桌面时执行完整复测。默认新建临时目录，结束时打印路径，保留工程副本、日志和截图。可用 `VERIFY_DIR` 指定一个尚不存在的目录。脚本拒绝覆盖旧记录。

```sh
bash 03_environment/run_verify.sh --capture
```

脚本依次复制两个工程，排除编辑器缓存。第一阶段仅有起始工程。每个项目都执行编辑器导入、主场景启动和单独的测试程序。图形模式另用普通游戏窗口启动，并在渲染帧结束后导出视口。终端颜色码和引擎启动横幅的网页地址在归档前移除，保留诊断和退出码。缺少结束标记、程序返回非零或日志含报错、警告即失败。`status.log` 的最后一行应为 `OFFLINE VERIFY PASS`。

## 最短手工复现

先将两个工程各复制到独立的空目录，各自进入含 `project.godot` 的目录。以下命令中的 `.` 均指当前工程。起始工程只需第一段，成品只需第二段。

```sh
godot --version
godot --editor --headless --import
godot --headless --path . --quit-after 5
godot --headless --path . --script res://tests/check_scene.gd
```

```sh
godot --editor --headless --import
godot --headless --path . --script res://tests/run_all.gd
godot --path .
```

成品测试末行应显示 `SUITE PASS checks=200 failures=0 exit=0`。图形模式可单独执行 `godot --path . --script res://tests/capture.gd -- ../frames`，输出 13 张 PNG。普通 `--headless` 使用无头显示驱动，不用它生成窗口截图。截图中的操作来自视口键鼠事件，商店规则与手动游玩相同。

## 文件与分发

`check_pack.py` 比较所有相对路径、大小和 SHA-256，检查多余或缺少的文件，并执行路径、网络、隐私和凭证特征扫描。仅发布制作者在完成修改后使用 `--build` 重建清单。验收时运行无参数版本，避免用新结果覆盖原证据。Godot 在源目录导入会创建 `.godot` 目录，请在副本上操作。

可运行 `python3 03_environment/pack_zip.py` 在系统临时位置生成单根目录 ZIP。程序先核验源包，随后校验归档条目、解压后的清单和文件内容。归档与解压副本均在源包之外，防止嵌套打包。没有上传步骤。
