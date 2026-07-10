<p align="center">
  <img src="docs/assets/banner.svg" alt="Grok Code WebUI" width="100%" />
</p>

<p align="center">
  <strong>浏览器里的 Grok Agent 工作台</strong><br/>
  Chinese-first web UI for the Grok coding agent — thoughts, tools, Git, voice.
</p>

<p align="center">
  <a href="https://github.com/10HQ/grok-webui/stargazers"><img src="https://img.shields.io/github/stars/10HQ/grok-webui?style=for-the-badge&logo=github&color=6ea8ff" alt="Stars" /></a>
  <a href="https://github.com/10HQ/grok-webui/blob/master/LICENSE"><img src="https://img.shields.io/github/license/10HQ/grok-webui?style=for-the-badge&color=8b7cff" alt="MIT" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-20%2B-3ecf8e?style=for-the-badge&logo=node.js&logoColor=white" alt="Node" /></a>
  <a href="https://x.ai/"><img src="https://img.shields.io/badge/Powered%20by-Grok%20CLI-e8eaf0?style=for-the-badge" alt="Grok" /></a>
  <img src="https://img.shields.io/badge/version-1.6.0-6ea8ff?style=for-the-badge" alt="Version" />
</p>

<p align="center">
  <a href="#-quick-start--30-秒启动">快速开始</a> ·
  <a href="#-why-not-just-the-terminal">为什么做</a> ·
  <a href="#-features">功能</a> ·
  <a href="#-keyboard-shortcuts">快捷键</a> ·
  <a href="docs/SHARE.md">如何传播</a> ·
  <a href="CONTRIBUTING.md">贡献</a>
</p>

---

## 🔥 一句话

> **Grok 在终端里很强，但写代码需要「看得见」的工作台。**  
> Grok Code WebUI 把 Agent、思考过程、工具、Git Diff、GitHub 推送收进一个中文浏览器界面。

**English:** A local, open-source browser workspace for [Grok CLI](https://x.ai) — streaming thoughts timeline, tool cards, Git commit/push, voice STT, plugins. Built for Chinese-first DX, works for everyone.

---

## ✨ Why not just the terminal?

| | 终端 Grok CLI | **Grok Code WebUI** |
|--|----------------|---------------------|
| 看思考过程 | 刷屏难回看 | **时间线折叠 / 流式展示** |
| 多任务 | 多个窗口 | 项目 + 任务侧栏 |
| Git | 自己敲命令 | Diff 统计 + 一键提交推送 |
| 协作感 | 纯日志 | Markdown、复制、导出会话 |
| 语音 | 无 | Web Speech 实时听写 |
| 上手 | 记命令 | 点开浏览器就写 |

对标思路：**不是替代 Grok**，而是给 Grok 一套 **Cursor / Codex Web 味的本地壳**，数据仍在你机器上。

---

## 🖼 Demo

> 📸 **求截图贡献**：跑起来后截一张主界面发 PR 到 `docs/assets/`，README 会第一时间挂上。  
> Until then, the banner above is the visual identity — real screenshots welcome.

<!-- 有截图后取消注释：
<p align="center">
  <img src="docs/assets/screenshot-dark.png" width="90%" alt="Main UI" />
</p>
-->

```
思考中 → 工具 list_dir / git → 改代码 → 右侧 Diff +N −M → 提交并推送
```

---

## 🚀 Quick Start · 30 秒启动

### 前提

1. **Node.js 20+**
2. 已安装并登录 **Grok CLI**（`grok` 在 PATH，或设置 `GROK_BIN`）

### 安装运行

```bash
git clone https://github.com/10HQ/grok-webui.git
cd grok-webui
npm install
npm run dev
```

打开 **http://localhost:5200/**

**Windows：** 双击 `start.bat`（自动 build + 启动）。

<details>
<summary>生产模式 Production</summary>

```bash
npm run build -w web
npm run start -w server
```

</details>

---

## 🧩 Features

- **思考过程时间线** — 思考 / 工具 / 回复按真实顺序流式交错，默认展开  
- **Agent 全局池** — 刷新页面不杀正在跑的任务；启动失败自动重试  
- **Git 工作流** — 变更列表、Diff 行号与统计、提交 / 推送 / 提交并推送  
- **GitHub 集成** — 浏览仓库、一键克隆成项目  
- **模型 & 推理强度** — 列表选择或自定义 ID；low / medium / high  
- **Token 面板** — 上下文占用实时显示（ACP 无明细时自动估算）  
- **语音输入** — Chrome / Edge Web Speech  
- **插件市场** — 安装 / 启用 / 卸载 Grok 插件  
- **草稿 & 记忆** — 按任务自动存草稿；记住上次项目与任务  
- **对话搜索** — `Ctrl+F` 过滤本任务消息  
- **深色 / 浅色主题** — 本地偏好，不上传云端  

Stack: **Express + WebSocket + React (Vite)** · Protocol: **Grok ACP stdio**

---

## ⌨️ Keyboard shortcuts

| Key | Action |
|-----|--------|
| `Enter` / `Ctrl+Enter` | 发送 Send |
| `Shift+Enter` | 换行 Newline |
| `Esc` | 停止 Stop agent |
| `Ctrl+N` | 新任务 New task |
| `Ctrl+L` | 聚焦输入 Focus composer |
| `Ctrl+F` | 搜索消息 Search thread |
| `Ctrl+/` | 设置 Settings |
| `Ctrl+Shift+L` | Agent 日志 Logs |
| `@file` | 引用项目文件 Mention file |

---

## ⚙️ Configuration

| Env | Default | Meaning |
|-----|---------|---------|
| `PORT` | `5200` | HTTP 端口 |
| `GROK_MODEL` | `grok-4.5` | 默认模型 |
| `GROK_EFFORT` | — | `low` / `medium` / `high` |
| `GROK_BIN` | `~/.grok/bin/grok` | CLI 路径 |
| `GROK_WEBUI_DATA` | `~/.grok-webui` | 本地数据目录 |
| `GITHUB_TOKEN` | — | 无 `gh` 时的 GitHub API |

数据默认：`%USERPROFILE%\.grok-webui\db.json`（Windows）/ `~/.grok-webui/db.json`。

---

## 🗺 Roadmap · 欢迎 PR

- [ ] 官方截图 / 短视频 Demo
- [ ] 多语言 i18n 完整包
- [ ] 会话分享只读链接（可选本地）
- [ ] Docker 一键镜像
- [ ] 更细的 Token 账单（待 ACP 开放字段）

有想法？直接开 [Issue](https://github.com/10HQ/grok-webui/issues) 或 [PR](https://github.com/10HQ/grok-webui/pulls)。

---

## ⭐ Star History

如果这个项目帮到你，点一颗 **Star** 就是最大的支持 —— 让更多用 Grok 写代码的人能搜到它。

[![Star History Chart](https://api.star-history.com/svg?repos=10HQ/grok-webui&type=Date)](https://star-history.com/#10HQ/grok-webui&Date)

---

## 📣 让更多人看到

实用传播清单见 **[docs/SHARE.md](docs/SHARE.md)**（中英发帖模板、V2EX / Reddit / HN 建议）。

贡献流程见 **[CONTRIBUTING.md](CONTRIBUTING.md)**。

---

## ⚠️ Disclaimer

本项目是 **社区开源 WebUI**，通过本机 Grok CLI 工作，**非 xAI 官方产品**。  
使用需遵守 Grok / xAI 服务条款。密钥与代码始终在你本机。

---

## License

[MIT](./LICENSE) · Made for the Grok community with ☕
