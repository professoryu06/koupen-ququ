# 🎤 口喷区区（口喷蛐蛐 / QuQu）

> **开源 Windows 端 AI 编程口喷语音输入法 · 开箱即用入口**  
> 基于开源项目 [yan5xu/ququ](https://github.com/yan5xu/ququ) 深度定制：支持 **阿里云千问云端多语 ASR（粤语 / 普通话 / 英文混说，免下载本地大模型）** 与 **本地 FunASR 离线识别** 双模式 + 双独立单键热键直达「日常对话 / AI Coding 结构化提示词」+ 个人术语词典 + 12 条高阶工程 Prompt 库的自动匹配与直出 + 托盘常驻 + 历史语料沉淀与二轮优化闭环。

---

## ✨ 核心特性

1. **双独立单键热键（含键盘 + 鼠标全防误触）**
   * 单按 **`Alt`**（左/右）→ **日常对话模式**（清理口癖、修错字、保留自然口吻，且自动屏蔽顶部菜单栏抢焦点）。
   * 单按 **右 `Ctrl`**（轻按 < 0.8s）→ **AI 编程精准提示词模式**（将口语碎碎念重塑为清晰分点、带约束与验收标准的 Coding Agent 指令，自动匹配工程库并直接生成）。
   * `Ctrl+C/V/S/A/Z`、`Ctrl+点击/滚轮缩放`、`Alt+Tab/F4` 全部免疫，绝不误触。
2. **双引擎语音识别（云端免模型 / 本地纯离线自由切换）**
   * **云端模式（推荐 · `qwen3-asr-flash`）**：接入阿里云百炼千问 ASR，原生支持**粤语 + 普通话 + 英文混说**与自定义热词注入，**无需下载 1.1 GB 本地模型**，启动秒开且省内存。
   * **本地模式（可选 · FunASR）**：纯本地离线识别，模型全部限定在 `.\models`，SQLite 历史库与日志限定在 `.\userdata`，Python 虚拟环境限定在 `.\.venv`，**绝不占 C 盘**。
3. **废语料闸门 + 工程库直出 + CLI 核对校验全链路**
   * 自动拦截纯静音误触与无实义短语料，结合 `prompts/asr_replacements.json` 毫秒级纠偏高频同音错词；
   * 命中 `prompts/library/` 工程库条目时，代码级锁死逐字原文并植入本次真实意图**直接生成**（不再弹窗追问确认）；
   * 支持 CodeBuddy CLI（走积分，免 HTTP Key）与 OpenAI 兼容 HTTP API（DeepSeek 等）双润色引擎。
4. **后台托盘常驻 + 开机静默自启**
   * 点击窗口右上角 `—` 或按 `Esc` 收起到右下角系统托盘，后台照常响应双热键并自动粘贴到任意输入框（Antigravity、T3 Code、Cursor、Claude Code、微信、浏览器等）；
   * 支持开机静默直进托盘（`--hidden`），自带单实例防多开。
5. **说话习惯沉淀 & Prompt 二轮优化闭环**
   * 所有录音（原话 + 优化后 + 模式）统一存入 `userdata/transcriptions.db`；
   * 在「设置」页一键点击 **「分析习惯并生成优化报告」**，自动沉淀高频听错词、口癖画像与模板二轮优化建议。

---

## 🚀 快速安装（Windows）

> 🤖 **最省事方式（直接发给 AI Agent 全自动安装）**：  
> 打开 **[AGENT_INSTALL_PROMPT.md](./AGENT_INSTALL_PROMPT.md)**，把里面的整段 Prompt 复制发给 **Antigravity / T3 Code / Claude Code / Cursor / Codex**，即可全自动完成克隆、避坑装依赖、配置环境、建快捷方式、设开机自启与日志验收！

### 手动 3 步安装（前置条件：Git + Node.js 18+）

#### 第 1 步：把公开仓库克隆到非 C 盘软件目录（例如 `E:\安装\口喷区区`）

```powershell
git clone https://github.com/professoryu06/koupen-ququ.git E:\安装\口喷区区
cd E:\安装\口喷区区
```

#### 第 2 步：准备 `.env` 配置（从 `.env.example` 复制）

* **语音识别**：推荐填入阿里云百炼 DashScope API Key（`ASR_PROVIDER=qwen_cloud`，免下本地模型，支持粤普英混说）；也可切回本地离线 FunASR（`ASR_PROVIDER=local_funasr`）。
* **AI 润色引擎**：
  * **方式 A（默认 · CodeBuddy CLI）**：本机装好并登录 `@tencent-ai/codebuddy-code` 后免填 API Key，默认使用 `deepseek-v4.1-flash`；
  * **方式 B（OpenAI 兼容 API）**：设置 `AI_PROVIDER=openai_api`，填入任意兼容接口（如 DeepSeek）的 `AI_API_KEY`、`AI_BASE_URL`、`AI_MODEL`。

> 🔒 安全说明：`.env` 与 `userdata/` 已被 `.gitignore` 忽略，永远不会被提交到 GitHub。

#### 第 3 步：双击运行 [`一键安装.bat`](./一键安装.bat)

脚本会自动完成依赖安装、前端构建、Python 环境初始化、桌面快捷方式 **「口喷区区」** 与 **开机静默自启** 配置。

---

## ⌨️ 日常使用速查

| 操作 | 效果 |
| :--- | :--- |
| 光标停在任意输入框 → 轻按 **`Alt`** 说话 → 再按 **`Alt`** | **日常对话模式**：去口癖、纠同音错字，自动上屏 |
| 光标停在 IDE / Agent 输入框 → 轻按 **右 `Ctrl`** 说话 → 再按 **右 `Ctrl`** | **AI 编程提示词模式**：提炼为精准结构化提示词，自动匹配工程库并上屏 |
| 点窗口右上角 **`—`** 或按 `Esc` | 隐藏窗口到右下角托盘（后台继续响应双热键） |
| 单击右下角托盘图标 / 右键托盘图标 | 唤出窗口 / 直达设置、历史记录、提示词目录或退出 |
| 双击 [`开启开机自启.bat`](./开启开机自启.bat) / [`关闭开机自启.bat`](./关闭开机自启.bat) | 随时开关开机静默自启 |

---

## 📚 内置 Prompt 模板库与知识库入口（`prompts/`）

* **[口喷工程库 · 12 条高阶 Prompt 独立条目库（自动匹配 + 原文锁死直出）](./prompts/library/README.md)**
* [高星 Prompt 仓库与模板清单](./prompts/高星Prompt仓库与模板清单.md)
* [00-日常对话.md](./prompts/00-日常对话.md)（`Alt` 专用）
* [01-AI编程通用结构化.md](./prompts/01-AI编程通用结构化.md)（右 `Ctrl` 默认）
* [02-前后端全栈开发.md](./prompts/02-前后端全栈开发.md)
* [03-Bug排查与修复.md](./prompts/03-Bug排查与修复.md)
* [04-多Agent协作任务拆解.md](./prompts/04-多Agent协作任务拆解.md)
* [glossary.txt](./prompts/glossary.txt)（专属术语热词表）

---

## 🙏 致谢

本项目基于 [yan5xu/ququ](https://github.com/yan5xu/ququ) 与阿里巴巴 [FunASR](https://github.com/modelscope/FunASR) / 阿里云百炼 Qwen-ASR 进行定制与 Windows 体验优化。
