import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type Project = {
  id: string;
  name: string;
  cwd: string;
  createdAt: string;
  updatedAt: string;
};

/** 按发生顺序的流式片段：思考 / 正文 / 工具 / 计划 */
export type TimelineItem =
  | { id: string; kind: "thought"; text: string }
  | { id: string; kind: "text"; text: string }
  | { id: string; kind: "tool"; toolId: string }
  | { id: string; kind: "plan"; entries: Array<{ content: string; status?: string }> };

export type ThreadMessage =
  | { id: string; role: "user"; text: string; ts: string }
  | {
      id: string;
      role: "assistant";
      text: string;
      thoughts: string;
      tools: ToolEvent[];
      plan?: Array<{ content: string; status?: string }>;
      /** 时间线：保证思考与工具按真实顺序展示 */
      timeline?: TimelineItem[];
      ts: string;
      status: "streaming" | "done" | "error";
      error?: string;
      usage?: Record<string, number>;
    };

export type ToolEvent = {
  id: string;
  title: string;
  kind?: string;
  status: string;
  input?: unknown;
  output?: unknown;
  paths?: string[];
  ts: string;
};

export type UsageSnapshot = {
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

export type Thread = {
  id: string;
  projectId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ThreadMessage[];
  agentSessionId?: string | null;
  status: "idle" | "running" | "error";
  modelId?: string;
  usage?: UsageSnapshot | null;
};

type Db = {
  projects: Project[];
  threads: Thread[];
};

const DATA_DIR = path.join(
  process.env.GROK_WEBUI_DATA || path.join(process.env.USERPROFILE || process.cwd(), ".grok-webui")
);
const DB_PATH = path.join(DATA_DIR, "db.json");

function ensure() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const seed: Db = { projects: [], threads: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), "utf8");
  }
}

let memCache: Db | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;

function read(): Db {
  ensure();
  if (memCache) return memCache;
  memCache = JSON.parse(fs.readFileSync(DB_PATH, "utf8")) as Db;
  return memCache;
}

function write(db: Db, immediate = false) {
  ensure();
  memCache = db;
  dirty = true;
  const flush = () => {
    if (!dirty || !memCache) return;
    dirty = false;
    fs.writeFileSync(DB_PATH, JSON.stringify(memCache, null, 2), "utf8");
  };
  if (immediate) {
    if (writeTimer) {
      clearTimeout(writeTimer);
      writeTimer = null;
    }
    flush();
    return;
  }
  // 流式更新时合并写盘，降低磁盘抖动
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    flush();
  }, 280);
}

export const store = {
  dataDir: DATA_DIR,

  listProjects(): Project[] {
    return read().projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  addProject(name: string, cwd: string): Project {
    const db = read();
    const now = new Date().toISOString();
    const p: Project = {
      id: randomUUID(),
      name: name || path.basename(cwd),
      cwd,
      createdAt: now,
      updatedAt: now,
    };
    db.projects.push(p);
    write(db);
    return p;
  },

  getProject(id: string): Project | undefined {
    return read().projects.find((p) => p.id === id);
  },

  updateProject(id: string, patch: Partial<Pick<Project, "name" | "cwd">>) {
    const db = read();
    const p = db.projects.find((x) => x.id === id);
    if (!p) return null;
    if (patch.name != null) p.name = patch.name;
    if (patch.cwd != null) p.cwd = patch.cwd;
    p.updatedAt = new Date().toISOString();
    write(db);
    return p;
  },

  removeProject(id: string) {
    const db = read();
    db.projects = db.projects.filter((p) => p.id !== id);
    db.threads = db.threads.filter((t) => t.projectId !== id);
    write(db);
  },

  listThreads(projectId: string): Thread[] {
    return read()
      .threads.filter((t) => t.projectId === projectId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  getThread(id: string): Thread | undefined {
    return read().threads.find((t) => t.id === id);
  },

  createThread(projectId: string, title = "新任务"): Thread {
    const db = read();
    const now = new Date().toISOString();
    const t: Thread = {
      id: randomUUID(),
      projectId,
      title,
      createdAt: now,
      updatedAt: now,
      messages: [],
      status: "idle",
    };
    db.threads.push(t);
    const p = db.projects.find((x) => x.id === projectId);
    if (p) p.updatedAt = now;
    write(db);
    return t;
  },

  updateThread(id: string, patch: Partial<Thread>, opts?: { flush?: boolean }) {
    const db = read();
    const t = db.threads.find((x) => x.id === id);
    if (!t) return null;
    Object.assign(t, patch, { updatedAt: new Date().toISOString() });
    const p = db.projects.find((x) => x.id === t.projectId);
    if (p) p.updatedAt = t.updatedAt;
    // 消息流式替换默认防抖；状态变更/结束立即落盘
    const flush =
      opts?.flush === true ||
      patch.status != null ||
      (patch.messages == null && patch.usage == null);
    write(db, flush);
    return t;
  },

  deleteThread(id: string) {
    const db = read();
    const before = db.threads.length;
    db.threads = db.threads.filter((t) => t.id !== id);
    write(db);
    return before !== db.threads.length;
  },

  appendMessage(threadId: string, msg: ThreadMessage) {
    const db = read();
    const t = db.threads.find((x) => x.id === threadId);
    if (!t) return null;
    t.messages.push(msg);
    t.updatedAt = new Date().toISOString();
    if (msg.role === "user" && (t.title === "新任务" || t.title === "New task")) {
      t.title = msg.text.slice(0, 40) + (msg.text.length > 40 ? "…" : "");
    }
    write(db);
    return t;
  },

  replaceMessages(threadId: string, messages: ThreadMessage[]) {
    // 流式高频调用：防抖写盘
    return this.updateThread(threadId, { messages }, { flush: false });
  },

  /** 强制把内存库刷到磁盘（进程退出前可调） */
  flush() {
    if (writeTimer) {
      clearTimeout(writeTimer);
      writeTimer = null;
    }
    if (dirty && memCache) {
      dirty = false;
      fs.writeFileSync(DB_PATH, JSON.stringify(memCache, null, 2), "utf8");
    }
  },

  exportThreadMarkdown(id: string): string | null {
    const t = this.getThread(id);
    if (!t) return null;
    const p = this.getProject(t.projectId);
    const lines: string[] = [
      `# ${t.title}`,
      "",
      `- Project: ${p?.name || t.projectId}`,
      `- Path: ${p?.cwd || ""}`,
      `- Model: ${t.modelId || "-"}`,
      `- Updated: ${t.updatedAt}`,
      "",
      "---",
      "",
    ];
    for (const m of t.messages) {
      if (m.role === "user") {
        lines.push(`## User`, "", m.text, "");
      } else {
        lines.push(`## Assistant`, "");
        if (m.timeline?.length) {
          for (const item of m.timeline) {
            if (item.kind === "thought" && item.text.trim()) {
              lines.push(`### 思考过程`, "", item.text, "");
            } else if (item.kind === "text" && item.text.trim()) {
              lines.push(item.text, "");
            } else if (item.kind === "tool") {
              const tool = m.tools?.find((t) => t.id === item.toolId);
              if (tool) lines.push(`- 工具 **${tool.title}** (${tool.status})`, "");
            } else if (item.kind === "plan") {
              lines.push(`### 执行计划`, "");
              item.entries.forEach((e, i) =>
                lines.push(`${i + 1}. ${e.content}${e.status ? ` · ${e.status}` : ""}`)
              );
              lines.push("");
            }
          }
        } else {
          if (m.thoughts) {
            lines.push(`### 思考过程`, "", m.thoughts, "");
          }
          if (m.tools?.length) {
            lines.push(`### 工具`, "");
            for (const tool of m.tools) {
              lines.push(`- **${tool.title}** (${tool.status})`);
            }
            lines.push("");
          }
          lines.push(m.text || m.error || "", "");
        }
      }
    }
    if (t.usage) {
      lines.push("---", "", "## Token usage", "");
      lines.push("```json", JSON.stringify(t.usage, null, 2), "```", "");
    }
    return lines.join("\n");
  },
};
