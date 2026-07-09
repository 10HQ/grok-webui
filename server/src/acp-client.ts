import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface, type Interface } from "node:readline";
import { EventEmitter } from "node:events";
import path from "node:path";

export type AcpUpdate =
  | { sessionUpdate: "agent_message_chunk"; content?: { type?: string; text?: string } }
  | { sessionUpdate: "agent_thought_chunk"; content?: { type?: string; text?: string } }
  | {
      sessionUpdate: "tool_call";
      toolCallId?: string;
      title?: string;
      kind?: string;
      status?: string;
      rawInput?: unknown;
      locations?: Array<{ path?: string }>;
    }
  | {
      sessionUpdate: "tool_call_update";
      toolCallId?: string;
      status?: string;
      content?: unknown;
      rawOutput?: unknown;
    }
  | { sessionUpdate: "plan"; entries?: Array<{ content?: string; status?: string }> }
  | { sessionUpdate: string; [key: string]: unknown };

type Pending = {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
};

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function findGrokBin(): string {
  if (process.env.GROK_BIN) return process.env.GROK_BIN;
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const candidate = path.join(home, ".grok", "bin", process.platform === "win32" ? "grok.exe" : "grok");
  return candidate;
}

export class AcpClient extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private rl: Interface | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private sessionId: string | null = null;
  private cwd: string;
  private model: string;
  private alwaysApprove: boolean;
  private effort: string | null;
  private ready = false;
  private bufferLines: string[] = [];

  constructor(opts: {
    cwd: string;
    model?: string;
    alwaysApprove?: boolean;
    effort?: string | null;
  }) {
    super();
    this.cwd = opts.cwd;
    this.model = opts.model || process.env.GROK_MODEL || "grok-4.5";
    this.alwaysApprove = opts.alwaysApprove !== false;
    this.effort = opts.effort || null;
  }

  getSessionId() {
    return this.sessionId;
  }

  getModel() {
    return this.model;
  }

  getEffort() {
    return this.effort;
  }

  isReady() {
    return this.ready && !!this.sessionId;
  }

  async start(): Promise<void> {
    if (this.proc) return;

    const bin = findGrokBin();
    const args = ["agent", "--model", this.model];
    if (this.alwaysApprove) args.push("--always-approve");
    if (this.effort) {
      args.push("--effort", this.effort);
    }
    args.push("stdio");

    this.proc = spawn(bin, args, {
      cwd: this.cwd,
      env: { ...process.env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    this.proc.stderr.on("data", (buf: Buffer) => {
      const text = buf.toString("utf8");
      this.emit("log", { level: "stderr", text });
    });

    this.proc.on("exit", (code, signal) => {
      this.ready = false;
      for (const [, p] of this.pending) {
        p.reject(new Error(`agent exited code=${code} signal=${signal}`));
      }
      this.pending.clear();
      this.emit("exit", { code, signal });
      this.proc = null;
      this.rl = null;
      this.sessionId = null;
    });

    this.rl = createInterface({ input: this.proc.stdout });
    this.rl.on("line", (line) => this.onLine(line));

    await this.request("initialize", {
      protocolVersion: 1,
      clientInfo: { name: "grok-webui", version: "1.0.0" },
      clientCapabilities: {
        fs: { readTextFile: true, writeTextFile: true },
        terminal: true,
      },
    });

    const result = (await this.request("session/new", {
      cwd: this.cwd,
      mcpServers: [],
    })) as {
      sessionId?: string;
      models?: {
        currentModelId?: string;
        availableModels?: Array<{ modelId?: string; _meta?: { totalContextTokens?: number } }>;
      };
    };

    if (!result?.sessionId) {
      throw new Error("session/new 未返回 sessionId");
    }
    this.sessionId = result.sessionId;
    this.ready = true;

    // 上下文窗口上限
    let contextSize = 0;
    const cur = result.models?.currentModelId;
    const am = result.models?.availableModels || [];
    const hit = am.find((m) => m.modelId === cur) || am[0];
    if (hit?._meta?.totalContextTokens) contextSize = hit._meta.totalContextTokens;
    this.emit("ready", { sessionId: this.sessionId, contextSize, modelId: cur || this.model });
  }

  private emitUsageFromMeta(meta: any, phase: "stream" | "turn_end") {
    if (!meta || typeof meta !== "object") return;
    const totalTokens = num(meta.totalTokens);
    const inputTokens = num(meta.inputTokens);
    const outputTokens = num(meta.outputTokens);
    const cachedReadTokens = num(meta.cachedReadTokens);
    const reasoningTokens = num(meta.reasoningTokens);
    if (
      totalTokens == null &&
      inputTokens == null &&
      outputTokens == null &&
      cachedReadTokens == null &&
      reasoningTokens == null
    ) {
      return;
    }
    this.emit("usage", {
      phase,
      totalTokens: totalTokens ?? undefined,
      inputTokens: inputTokens ?? undefined,
      outputTokens: outputTokens ?? undefined,
      cachedReadTokens: cachedReadTokens ?? undefined,
      reasoningTokens: reasoningTokens ?? undefined,
      modelId: meta.modelId,
    });
  }

  private onLine(line: string) {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg: any;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      this.emit("log", { level: "parse", text: trimmed.slice(0, 500) });
      return;
    }

    // JSON-RPC response
    if (msg.id != null && (msg.result !== undefined || msg.error !== undefined)) {
      const p = this.pending.get(Number(msg.id));
      if (p) {
        this.pending.delete(Number(msg.id));
        if (msg.error) {
          p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          // session/prompt 结束时带完整 token 明细
          if (msg.result?._meta) {
            this.emitUsageFromMeta(msg.result._meta, "turn_end");
          }
          p.resolve(msg.result);
        }
      }
      return;
    }

    // Notifications
    if (msg.method === "session/update" || msg.method === "x.ai/session/update") {
      const update = msg.params?.update ?? msg.params?.sessionUpdate ?? msg.params;
      // stream 过程中 _meta.totalTokens = 当前上下文占用
      const meta = update?._meta || msg.params?._meta;
      if (meta) this.emitUsageFromMeta(meta, "stream");
      if (update?.sessionUpdate === "usage_update") {
        this.emit("usage", {
          phase: "stream",
          totalTokens: num(update.used) ?? undefined,
          contextSize: num(update.size) ?? undefined,
        });
      }
      this.emit("update", update as AcpUpdate);
      return;
    }

    // Permission requests (common ACP shapes)
    if (
      msg.method === "session/request_permission" ||
      msg.method === "x.ai/permission/request" ||
      msg.method?.includes("permission")
    ) {
      this.emit("permission", msg);
      // Auto-approve if configured and request has id
      if (this.alwaysApprove && msg.id != null && this.proc) {
        const reply = {
          jsonrpc: "2.0",
          id: msg.id,
          result: {
            outcome: { outcome: "selected", optionId: "allow-always" },
            // fallback shapes
            allowed: true,
            permission: "allow",
          },
        };
        this.proc.stdin.write(JSON.stringify(reply) + "\n");
      }
      return;
    }

    if (msg.method) {
      this.emit("notification", msg);
    }
  }

  private request(method: string, params: unknown, timeoutMs?: number): Promise<unknown> {
    if (!this.proc) return Promise.reject(new Error("agent 未启动"));
    const id = this.nextId++;
    const payload = { jsonrpc: "2.0", id, method, params };
    const defaultTimeout = method === "session/prompt" ? 15 * 60_000 : 60_000;
    const timeout = timeoutMs ?? defaultTimeout;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.proc!.stdin.write(JSON.stringify(payload) + "\n");
      } catch (e) {
        this.pending.delete(id);
        reject(e as Error);
      }
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(
            new Error(
              method === "session/prompt"
                ? `Agent 响应超时（${Math.round(timeout / 60000)} 分钟）。可点停止后重试。`
                : `RPC 超时: ${method}`
            )
          );
        }
      }, timeout);
    });
  }

  async prompt(text: string, timeoutMs?: number): Promise<any> {
    if (!this.sessionId) throw new Error("无活动会话");
    return this.request(
      "session/prompt",
      {
        sessionId: this.sessionId,
        prompt: [{ type: "text", text }],
      },
      timeoutMs
    );
  }

  async cancel(): Promise<void> {
    if (!this.sessionId || !this.proc) return;
    try {
      await this.request("session/cancel", { sessionId: this.sessionId });
    } catch {
      // ignore
    }
  }

  async stop(): Promise<void> {
    this.ready = false;
    if (this.rl) {
      this.rl.close();
      this.rl = null;
    }
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
    this.sessionId = null;
  }
}
