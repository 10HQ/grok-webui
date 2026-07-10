# Grok Code WebUI

中文为主的 **Grok Agent 编程界面** / A Chinese-first web UI for the Grok coding agent.

在浏览器里管理项目与任务、流式对话、查看思考过程与工具调用、Git 变更，并一键提交推送到 GitHub。  
Browser-based workspace for Grok: projects, tasks, streaming chat, thoughts timeline, tools, diffs, and GitHub push.

---

## Features 功能

| 中文 | English |
|------|---------|
| 本地项目 / 任务线程 | Local projects & task threads |
| 流式对话 + **思考过程时间线** | Streaming + **thinking timeline** |
| 工具调用卡片（中文状态） | Tool-call cards (localized status) |
| 模型切换（列表 / 自定义 ID） | Model switcher (list / custom ID) |
| Token 用量（上下文 / 估算本轮） | Token usage (context / estimated turn) |
| Git 变更 + Diff 统计/行号/复制 | Git diff with stats, line nos, copy |
| GitHub 仓库浏览与克隆 | Browse & clone GitHub repos |
| 插件市场安装 / 启用 / 卸载 | Plugin marketplace |
| 实时语音转文字（Web Speech） | Real-time speech-to-text |
| 输入草稿按任务自动保存 | Per-task draft autosave |
| 记住上次项目 / 任务 | Restore last project & thread |
| 对话内搜索（Ctrl+F） | In-thread message search |
| 导出会话 Markdown（含思考） | Export Markdown (with thoughts) |
| Agent 全局池（刷新不杀进程） | Global agent pool (survive refresh) |
| Agent 启动重试 + 超时加固 | Agent start retry & longer RPC timeouts |
| 全中文 UI + 深/浅主题 | Full Chinese UI + dark/light |
| 推理强度切换 | Reasoning effort |
| @ 引用项目文件 | @ file mentions |
| 快捷键（新建/停止/搜索/设置…） | Keyboard shortcuts |

技术栈 / Stack: **Node.js + Express + WebSocket + React (Vite)**，通过 `grok agent stdio`（ACP）驱动本机 Grok。

版本 / Version: **1.6.0**

---

## Requirements 环境

- **Node.js** 20+
- 已安装并登录 **Grok CLI**（`~/.grok/bin/grok` 或环境变量 `GROK_BIN`）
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

Windows 也可双击 **`start.bat`**（会自动 build 前端并启动）。

生产 / Production:

```bash
npm run build -w web
npm run start -w server
```

---

## Usage 使用说明

1. **添加项目** — 本机目录，或从 GitHub 克隆  
2. **新建任务** — `Ctrl+N`，用中文描述目标并发送  
3. **思考 / 工具 / 回复** — 按时间线交错流式展示  
4. **右侧「变更」** — Diff 统计；填写说明后提交并推送  
5. **模型 / 语音 / 插件** — 输入区与侧栏入口  

### 常用快捷键

| 快捷键 | 作用 |
|--------|------|
| `Enter` / `Ctrl+Enter` | 发送 |
| `Shift+Enter` | 换行 |
| `Esc` | 停止生成 |
| `Ctrl+N` | 新建任务 |
| `Ctrl+L` | 聚焦输入框 |
| `Ctrl+F` | 搜索本任务消息 |
| `Ctrl+/` | 设置 |
| `Ctrl+Shift+L` | Agent 日志面板 |
| `@` + 文件名 | 引用项目文件 |

---

## Configuration 配置

| 环境变量 | 说明 |
|----------|------|
| `PORT` | 服务端口，默认 `5200` |
| `GROK_MODEL` | 默认模型 ID |
| `GROK_EFFORT` | 默认推理强度 `low` / `medium` / `high` |
| `GROK_BIN` | Grok CLI 可执行文件路径 |
| `GROK_WEBUI_DATA` | 数据目录（默认 `~/.grok-webui`） |
| `GITHUB_TOKEN` | GitHub API（无 `gh` 时） |

前端偏好（主题、effort、自动滚动、展开思考等）存在浏览器 `localStorage`。

---

## Development 开发

```bash
# 类型检查 + 构建前端
npm run typecheck

# 仅构建前端
npm run build -w web

# 仅跑后端（需已有 web/dist）
npm run start -w server
```

数据文件默认在：`%USERPROFILE%\.grok-webui\db.json`（Windows）或 `~/.grok-webui/db.json`。

---

## License

MIT — see [LICENSE](./LICENSE).
