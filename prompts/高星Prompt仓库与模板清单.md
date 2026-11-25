# 高星 AI 编程与多 Agent 协作 Prompt 仓库清单（可并入个人知识库）

> 整理日期：2026-11-26  
> 适用人群：AI 编程新手 / 前后端全栈开发 / 多 Agent 协作编排（适配 T3 Code、Antigravity、Cursor、Claude Code）

---

## 一、精选高星 GitHub 仓库（可直接复用）

| 仓库 | 定位与核心价值 | 适合新手怎么用 |
| :--- | :--- | :--- |
| **[linshenkx/prompt-optimizer](https://github.com/linshenkx/prompt-optimizer)** | **口语转精准 Prompt 优化器**：把模糊的大白话自动扩写成结构化、带约束与边界条件的专业提示词。 | 解决“不知道怎么向 AI 提需求”；本目录 `01-AI编程通用结构化.md` 已吸收其核心思想。 |
| **[github/spec-kit](https://github.com/github/spec-kit)** | **GitHub 官方规范驱动开发（SDD）工具包**：固化 `Specify（规格）→ Plan（方案）→ Tasks（任务）→ Implement（实现）` 流程。 | 做前后端新功能时，先让 AI 输出数据模型 + 接口契约 + 页面交互并确认，再写代码，避免返工。 |
| **[obra/superpowers](https://github.com/obra/superpowers)** | **Agent 工程纪律与技能框架**：强制 AI 先写方案、系统化 Debug、TDD 测试验证、最小范围改动，防 AI 暴走乱改文件。 | 排查 Bug 或改核心逻辑时使用，要求 AI“先查根因、列方案、最小改动、跑验证”。 |
| **[PatrickJS/awesome-cursorrules](https://github.com/PatrickJS/awesome-cursorrules)** | **全技术栈规则与 Prompt 大全（40k+ Stars）**：涵盖 React / Next.js / Vue / TypeScript / Python / FastAPI / Go 等前后端规范模板。 | 新建前后端项目时，按技术栈直接抄一份规则放进项目根目录或系统提示词里。 |
| **[bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD)** | **多 Agent 敏捷协作框架**：把复杂项目拆给 PM、架构师、开发、QA 等角色分工协作，靠结构化 Story 交接防上下文漂移。 | 适合你的多 Bot / 多 Agent 协作场景，把大目标拆成明确角色、输入输出契约和验收标准。 |
| **[eyaltoledano/claude-task-master](https://github.com/eyaltoledano/claude-task-master)** | **AI 编程任务拆解与进度管理**：把大需求/PRD 拆成带依赖关系的小任务，防止长对话遗忘进度（Context Rot）。 | 晚上开目标模式或大项目长跑前，先让 AI 拆成可执行子任务清单并标明先后依赖。 |
| **[hesreallyhim/awesome-claude-code](https://github.com/hesreallyhim/awesome-claude-code)** | **Claude Code / Coding Agent 顶级资源导航**：汇集高星 Skills、Hooks、Subagents、工作流和最佳实践。 | 想扩展 Agent 能力或找现成工作流模板时直接在这里检索。 |

---

## 二、本目录内已沉淀的 5 套内置语音模板（蛐蛐直接读取）

| 文件名 | 触发快捷键 | 适用场景 | 核心来源思路 |
| :--- | :--- | :--- | :--- |
| `00-日常对话.md` | 单按 **`Alt`** | 微信、飞书、日常聊天与简短沟通 | 极简去口癖 + 纠错字，保留自然口语 |
| `01-AI编程通用结构化.md` | 单按 **左 `Ctrl`**（默认） | 通用 AI Coding 指令、长段口喷任务安排 | `prompt-optimizer` + `spec-kit` |
| `02-前后端全栈开发.md` | 左 `Ctrl`（可在设置切换） | 新增页面、改接口、联调前后端与数据表 | `spec-kit` + `awesome-cursorrules` |
| `03-Bug排查与修复.md` | 左 `Ctrl`（可在设置切换） | 报错排查、数据异常定位、最小改动修复 | `obra/superpowers` 系统化调试 |
| `04-多Agent协作任务拆解.md` | 左 `Ctrl`（可在设置切换） | 多 Bot / 多 Agent 协同、夜间目标模式编排 | `BMAD-METHOD` + `claude-task-master` |

---

## 三、后续并入知识库说明

整个 `E:\安装\QuQu\prompts\` 目录均为纯文本 Markdown / TXT 格式：
- `*.md`：可直接复制到 Obsidian / 个人知识库作为「Prompt 资产库」；
- `glossary.txt`：你的个人专属术语/热词纠偏表，可在蛐蛐设置页随时增删，修改后立即生效。
