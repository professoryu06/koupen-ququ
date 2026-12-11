# 🤖 AI Agent 一键安装 Prompt（复制即可分享给任何人）

> 把下面代码块里的整段文字直接复制发给 **Antigravity / T3 Code / Claude Code / Cursor / Codex**，AI Agent 会自动克隆公开仓库、避开 Windows 编译坑、完成依赖安装与开机托盘自启配置，并验证日志后交付开箱即用版本。

```markdown
请帮我在当前这台 Windows 电脑上全自动安装并验收开源 AI 编程语音输入法「口喷区区（口喷蛐蛐 / QuQu）」，严格按以下步骤执行，遇到依赖或编译问题直接按下面已验证过的方案处理，不要中途反复停下来问简单问题：

### 1. 选择安装路径（严禁占用 C 盘）
- 优先检查本机空间充足的非 C 盘软件目录（如 `D:\Apps`、`E:\安装` 或空间最大的非 C 盘根目录），将项目克隆到 `<非C盘目录>\口喷区区`（仅当电脑只有 C 盘时再放用户目录）。
- 所有依赖、Python 环境（`.venv`）、语音模型（`.\models`）、用户数据与 SQLite 历史库（`.\userdata`）必须全部放在该安装目录内，**严禁向 C 盘写入模型缓存**。

### 2. 克隆公开仓库
- 执行：`git clone https://github.com/professoryu06/koupen-ququ.git "<安装目录>"`（公开仓库，无需 GitHub 登录）。

### 3. 安装 Node 依赖并构建前端（避开 Windows Node 24 无 C++ 编译器报错）
- 检查 `node`（18+）、`pnpm`；缺少 `pnpm` 则先 `npm install -g pnpm`。
- 在 `<安装目录>` 执行 `pnpm install --ignore-scripts`，然后手动补齐三项预编译二进制（**不要走 `node-gyp` 源码编译**）：
  1. 进入 `node_modules\.pnpm\electron@*\node_modules\electron` 执行 `node install.js`；
  2. 进入 `node_modules\.pnpm\ffmpeg-static@*\node_modules\ffmpeg-static`，若存在 `install.js` 则执行 `node install.js`；
  3. 进入 `node_modules\.pnpm\better-sqlite3@*\node_modules\better-sqlite3` 执行 `npx --no-install prebuild-install --runtime=electron --target=36.5.0 --tag-prefix=v`。
- 执行 `pnpm run build:renderer` 构建生产前端，确认 `src/dist` 构建成功。

### 4. 配置 Python 环境与语音识别模式
- 先检查本机是否有 Python 3.9–3.11 或 `uv`（用于运行底层全局热键监听脚本 `alt_hotkey_listener.py`；如使用本地离线 FunASR 则用 `uv sync` 创建 `.venv`）。
- **语音识别模式二选一**：
  - **方案 A（推荐 · 阿里云千问云端 ASR，粤语/普通话/英文混说，免下 1.1 GB 本地模型）**：保持 `.env` 中 `ASR_PROVIDER=qwen_cloud`、`QWEN_ASR_MODEL=qwen3-asr-flash`；如果我下面填了 `QWEN_ASR_API_KEY` 就直接写入 `.env`，没填则安装完成后提示我在应用「设置」页填入阿里云百炼 API Key。
  - **方案 B（纯本地离线 FunASR，仅当我明确要求离线模型时执行）**：设置 `MODELSCOPE_CACHE=<安装目录>\models` 后执行 `uv sync` 与 `uv run python download_models.py`，并把 `.env` 中 `ASR_PROVIDER` 设为 `local_funasr`。

### 5. 初始化 `.env`、桌面快捷方式与开机静默自启
- 从 `.env.example` 复制生成 `.env`：
  - 若我下面提供了 `QWEN_ASR_API_KEY`，写入 `.env`；
  - 若本机已安装并登录 `codebuddy` CLI，保持 `AI_PROVIDER=codebuddy_cli`；若未安装 `codebuddy` CLI 且我提供了 `AI_API_KEY`，则将 `AI_PROVIDER` 设为 `openai_api` 并写入对应 Key/BaseURL/Model；若两者都未提供，装完后提醒我在「设置」页二选一配置。
- 在当前用户真实桌面目录（`[Environment]::GetFolderPath('Desktop')`）创建快捷方式 `口喷区区.lnk`：
  - TargetPath：`<安装目录>\node_modules\electron\dist\electron.exe`
  - Arguments：`.`
  - WorkingDirectory：`<安装目录>`
  - IconLocation：`<安装目录>\assets\icon.ico,0`
- 在开机自启目录（`[Environment]::GetFolderPath('Startup')`）创建静默自启快捷方式 `口喷区区.lnk`，Arguments 设为 `. --hidden`（开机直进右下角系统托盘，不弹大窗）。

### 6. 启动验收（全部核实后再汇报）
- 执行 `<安装目录>\node_modules\electron\dist\electron.exe . --hidden` 启动应用，等待 3 秒后检查 `<安装目录>\userdata\logs\app.log`：
  1. 确认出现 `Windows 双独立热键全局钩子已就绪 (Alt=日常对话, RightCtrl=AI编程提示词)`；
  2. 确认出现 `系统托盘设置完成` 与 `应用启动完成`，且无致命报错。
- 最后简洁向我汇报：安装路径、桌面快捷方式、开机自启状态、还需在「设置」页补充的 Key（如有），以及双热键用法（单按 `Alt` 日常对话 / 单按 **右 `Ctrl`** AI 编程提示词）。

【可选：提前填入你的 Key（不填可留空，装完后在软件设置页再填）】
QWEN_ASR_API_KEY=
AI_API_KEY=
```
