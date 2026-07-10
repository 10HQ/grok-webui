# Contributing · 贡献指南

感谢你关注 **Grok Code WebUI**！任何 PR / Issue / 截图 / 翻译都欢迎。

## 开发环境

```bash
git clone https://github.com/10HQ/grok-webui.git
cd grok-webui
npm install
npm run dev
```

打开 http://localhost:5200  

需要本机已安装并登录 [Grok CLI](https://x.ai)。

## 目录结构

```
server/   Express + WebSocket + ACP 客户端
web/      React + Vite 前端
docs/     文档与资源
```

## 提交建议

- 小步提交，说明 **为什么改**
- UI 改动尽量附截图 / 录屏
- 不要提交 `node_modules/`、`web/dist/`、本地 `db.json`、密钥

## Issue 类型

- 🐛 Bug
- ✨ Feature
- 📖 Docs / 中英翻译
- 🎨 UI / UX

## 行为准则

保持友善。争议技术就事论事，不人身攻击。
