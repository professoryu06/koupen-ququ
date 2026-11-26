# 🤖 新电脑 AI Agent 一键安装 Prompt（复制直接发给 Agent）

> 把下面代码块里的整段文字直接复制发给新电脑上的 **Antigravity / T3 Code / Claude Code / Cursor** 即可全自动完成安装、防踩坑配置与端到端验收（全程不占 C 盘）。  
> 如希望一步把 API Key 也配好，把末尾 `【你的 DeepSeek API Key】` 替换成真实 Key 再发送；如果不填，Agent 装完后会提示你在 `.env` 或设置页补填。

```markdown
请帮我在当前这台 Windows 电脑上全自动安装并验收开源语音编程输入法「口喷区区（口喷蛐蛐 / QuQu）」，严格按以下要求执行，全程不要中途停下来问我简单问题，遇到依赖或编译问题请按下面已验证过的方案直接处理：

### 1. 安装路径要求（严禁占用 C 盘）
- 优先检查本机非 C 盘的软件安装目录（例如 `E:\安装`、`D:\安装`、`D:\Apps` 或空间最大的非 C 盘根目录），把项目克隆到 `<非C盘目录>\口喷区区`（如果只有 C 盘再退回用户目录）。
- 所有依赖、Python 虚拟环境（`.venv`）、约 1.1 GB 的 FunASR 语音模型（`.\models`）、用户数据与 SQLite 历史库（`.\userdata`）必须全部放在该安装目录内，**严禁把模型下到 `C:\Users\<用户名>\.cache\modelscope`**。

### 2. 克隆私有仓库
- 仓库地址：`https://github.com/professoryu06/koupen-ququ.git`
- 先检查 `gh auth status` 或 Git 凭证能否拉取该私有仓库；如果未登录 GitHub，先提示我完成 `gh auth login` 再继续。

### 3. 安装前后端依赖（避开 Node v24 无 VS C++ 编译器报错）
- 检查 `node`（18+）、`pnpm`、`uv`；缺少 `pnpm` 则 `npm install -g pnpm`，缺少 `uv` 则自动安装 `uv`。
- 在安装目录执行 `pnpm install --ignore-scripts`，然后手动补齐三项二进制：
  1. 进入 `node_modules\.pnpm\electron@*\node_modules\electron` 执行 `node install.js`；
  2. 进入 `node_modules\.pnpm\ffmpeg-static@*\node_modules\ffmpeg-static`，若存在 `install.js` 则执行 `node install.js`；
  3. 进入 `node_modules\.pnpm\better-sqlite3@*\node_modules\better-sqlite3` 执行 `npx --no-install prebuild-install --runtime=electron --target=36.5.0 --tag-prefix=v`（不要走 `node-gyp` 源码编译）。
- 执行 `pnpm run build:renderer` 构建生产前端，确认构建成功。

### 4. 初始化 Python 3.11 虚拟环境与本地 FunASR 模型
- 在安装目录执行 `uv sync`（仓库已锁定 `.python-version` 为 3.11 和 `uv.lock`）。
- 显式设置环境变量 `MODELSCOPE_CACHE=<安装目录>\models` 后执行 `uv run python download_models.py`，等待全部 3 个模型（ASR / VAD / 标点）下载完成，并核实 `C:\Users\<用户名>\.cache\modelscope` 未被创建。

### 5. 预配 `.env`（默认走 CodeBuddy CLI 积分）、桌面快捷方式与开机静默自启
- 从 `.env.example` 复制生成 `.env`（默认 `AI_PROVIDER=codebuddy_cli`、`CODEBUDDY_MODEL=deepseek-v4.1-flash`、`ENABLE_AI_OPTIMIZATION=true`、`ACTIVE_CODING_TEMPLATE=01-AI编程通用结构化.md`）。
- 检查本机是否已安装 `codebuddy` CLI（如未安装且我没提供 HTTP API Key，提醒我安装或登录 `codebuddy`）；如果我下面提供了 `AI_API_KEY`，则写入 `.env` 并把 `AI_PROVIDER` 设为 `openai_api`。
- 在当前系统真实桌面目录（`[Environment]::GetFolderPath('Desktop')`）创建带图标快捷方式 `口喷区区.lnk`：
  - TargetPath：`<安装目录>\node_modules\electron\dist\electron.exe`
  - Arguments：`.`
  - WorkingDirectory：`<安装目录>`
  - IconLocation：`<安装目录>\assets\icon.ico,0`
- 在开机启动目录（`[Environment]::GetFolderPath('Startup')`）创建静默自启快捷方式 `口喷区区.lnk`，Arguments 设为 `. --hidden`（开机直进右下角托盘，不弹大窗）。

### 6. 实测验收标准（全部通过再汇报）
1. 启动应用（测试 `--hidden` 静默模式），检查 `<安装目录>\userdata\logs\app.log` 与 `funasr_server.log`：
   - 确认 `Python可执行文件找到` 指向 `<安装目录>\.venv\Scripts\python.exe`；
   - 确认 `Windows 双独立热键全局钩子已就绪 (Alt=日常对话, LeftCtrl=AI编程提示词)`；
   - 确认 3 个 FunASR 模型全部加载完成（`所有FunASR模型并行初始化完成`）且均来自 `<安装目录>\models`；
   - 确认系统托盘设置完成且无报错。
2. 汇报：最终安装路径、桌面快捷方式路径、开机自启状态、是否已写入 API Key，以及双热键用法（单按 `Alt` 日常对话 / 单按左 `Ctrl` AI 编程提示词）。

【可选：我的 API Key】
AI_API_KEY=（如需一步配好，在此替换为你的 sk-...；不填请留空）
```
