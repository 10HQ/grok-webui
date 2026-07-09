# Grok Code WebUI

中文为主的 **Grok Agent 编程界面** / A Chinese-first web UI for the Grok coding agent.

在浏览器里管理项目与任务、流式对话、查看工具调用与 Git 变更，并一键提交推送到 GitHub。  
Browser-based workspace for Grok: projects, tasks, streaming chat, tool cards, diffs, and GitHub push.

---

## Features 功能

| 中文 | English |
|------|---------|
| 本地项目 / 任务线程 | Local projects & task threads |
| 流式对话 + 思考过程 | Streaming replies & thoughts |
| 工具调用卡片 | Tool-call cards |
| 模型切换（列表 / 自定义 ID） | Model switcher (list / custom ID) |
| Token 用量明示（上下文 / 本轮 / 累计） | Explicit token usage (context / turn / totals) |
| Git 变更 + Diff + 提交推送 | Git changes, diff, commit & push |
| GitHub 仓库浏览与克隆 | Browse & clone GitHub repos |
| 插件市场安装 / 启用 / 卸载 | Plugin marketplace install / enable / remove |
| 实时语音转文字（Web Speech） | Real-time speech-to-text |
| 全中文 UI | Full Chinese UI |
| 深色/浅色主题 | Dark / light theme |
| 推理强度切换 | Reasoning effort |
| @ 引用项目文件 | @ file mentions |
| 导出会话 Markdown | Export chat as Markdown |
| 消息一键复制 | Copy messages |
| 删除项目/任务 | Delete projects & threads |
| Agent 日志面板 | Agent log panel |
| 快捷键 Ctrl+Enter / Esc | Keyboard shortcuts |

技术栈 / Stack: **Node.js + Express + WebSocket + React (Vite)**，通过 `grok agent stdio`（ACP）驱动本机 Grok。

版本 / Version: **1.3.0**

---

## Requirements 环境

- **Node.js** 20+
- 已安装并登录 **Grok CLI**（`~/.grok/bin/grok`）
- 可选：`git`、`gh` / `GITHUB_TOKEN`（GitHub 相关功能）

---

## Quick Start 快速开始

```bash
cd grok-webui
npm install
npm run dev
```

浏览器打开 / Open: **http://localhost:5200/**

> `npm run dev` 会先构建前端，再启动单端口服务（API + WebSocket + 静态页面）。  
> Builds the web app, then serves everything on one port.

生产 / Production:

```bash
npm run build -w web
npm run start -w server
```

---

## Usage 使用说明

1. **添加项目** — 本机目录，或从 GitHub 克隆  
   Add a local folder, or clone from GitHub.
2. **新建任务** — 用中文描述目标并发送  
   Create a task, describe the goal, send.
3. **右侧「变更」** — 看 Diff；填写说明后「提交并推送」  
   View diffs; commit & push with a message.
4. **模型 / 语音 / 插件** — 输入区与侧栏入口  
   Model picker, voice STT, and plugin manager.

---

## Configuration 配置

| 变量 Env | 说明 Description | 默认 Default |
|----------|------------------|--------------|
| `PORT` | 服务端口 Server port | `5200` |
| `GROK_BIN` | grok 可执行文件路径 Path to grok binary | `~/.grok/bin/grok(.exe)` |
| `GROK_MODEL` | 默认模型 Default model | `grok-4.5` |
| `GROK_WEBUI_DATA` | 项目/任务数据目录 Data directory | `~/.grok-webui` |
| `GITHUB_TOKEN` / `GH_TOKEN` | GitHub API / push 凭据 Credentials | （可选 optional） |

数据文件 / Data file: `~/.grok-webui/db.json`（项目与任务元数据 / project & thread metadata）。

---

## Architecture 架构

```
Browser ──WebSocket/REST──► Node server (:5200) ──ACP stdio──► grok agent
```

- REST：项目、任务、文件树、Git、GitHub、插件、模型列表  
- WebSocket：`prompt` 流式推送文本 / 思考 / 工具 / Token 用量  

---

## Scripts 脚本

```bash
npm run dev          # build web + start server
npm run build -w web # frontend production build only
npm run start -w server
```

---

## Notes 说明

- 需要本机已登录 Grok；Agent 在所选项目目录下读写与执行命令。  
  Grok must be logged in locally; the agent runs tools in the selected project directory.
- Token 用量来自 Agent 会话 `_meta`，为**会话/任务级**统计，不是账户账单总览。  
  Token stats are per session/task from agent `_meta`, not full account billing.
- 语音识别依赖浏览器 Web Speech API（建议 Chrome / Edge）。  
  Speech requires Web Speech API (Chrome / Edge recommended).

---

## Changelog

### 1.3.0
- Robust WebSocket: exponential backoff, heartbeat, offline queue  
- Agent prompt timeout (15 min) + disconnect unlocks stuck `running`  
- Toast notifications; project/thread filters  
- Memoized messages; typing indicator; usage panel component  
- Force stop / force idle recovery  

### 1.2.0
- Settings: theme, reasoning effort, auto-scroll, logs  
- Token usage; model picker; @file; export MD; copy; delete  
- GitHub clone/push, plugins, voice STT, MIT license

## License 许可

MIT — see [LICENSE](./LICENSE).
