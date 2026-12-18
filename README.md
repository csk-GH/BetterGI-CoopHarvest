# BetterGI-CoopHarvest · 智能联机采集

在 BetterGI 输入材料和背包目标，预览缺口及可用路线。确认后，助手申请联机，向房主询问能否采集指定材料。只有确认获得许可才会启动路线。

**实验性项目，面向中文 Windows 客户端和 BetterGI 0.68.0。** 自动操作和聊天存在账号处罚及举报风险。建议在愿意配合的好友世界测试。正式运行会向当前联机列表中的其他玩家发送申请，可能持续换房。请留意游戏画面，随时准备停止。

## [下载 Windows 一键安装包](https://github.com/csk-GH/BetterGI-CoopHarvest/releases/latest)

普通用户下载 Assets 里的 **Setup-0.2.0-x64.exe**。先在 BetterGI 同步脚本仓库，然后双击安装包，选中包含 BetterGI.exe 的文件夹，点「安装并启动」。回到 BetterGI 刷新 JS 脚本列表，启动截图器并运行「智能联机采集」。

安装版默认使用固定话术，含识别模板和本地运行环境。无需另装 Git、Python 或千问。Windows 开始菜单的「智能联机采集」里有启动和管理入口。需要可选模型时，把下文所述 models 目录放到 `%LOCALAPPDATA%\BetterGI-CoopHarvest` 下。不要将模型放在脚本目录。安装版不替换 BetterGI 主程序，左侧页面、预滚定位和 Y/N 确认属于定制版功能。

## 使用示例

| 输入 | 目标 |
| --- | --- |
| 采集嘟嘟莲 15 个 | 背包内嘟嘟莲总数达到 15 |
| 116晶蝶 | 晶核总数达到 116 |
| 挖水晶矿 30 块 | 水晶块总数达到 30 |

路线名标注的数量只用于安排复核。未标注时晶核按每段 2 个估算，其他材料按 1 个估算。预计距离目标不超过 5 个时复查背包，最后一段可能超量。通用自动拾取也可能捡到沿途其他材料。房主回复由本地服务解析，未回复时从 30 秒开始等待，每次超时增加 10 秒。小聊天框检测可能漏读，路线执行期间的新消息在路线结束后处理。

## 从源码手动安装 JS 版本（安装包用户跳过）

1. 准备 Git、Python 3.12、中文 1920×1080 游戏客户区和 BetterGI 0.68.0。先在 BetterGI 中同步脚本仓库，确认安装目录下存在可用的 Git 仓库 `Repos/bettergi-scripts-list` 和 `repo.json`。仅复制部分路径文件无法建立索引。
2. 在项目目录复制 `config.example.json` 为 `config.json`。把 `bgi` 改为实际安装目录，路径使用正斜杠。默认关闭 Telegram。启动前备份已有的同名脚本目录。
3. 创建 `templates` 文件夹。使用自己的游戏客户区截图生成模板。保存为 PNG，不能含窗口边框或桌面。请勿上传截图。

   | 文件 | 画面 |
   | --- | --- |
   | solo-screen.png | 单人主界面 |
   | bright-screen.png | 明亮背景下的单人主界面 |
   | guest-screen.png | 双人访客主界面，左上角可见 2P |
   | chat-screen.png | 当前队伍聊天，输入框为空并显示点击输入 |
   | team-screen.png | 访客多人列表，右下角显示离开队伍 |

4. 在 PowerShell 运行以下命令。Pillow 仅用于本地裁切。先检查生成的图标和文字是否完整，缩放或界面偏移时调整脚本里的裁切位置。

```powershell
python -m pip install Pillow
python templates_local.py
python install.py
python service.py
```

5. 保持服务运行，启动 BetterGI 截图器，在 JS 脚本列表打开「智能联机采集」。可在脚本设置选择本地确认窗口。检查材料、数量和路线再确认。停止请使用 BetterGI 的取消任务快捷键。服务可在任务结束后用 Ctrl+C 关闭。安装器只复制脚本和生成本地启动器，默认不开机自启。

## 可选的本地模型

把 [llama.cpp](https://github.com/ggml-org/llama.cpp) 的 Windows CUDA 版 `llama-server.exe` 和配套 DLL 放在 `modelDir/runtime/`，把 [Qwen2.5-1.5B-Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) 放在 `modelDir/qwen2.5-1.5b-instruct-q4_k_m.gguf`。默认 `modelDir` 是项目内的 models 文件夹。需要 NVIDIA 驱动和 nvidia-smi。模型不可用时使用备用话术及规则。模型、运行库与路线均不随源码分发。

## 可选的 BetterGI 左侧页面

在独立目录检出 [BetterGI 0.68.0](https://github.com/babalae/better-genshin-impact/tree/0.68.0)，使用 .NET 10 SDK。以下命令从本项目根目录执行。不要在已有改动的工作树上操作。

```powershell
git clone --branch 0.68.0 --depth 1 https://github.com/babalae/better-genshin-impact.git upstream
git -C upstream apply --check ../native/inventory.patch
git -C upstream apply ../native/inventory.patch
python native/apply.py upstream
dotnet publish upstream/BetterGenshinImpact/BetterGenshinImpact.csproj -c Release -p:Platform=x64 -p:Version=0.68.0 -r win-x64 --self-contained true -p:PublishSingleFile=true -o dist/BetterGI
```

使用独立发布目录测试，按上游要求准备资源及配置，并将 bgi 指向对应目录重新安装 JS。定制版增加左侧页面、背包滚动位置提示缓存和预览确认快捷键。预览有效期内，原神位于前台时按 Y 开始或 N 取消。不要在等待确认时输入聊天内容。

## 隐私与限制

服务仅监听 127.0.0.1:18675。脚本通过本地 JSON 文件交换请求，可能短暂包含对话、密钥及识别结果。不要发布安装目录、配置、运行日志、缓存或诊断文件。Telegram 通知需要另行配置 BetterGI 的机器人和代理，启用后发送状态给配置的聊天。telegramDir 用于读取兼容控制脚本的日志，留空禁用。代理默认使用 127.0.0.1:10090，并关闭证书吊销检查。私人 Telegram 控制端未包含在内。

## 测试与许可

```powershell
python tests/check.py
Get-ChildItem tests/*.cjs | ForEach-Object { node $_.FullName }
```

Node.js 22 或更新版本用于模拟测试。配置好本地脚本仓库后可运行 `python tests/check.py --catalog`。模拟测试不会发送游戏消息。

本项目按 GPL-3.0 发布，见 [LICENSE](LICENSE)。原生补丁基于 BetterGI 0.68.0，基线提交为 be5eb202189d675de1788210ee805d2552f46275。项目与游戏发行方及 BetterGI 官方无隶属关系。第三方程序、模型及游戏素材各自适用其原有许可。


## 构建 Windows 安装包

以 Python 3.12 在独立虚拟环境安装 `pyinstaller==6.22.3` 和 `dulwich==1.2.22`。使用上文模板工具生成六个识别图块，只将生成的六张小图复制到 dist/icons。确认 script 目录仅含公开的 JS、HTML 和两个 JSON 文件。执行 `python tests/setup_sandbox.py` 和 `python -m PyInstaller --clean --noconfirm BetterGI-CoopHarvest-Setup-0.2.0-x64.spec`。产物位于 dist 目录。安装包使用 [Python](https://docs.python.org/3/license.html)、[PyInstaller](https://github.com/pyinstaller/pyinstaller)、[Dulwich](https://github.com/jelmer/dulwich) 和 Tcl/Tk，第三方组件保留各自许可。安装包里的图块仅用于本地界面识别，相关游戏界面版权归原权利人。
