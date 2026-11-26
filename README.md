# 🎤 口喷区区（口喷蛐蛐 / QuQu 个人定制版）

> **Home 首页 · 新电脑开箱即用说明入口**  
> 基于开源项目 [yan5xu/ququ](https://github.com/yan5xu/ququ) 深度定制的 **Windows 端 AI 编程口喷语音输入法**：本地阿里 FunASR 离线识别 + 双独立热键直达「日常对话 / AI Coding 结构化提示词」+ 个人术语词典 + 托盘常驻 + 历史语料沉淀与二轮优化闭环。

---

## ✨ 相对原版的核心升级

1. **双独立单键热键（含键盘 + 鼠标全防误触）**
   * 单按 **`Alt`**（左/右）→ **日常对话模式**（清理口癖、修错字、保留自然口吻，且自动屏蔽顶部菜单栏抢焦点）。
   * 单按 **左 `Ctrl`**（轻按 < 0.8s）→ **AI 编程精准提示词模式**（自动将碎碎念重塑为清晰分点、带约束与验收标准的 Coding Agent 指令）。
   * `Ctrl+C/V/S/A/Z`、`Ctrl+点击/滚轮缩放`、`Alt+Tab/F4` 全部免疫，绝不误触。
2. **纯本地不占 C 盘**
   * 约 1.1 GB FunASR 语音模型（`.\models`）、SQLite 历史库与日志（`.\userdata`）、Python 虚拟环境（`.\.venv`）全部限定在当前安装目录内。
3. **后台托盘常驻 + 开机静默自启**
   * 点击窗口右上角 `—` 或按 `Esc` 收起到右下角系统托盘，后台照常响应快捷键并自动粘贴到任意输入框（T3 Code、Antigravity、Cursor、Claude Code、微信、浏览器等）；
   * 支持开机静默直进托盘（`--hidden`），自带单实例防多开。
4. **本地 Markdown 提示词模板库 & 个人术语词典（[prompts/](./prompts/)）**
   * 内置 5 套融合高星仓库思路的模板（通用结构化、前后端全栈、Bug 排查、多 Agent 协作、日常对话），支持在「设置」页可视化切换与编辑，后续可直接整目录并入个人知识库。
5. **说话习惯沉淀 & Prompt 二轮优化闭环**
   * 所有录音（原话 + 优化后 + 模式）统一存入 `userdata/transcriptions.db`；
   * 在「设置」页一键点击 **「分析习惯并生成优化报告」**，自动沉淀高频听错词、口癖画像与模板二轮优化建议。

---

## 🚀 新电脑开箱即用安装指南（Windows）

> 🤖 **最省事方式（直接扔给新电脑上的 AI Agent 自动装）**：  
> 打开 **[AGENT_INSTALL_PROMPT.md](./AGENT_INSTALL_PROMPT.md)**，把里面的整段 Prompt 复制发给新电脑的 Antigravity / T3 Code / Claude Code / Cursor，即可全自动完成克隆、避坑装依赖、下模型到非 C 盘、配 `.env`、建快捷方式、设开机自启与日志验收！

### 手动 3 步安装（前置条件：Git + Node.js 18+）

### 第 1 步：把仓库克隆到非 C 盘软件目录（例如 `E:\安装\口喷区区`）

```powershell
git clone https://github.com/professoryu06/koupen-ququ.git E:\安装\口喷区区
cd E:\安装\口喷区区
```

### 第 2 步：选择 AI 润色引擎（默认已直连 CodeBuddy CLI，免配 API Key！）

* **默认方式（推荐 · 走 CodeBuddy 积分）**：本机只要装好并登录官方 `codebuddy` CLI（`@tencent-ai/codebuddy-code`），**无需填任何 API Key**，默认自动使用极速低耗的 `deepseek-v4.1-flash`（设置页也可一键切换零积分免费的 `hy4flash-free`）。
* **备用方式（OpenAI 兼容 HTTP API）**：在设置页切换为「OpenAI 兼容 API」，或在本地 `.env` 中设置 `AI_PROVIDER=openai_api` 并填入 `AI_API_KEY`。

> 🔒 安全说明：`.env` 已被 `.gitignore` 忽略，永远不会被提交到 GitHub，防止密钥泄露。

### 第 3 步：双击运行 [`一键安装.bat`](./一键安装.bat)

脚本会自动完成全部环境准备（约 2–4 分钟）：
1. 检查/安装 `pnpm` 与 `uv`；
2. 安装 Node 依赖、Electron 36.5.0、ffmpeg 及 `better-sqlite3` 预编译模块；
3. 构建生产前端界面；
4. 自动初始化 Python 3.11 虚拟环境并下载 FunASR 语音模型到 `.\models`；
5. 自动创建桌面快捷方式 **「口喷区区」** 并开启 **开机静默自启**（直进右下角托盘）。

---

## ⌨️ 日常使用速查

| 操作 | 效果 |
| :--- | :--- |
| 光标停在任意输入框 → 轻按 **`Alt`** 说话 → 再按 **`Alt`** | **日常对话模式**：去口癖、纠同音错字，自动上屏 |
| 光标停在 T3 / IDE 输入框 → 轻按 **左 `Ctrl`** 说话 → 再按 **左 `Ctrl`** | **AI 编程提示词模式**：提炼为精准结构化提示词，自动上屏 |
| 点窗口右上角 **`—`** 或按 `Esc` | 隐藏窗口到右下角托盘（后台继续响应双热键） |
| 单击右下角托盘图标 / 右键托盘图标 | 唤出窗口 / 直达设置、历史记录、提示词目录或退出 |
| 双击 [`开启开机自启.bat`](./开启开机自启.bat) / [`关闭开机自启.bat`](./关闭开机自启.bat) | 随时开关开机静默自启 |

---

## 📚 内置 Prompt 模板库与知识库入口（`prompts/`）

* **[口喷工程库 · 外来分享 Prompt 独立条目库（12 条，自动匹配 + 原文锁死）](./prompts/library/README.md)**
* [高星 Prompt 仓库与模板清单](./prompts/高星Prompt仓库与模板清单.md)（汇总 `prompt-optimizer`、`spec-kit`、`superpowers`、`awesome-cursorrules`、`BMAD-METHOD`、`claude-task-master`、`awesome-claude-code`）
* [00-日常对话.md](./prompts/00-日常对话.md)（`Alt` 专用）
* [01-AI编程通用结构化.md](./prompts/01-AI编程通用结构化.md)（左 `Ctrl` 默认）
* [02-前后端全栈开发.md](./prompts/02-前后端全栈开发.md)
* [03-Bug排查与修复.md](./prompts/03-Bug排查与修复.md)
* [04-多Agent协作任务拆解.md](./prompts/04-多Agent协作任务拆解.md)
* [glossary.txt](./prompts/glossary.txt)（个人专属术语热词表）

---

## 🙏 致谢

本项目基于 [yan5xu/ququ](https://github.com/yan5xu/ququ) 与阿里巴巴 [FunASR](https://github.com/modelscope/FunASR) 进行个人工作流定制与 Windows 体验优化。
