import express from "express";
import cors from "cors";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { randomUUID } from "node:crypto";
import { store, type ThreadMessage, type TimelineItem, type ToolEvent } from "./store.js";
import { AcpClient } from "./acp-client.js";
import {
  listTree,
  readTextFile,
  gitStatus,
  gitDiff,
  gitRemote,
  gitCommit,
  gitPush,
  gitCommitAndPush,
  searchFiles,
} from "./fs-api.js";
import {
  getGithubStatus,
  listRepos,
  cloneRepo,
  defaultCloneParent,
} from "./github.js";
import * as plugins from "./plugins.js";
import { listModels } from "./models.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5200);
const WEB_DIST = path.resolve(__dirname, "../../web/dist");

function main() {
  if (!fs.existsSync(path.join(WEB_DIST, "index.html"))) {
    console.error("[grok-webui] 未找到前端构建产物 web/dist/index.html");
    console.error("[grok-webui] 请先执行: npm run build -w web");
    process.exit(1);
  }

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "4mb" }));

  app.get("/api/health", async (_req, res) => {
    try {
      const { defaultId } = await listModels();
      res.json({
        ok: true,
        name: "grok-webui",
        version: "1.6.0",
        model: process.env.GROK_MODEL || defaultId,
        port: PORT,
        uptime: process.uptime(),
      });
    } catch {
      res.json({
        ok: true,
        name: "grok-webui",
        version: "1.6.0",
        model: process.env.GROK_MODEL || "grok-4.5",
        port: PORT,
        uptime: process.uptime(),
      });
    }
  });

  app.get("/api/models", async (_req, res) => {
    try {
      res.json(await listModels());
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/projects", (_req, res) => {
    try {
      res.json(store.listProjects());
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/projects", (req, res) => {
    try {
      const { name, cwd } = req.body || {};
      if (!cwd || typeof cwd !== "string") {
        res.status(400).json({ error: "需要 cwd（本机目录绝对路径）" });
        return;
      }
      const resolved = path.resolve(cwd);
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
        res.status(400).json({ error: `目录不存在: ${resolved}` });
        return;
      }
      res.json(store.addProject(name || path.basename(resolved), resolved));
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.patch("/api/projects/:id", (req, res) => {
    try {
      const p = store.updateProject(req.params.id, {
        name: req.body?.name,
        cwd: req.body?.cwd,
      });
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      res.json(p);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.delete("/api/projects/:id", (req, res) => {
    try {
      store.removeProject(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/projects/:id/threads", (req, res) => {
    try {
      res.json(store.listThreads(req.params.id));
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/projects/:id/threads", (req, res) => {
    try {
      const project = store.getProject(req.params.id);
      if (!project) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      res.json(store.createThread(project.id, req.body?.title || "新任务"));
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/threads/:id", (req, res) => {
    try {
      const t = store.getThread(req.params.id);
      if (!t) {
        res.status(404).json({ error: "任务不存在" });
        return;
      }
      res.json(t);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.patch("/api/threads/:id", (req, res) => {
    try {
      const patch: Record<string, unknown> = {};
      if (typeof req.body?.title === "string") patch.title = req.body.title.trim() || "新任务";
      if (typeof req.body?.modelId === "string") patch.modelId = req.body.modelId;
      const t = store.updateThread(req.params.id, patch);
      if (!t) {
        res.status(404).json({ error: "任务不存在" });
        return;
      }
      res.json(t);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.delete("/api/threads/:id", (req, res) => {
    try {
      const ok = store.deleteThread(req.params.id);
      if (!ok) {
        res.status(404).json({ error: "任务不存在" });
        return;
      }
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/threads/:id/export", (req, res) => {
    try {
      const md = store.exportThreadMarkdown(req.params.id);
      if (!md) {
        res.status(404).json({ error: "任务不存在" });
        return;
      }
      const t = store.getThread(req.params.id);
      const filename = `${(t?.title || "chat").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60)}.md`;
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
      res.send(md);
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/projects/:id/tree", (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      res.json({ cwd: p.cwd, tree: listTree(p.cwd, Number(req.query.depth || 3)) });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/projects/:id/file", (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      const rel = String(req.query.path || "");
      if (!p || !rel) {
        res.status(400).json({ error: "参数错误" });
        return;
      }
      res.json({ path: rel, content: readTextFile(p.cwd, rel) });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.get("/api/projects/:id/search-files", (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      const q = String(req.query.q || "");
      res.json({ files: searchFiles(p.cwd, q, 40) });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/projects/:id/git", async (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      res.json(await gitStatus(p.cwd));
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/projects/:id/diff", async (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      const file = req.query.path ? String(req.query.path) : undefined;
      res.json({ diff: await gitDiff(p.cwd, file) });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/projects/:id/git/remote", async (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      res.json(await gitRemote(p.cwd));
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/projects/:id/git/commit", async (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      const message = String(req.body?.message || "").trim();
      const paths = Array.isArray(req.body?.paths) ? req.body.paths.map(String) : undefined;
      const result = await gitCommit(p.cwd, message, { paths });
      res.json(result);
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/projects/:id/git/push", async (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      const result = await gitPush(p.cwd);
      res.json(result);
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/projects/:id/git/commit-push", async (req, res) => {
    try {
      const p = store.getProject(req.params.id);
      if (!p) {
        res.status(404).json({ error: "项目不存在" });
        return;
      }
      const message = String(req.body?.message || "").trim();
      if (!message) {
        res.status(400).json({ error: "需要 message（提交说明）" });
        return;
      }
      const result = await gitCommitAndPush(p.cwd, message);
      res.json(result);
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // —— GitHub ——
  app.get("/api/github/status", async (_req, res) => {
    try {
      res.json(await getGithubStatus());
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/github/repos", async (req, res) => {
    try {
      const page = Number(req.query.page || 1);
      const query = req.query.q ? String(req.query.q) : undefined;
      res.json(await listRepos({ page, query }));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/github/clone", async (req, res) => {
    try {
      const { clone_url, full_name, name, target_parent } = req.body || {};
      if (!clone_url) {
        res.status(400).json({ error: "需要 clone_url" });
        return;
      }
      const parent = target_parent || defaultCloneParent();
      const folder =
        name ||
        (full_name ? String(full_name).split("/").pop() : undefined) ||
        undefined;
      const { cwd } = await cloneRepo({
        cloneUrl: String(clone_url),
        targetDir: parent,
        name: folder,
      });
      const projectName =
        full_name || name || path.basename(cwd);
      const project = store.addProject(String(projectName), cwd);
      res.json({ project, cwd });
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.get("/api/github/clone-parent", (_req, res) => {
    res.json({ path: defaultCloneParent() });
  });

  // —— 插件（包装 grok plugin CLI）——
  app.get("/api/plugins", async (_req, res) => {
    try {
      const [installed, available] = await Promise.all([
        plugins.listInstalled(),
        plugins.listAvailable().catch(() => [] as plugins.PluginItem[]),
      ]);
      res.json({ installed, available });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/plugins/available", async (_req, res) => {
    try {
      res.json({ plugins: await plugins.listAvailable() });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.get("/api/plugins/details/:name", async (req, res) => {
    try {
      res.json(await plugins.pluginDetails(req.params.name));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/plugins/install", async (req, res) => {
    try {
      const source = String(req.body?.source || "").trim();
      const trust = req.body?.trust !== false;
      res.json(await plugins.installPlugin(source, trust));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/plugins/uninstall", async (req, res) => {
    try {
      const name = String(req.body?.name || "").trim();
      res.json(await plugins.uninstallPlugin(name));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/plugins/enable", async (req, res) => {
    try {
      res.json(await plugins.enablePlugin(String(req.body?.name || "")));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/plugins/disable", async (req, res) => {
    try {
      res.json(await plugins.disablePlugin(String(req.body?.name || "")));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/plugins/update", async (req, res) => {
    try {
      const name = req.body?.name ? String(req.body.name) : undefined;
      res.json(await plugins.updatePlugins(name));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.get("/api/plugins/marketplace", async (_req, res) => {
    try {
      res.json({ sources: await plugins.marketplaceList() });
    } catch (e) {
      res.status(500).json({ error: String(e) });
    }
  });

  app.post("/api/plugins/marketplace/add", async (req, res) => {
    try {
      res.json(await plugins.marketplaceAdd(String(req.body?.url || "")));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/plugins/marketplace/remove", async (req, res) => {
    try {
      res.json(await plugins.marketplaceRemove(String(req.body?.url || "")));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  app.post("/api/plugins/marketplace/update", async (req, res) => {
    try {
      const name = req.body?.name ? String(req.body.name) : undefined;
      res.json(await plugins.marketplaceUpdate(name));
    } catch (e) {
      res.status(400).json({ error: String(e) });
    }
  });

  // 纯静态前端 — 无 Vite HMR，不会整页循环刷新
  app.use(express.static(WEB_DIST, { index: false, maxAge: 0 }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/ws")) return next();
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    res.sendFile(path.join(WEB_DIST, "index.html"));
  });

  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error("[api error]", err);
      res.status(500).json({ error: err?.message || String(err) });
    }
  );

  const server = http.createServer(app);

  // 只用 noServer，手动处理 /ws upgrade，避免抢占其它连接
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    clientTracking: true,
    maxPayload: 8 * 1024 * 1024,
  });

  server.on("upgrade", (req, socket, head) => {
    const url = (req.url || "").split("?")[0];
    if (url !== "/ws") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;

  type UsageState = {
    contextUsed: number;
    contextSize: number;
    lastInput: number;
    lastOutput: number;
    lastReasoning: number;
    lastCached: number;
    lastTotal: number;
    sumInput: number;
    sumOutput: number;
    sumReasoning: number;
    sumCached: number;
    turns: number;
    modelId?: string;
  };

  // 全局 Agent 池：WebSocket 重连/刷新页面不会杀掉正在跑的 agent
  const globalAgents = new Map<string, AcpClient>();
  const globalUsage = new Map<string, UsageState>();
  const clients = new Set<WebSocket>();

  type ClientState = {
    ws: WebSocket;
  };

  function emptyUsage(contextSize = 0): UsageState {
    return {
      contextUsed: 0,
      contextSize,
      lastInput: 0,
      lastOutput: 0,
      lastReasoning: 0,
      lastCached: 0,
      lastTotal: 0,
      sumInput: 0,
      sumOutput: 0,
      sumReasoning: 0,
      sumCached: 0,
      turns: 0,
    };
  }

  function broadcast(type: string, payload: unknown) {
    const data = JSON.stringify({ type, payload });
    for (const c of clients) {
      if (c.readyState === c.OPEN) {
        try {
          c.send(data);
        } catch {
          /* ignore */
        }
      }
    }
  }

  /** 每线程本轮开始时的上下文占用，用于没有 input/output 明细时估算 */
  const turnStartTokens = new Map<string, number>();

  function applyUsage(
    threadId: string,
    u: {
      phase?: string;
      totalTokens?: number;
      inputTokens?: number;
      outputTokens?: number;
      cachedReadTokens?: number;
      reasoningTokens?: number;
      contextSize?: number;
      modelId?: string;
      /** 无官方明细时，用助手回复长度估算输出 token */
      estimateOutputFromChars?: number;
    }
  ) {
    let cur = globalUsage.get(threadId);
    if (!cur) {
      cur = emptyUsage(u.contextSize || 0);
      globalUsage.set(threadId, cur);
    }
    if (u.contextSize && u.contextSize > 0) cur.contextSize = u.contextSize;
    if (u.modelId) cur.modelId = u.modelId;
    if (u.totalTokens != null) {
      cur.contextUsed = u.totalTokens;
      cur.lastTotal = u.totalTokens;
    }
    if (u.phase === "turn_end") {
      let input = u.inputTokens;
      let output = u.outputTokens;
      // ACP 往往只给 totalTokens：用「本轮上下文起点 + 回复字符估算」补明细
      if (output == null && u.estimateOutputFromChars != null && u.estimateOutputFromChars > 0) {
        output = Math.max(1, Math.ceil(u.estimateOutputFromChars / 4));
      }
      if (input == null) {
        const start = turnStartTokens.get(threadId);
        if (start != null && cur.contextUsed > 0) {
          // 起点≈本轮 prompt 侧占用；终点-起点 里含输出与工具结果
          input = start;
          if (output == null && cur.contextUsed >= start) {
            output = Math.max(0, cur.contextUsed - start);
          }
        }
      }
      if (input != null) {
        cur.lastInput = input;
        cur.sumInput += input;
      }
      if (output != null) {
        cur.lastOutput = output;
        cur.sumOutput += output;
      }
      if (u.reasoningTokens != null) {
        cur.lastReasoning = u.reasoningTokens;
        cur.sumReasoning += u.reasoningTokens;
      }
      if (u.cachedReadTokens != null) {
        cur.lastCached = u.cachedReadTokens;
        cur.sumCached += u.cachedReadTokens;
      }
      if (u.totalTokens != null) cur.contextUsed = u.totalTokens;
      cur.turns += 1;
      turnStartTokens.delete(threadId);
    } else {
      if (u.inputTokens != null) cur.lastInput = u.inputTokens;
      if (u.outputTokens != null) cur.lastOutput = u.outputTokens;
      if (u.reasoningTokens != null) cur.lastReasoning = u.reasoningTokens;
      if (u.cachedReadTokens != null) cur.lastCached = u.cachedReadTokens;
    }
    store.updateThread(threadId, { usage: { ...cur } });
    broadcast("usage", { threadId, usage: { ...cur } });
  }

  function send(ws: WebSocket, type: string, payload: unknown) {
    if (ws.readyState === ws.OPEN) {
      try {
        ws.send(JSON.stringify({ type, payload }));
      } catch {
        /* ignore */
      }
    }
  }

  // 启动时把上次崩溃遗留的 running 任务清掉
  try {
    for (const t of store.listProjects().flatMap((p) => store.listThreads(p.id))) {
      if (t.status === "running") {
        const messages = t.messages.map((m) =>
          m.role === "assistant" && m.status === "streaming"
            ? { ...m, status: "error" as const, error: "服务重启，任务已中断" }
            : m
        );
        store.updateThread(t.id, { status: "idle", messages });
        console.log(`[grok-webui] 重置卡住的任务: ${t.id} ${t.title}`);
      }
    }
  } catch (e) {
    console.error("[grok-webui] 重置 running 任务失败", e);
  }

  wss.on("connection", (ws) => {
    const state: ClientState = { ws };
    clients.add(ws);
    const connectedAt = Date.now();
    console.log(
      `[grok-webui] 客户端连接 (共 ${clients.size}) Agent存活=${globalAgents.size}`
    );
    send(ws, "hello", {
      message: "已连接 Grok WebUI（Agent 全局池，刷新不会杀进程）",
      model: process.env.GROK_MODEL || "grok-4.5",
      agents: [...globalAgents.keys()],
    });

    // 个别浏览器会 idle 断线；收到 ping 立刻 pong
    ws.on("pong", () => {
      /* ok */
    });

    ws.on("message", async (raw) => {
      let msg: { type: string; payload?: any };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        send(ws, "error", { message: "无效 JSON" });
        return;
      }
      try {
        if (msg.type === "ping") {
          send(ws, "pong", { t: Date.now() });
          return;
        }
        if (msg.type === "prompt") {
          await handlePrompt(state, msg.payload);
          return;
        }
        if (msg.type === "cancel") {
          const threadId = msg.payload?.threadId as string;
          const agent = globalAgents.get(threadId);
          if (agent) {
            try {
              await agent.cancel();
            } catch {
              /* ignore */
            }
            try {
              await agent.stop();
            } catch {
              /* ignore */
            }
            globalAgents.delete(threadId);
          }
          const live = store.getThread(threadId);
          if (live) {
            const messages = live.messages.map((m) =>
              m.role === "assistant" && m.status === "streaming"
                ? { ...m, status: "error" as const, error: "已停止" }
                : m
            );
            store.updateThread(threadId, { status: "idle", messages });
          } else {
            store.updateThread(threadId, { status: "idle" });
          }
          broadcast("thread_status", { threadId, status: "idle" });
          broadcast("agent_log", {
            threadId,
            level: "info",
            text: "任务已停止并解锁",
          });
          return;
        }

        // force_idle：只解锁状态，不杀仍在工作的 agent（避免误伤）
        // 若 payload.kill === true 才真正停止
        if (msg.type === "force_idle") {
          const threadId = msg.payload?.threadId as string;
          if (!threadId) return;
          const kill = msg.payload?.kill === true;
          if (kill) {
            const agent = globalAgents.get(threadId);
            if (agent) {
              try {
                await agent.stop();
              } catch {
                /* ignore */
              }
              globalAgents.delete(threadId);
            }
          }
          // 仅当没有活 agent，或明确 kill 时解锁
          if (kill || !globalAgents.has(threadId)) {
            store.updateThread(threadId, { status: "idle" });
            broadcast("thread_status", { threadId, status: "idle" });
          }
        }
      } catch (e) {
        console.error("[ws]", e);
        send(ws, "error", { message: String(e) });
      }
    });

    ws.on("close", (code, reason) => {
      // 关键：不断开 Agent！只注销本浏览器连接
      clients.delete(ws);
      const lived = ((Date.now() - connectedAt) / 1000).toFixed(1);
      // 短连接（<2s）多半是重复开页/预检，降噪
      if (Number(lived) >= 2 || globalAgents.size > 0) {
        console.log(
          `[grok-webui] 客户端断开 ${lived}s code=${code} 剩余连接=${clients.size} Agent=${globalAgents.size}${
            reason?.length ? ` reason=${reason.toString()}` : ""
          }`
        );
      }
    });

    ws.on("error", (err) => {
      console.warn(`[grok-webui] WS error: ${err.message}`);
    });
  });

  async function handlePrompt(
    state: ClientState,
    payload: { threadId: string; text: string; model?: string; effort?: string }
  ) {
    const { threadId, text, model, effort } = payload || {};
    if (!threadId || !text?.trim()) {
      send(state.ws, "error", { message: "缺少 threadId 或 text" });
      return;
    }

    const thread = store.getThread(threadId);
    if (!thread) {
      send(state.ws, "error", { message: "任务不存在" });
      return;
    }
    const project = store.getProject(thread.projectId);
    if (!project) {
      send(state.ws, "error", { message: "项目不存在" });
      return;
    }

    const userMsg: ThreadMessage = {
      id: randomUUID(),
      role: "user",
      text: text.trim(),
      ts: new Date().toISOString(),
    };
    store.appendMessage(threadId, userMsg);
    broadcast("message", { threadId, message: userMsg });

    const asstId = randomUUID();
    const asstMsg: ThreadMessage = {
      id: asstId,
      role: "assistant",
      text: "",
      thoughts: "",
      tools: [],
      timeline: [],
      ts: new Date().toISOString(),
      status: "streaming",
    };
    store.appendMessage(threadId, asstMsg);
    store.updateThread(threadId, { status: "running" });
    // 记录本轮开始时上下文，供结束后估算输入/输出
    {
      const curU = globalUsage.get(threadId);
      turnStartTokens.set(threadId, curU?.contextUsed ?? 0);
    }
    broadcast("message", { threadId, message: asstMsg });
    broadcast("thread_status", { threadId, status: "running" });

    const { defaultId } = await listModels().catch(() => ({
      defaultId: process.env.GROK_MODEL || "grok-4.5",
    }));
    const wantModel = (model || process.env.GROK_MODEL || defaultId).trim();
    const wantEffort = (effort || process.env.GROK_EFFORT || "").trim() || null;
    store.updateThread(threadId, { modelId: wantModel });

    let agent = globalAgents.get(threadId);
    // 模型/推理强度切换：停掉旧 agent
    if (
      agent &&
      agent.isReady() &&
      (agent.getModel() !== wantModel || (agent.getEffort() || null) !== wantEffort)
    ) {
      broadcast("agent_log", {
        threadId,
        level: "info",
        text: `切换模型/推理 ${agent.getModel()} → ${wantModel}`,
      });
      await agent.stop();
      globalAgents.delete(threadId);
      agent = undefined;
    }

    if (!agent || !agent.isReady()) {
      if (agent) await agent.stop();
      const next = new AcpClient({
        cwd: project.cwd,
        model: wantModel,
        alwaysApprove: true,
        effort: wantEffort,
      });
      agent = next;
      globalAgents.set(threadId, next);

      // 事件一律 broadcast，刷新页面后仍能收到
      agent.on("log", (log) => broadcast("agent_log", { threadId, ...log }));
      agent.on("exit", (info) => {
        globalAgents.delete(threadId);
        const live = store.getThread(threadId);
        if (live?.status === "running") {
          const sig = info?.signal ? ` signal=${info.signal}` : "";
          const code = info?.code != null ? ` code=${info.code}` : "";
          const friendly =
            info?.signal === "SIGTERM" || info?.signal === "SIGKILL"
              ? "Agent 被停止（SIGTERM）。若非手动点停止，可能是旧逻辑在断线时杀进程——请更新后重试。"
              : `Agent 进程退出${code}${sig}`;
          const messages = live.messages.map((m) =>
            m.role === "assistant" && m.status === "streaming"
              ? { ...m, status: "error" as const, error: friendly }
              : m
          );
          store.updateThread(threadId, { status: "idle", messages });
          broadcast("thread_status", { threadId, status: "idle" });
          broadcast("error", { threadId, message: friendly });
        }
        broadcast("agent_log", {
          threadId,
          level: "exit",
          text: `agent 退出 code=${info?.code} signal=${info?.signal}`,
        });
      });
      agent.on("usage", (u) => applyUsage(threadId, u));
      agent.on("ready", (info: { contextSize?: number; modelId?: string }) => {
        if (info.contextSize) {
          applyUsage(threadId, {
            phase: "stream",
            contextSize: info.contextSize,
            modelId: info.modelId,
          });
        }
      });

      agent.on("update", (update) => {
        const live = store.getThread(threadId);
        if (!live) return;
        const msg = [...live.messages]
          .reverse()
          .find((m) => m.role === "assistant" && m.status === "streaming");
        if (!msg || msg.role !== "assistant") return;

        if (!msg.timeline) msg.timeline = [];
        const tl = msg.timeline as TimelineItem[];

        const pushOrAppend = (kind: "thought" | "text", chunk: string) => {
          if (!chunk) return;
          const last = tl[tl.length - 1];
          if (last && last.kind === kind) {
            last.text += chunk;
          } else {
            tl.push({ id: randomUUID(), kind, text: chunk });
          }
        };

        const su = update.sessionUpdate;
        if (su === "agent_message_chunk") {
          const chunk = update.content?.text || "";
          msg.text += chunk;
          pushOrAppend("text", chunk);
          broadcast("chunk", { threadId, messageId: msg.id, kind: "text", text: chunk });
        } else if (su === "agent_thought_chunk") {
          const chunk = update.content?.text || "";
          msg.thoughts += chunk;
          pushOrAppend("thought", chunk);
          broadcast("chunk", {
            threadId,
            messageId: msg.id,
            kind: "thought",
            text: chunk,
          });
        } else if (su === "tool_call") {
          const tool: ToolEvent = {
            id: update.toolCallId || randomUUID(),
            title: update.title || update.kind || "工具调用",
            kind: update.kind,
            status: update.status || "running",
            input: update.rawInput,
            paths: ((update.locations || []) as Array<{ path?: string }>)
              .map((l) => l.path || "")
              .filter(Boolean),
            ts: new Date().toISOString(),
          };
          msg.tools.push(tool);
          tl.push({ id: randomUUID(), kind: "tool", toolId: tool.id });
          broadcast("tool", { threadId, messageId: msg.id, tool, action: "start" });
        } else if (su === "tool_call_update") {
          const tool =
            msg.tools.find((t) => t.id === update.toolCallId) ||
            msg.tools[msg.tools.length - 1];
          if (tool) {
            if (update.status) tool.status = update.status;
            if (update.rawOutput !== undefined) tool.output = update.rawOutput;
            if (update.content !== undefined) tool.output = update.content;
            broadcast("tool", { threadId, messageId: msg.id, tool, action: "update" });
          }
        } else if (su === "plan") {
          msg.plan = ((update.entries || []) as Array<{ content?: string; status?: string }>).map(
            (e) => ({
              content: e.content || "",
              status: e.status,
            })
          );
          const last = tl[tl.length - 1];
          if (last && last.kind === "plan") {
            last.entries = msg.plan;
          } else {
            tl.push({ id: randomUUID(), kind: "plan", entries: msg.plan });
          }
          broadcast("plan", { threadId, messageId: msg.id, plan: msg.plan });
        }
        store.replaceMessages(threadId, live.messages);
      });

      try {
        await agent.start();
        store.updateThread(threadId, { agentSessionId: agent.getSessionId() });
        broadcast("agent_ready", {
          threadId,
          sessionId: agent.getSessionId(),
          model: wantModel,
        });
      } catch (e) {
        globalAgents.delete(threadId);
        msgFail(threadId, asstId, `启动 Agent 失败: ${e}`);
        return;
      }
    }

    try {
      const models = await listModels().catch(() => null);
      const m = models?.models.find((x) => x.id === wantModel);
      if (m?.context_window) {
        applyUsage(threadId, {
          phase: "stream",
          contextSize: m.context_window,
          modelId: wantModel,
        });
      }

      await agent.prompt(text.trim());
      const live = store.getThread(threadId);
      const msg = live?.messages.find((m) => m.id === asstId);
      if (msg && msg.role === "assistant") {
        msg.status = "done";
        store.replaceMessages(threadId, live!.messages);
      }
      // 若 ACP 未在 result._meta 里触发 turn_end，这里补一刀（避免 turns/IO 一直 0）
      if (turnStartTokens.has(threadId)) {
        const cur = globalUsage.get(threadId);
        const textLen =
          (msg && msg.role === "assistant" ? (msg.text || "").length : 0) +
          (msg && msg.role === "assistant" ? (msg.thoughts || "").length : 0);
        applyUsage(threadId, {
          phase: "turn_end",
          totalTokens: cur?.contextUsed,
          estimateOutputFromChars: textLen || undefined,
        });
      }
      store.updateThread(threadId, { status: "idle" });
      broadcast("message_done", {
        threadId,
        messageId: asstId,
        usage: globalUsage.get(threadId) || null,
      });
      broadcast("thread_status", { threadId, status: "idle" });
      const git = await gitStatus(project.cwd);
      broadcast("git", { projectId: project.id, ...git });
    } catch (e) {
      const err = String(e);
      // 被取消/SIGTERM 时别刷吓人错误
      if (/SIGTERM|已停止|cancel/i.test(err)) {
        msgFail(threadId, asstId, "任务已停止");
      } else {
        msgFail(threadId, asstId, err);
      }
    }
  }

  function msgFail(threadId: string, asstId: string, error: string) {
    console.error("[prompt fail]", error);
    const live = store.getThread(threadId);
    const msg = live?.messages.find((m) => m.id === asstId);
    if (msg && msg.role === "assistant") {
      msg.status = "error";
      msg.error = error;
      store.replaceMessages(threadId, live!.messages);
    }
    store.updateThread(threadId, { status: "idle" });
    broadcast("error", { threadId, messageId: asstId, message: error });
    broadcast("thread_status", { threadId, status: "idle" });
  }

  const shutdown = () => {
    try {
      store.flush();
    } catch {
      /* ignore */
    }
  };
  process.on("exit", shutdown);
  process.on("SIGINT", () => {
    shutdown();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    shutdown();
    process.exit(0);
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[grok-webui] 就绪 → http://localhost:${PORT}`);
    console.log(`[grok-webui] 模型: ${process.env.GROK_MODEL || "grok-4.5"}`);
    console.log(
      `[grok-webui] 数据: ${path.join(process.env.USERPROFILE || ".", ".grok-webui")}`
    );
  });
}

main();
