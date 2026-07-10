import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FolderPlus,
  Plus,
  PanelRightClose,
  PanelRightOpen,
  Square,
  Send,
  RefreshCw,
  GitBranch,
  Files,
  Github,
  Search,
  Download,
  Lock,
  Globe,
  Upload,
  Check,
  Puzzle,
  Mic,
  MicOff,
  Settings,
  Trash2,
  Download as DownloadIcon,
  ScrollText,
  ArrowDown,
  Clock,
  X,
} from "lucide-react";
import clsx from "clsx";
import { api, type ModelInfo } from "./hooks/useApi";
import { useSocket } from "./hooks/useSocket";
import { useSpeech, type SpeechLang } from "./hooks/useSpeech";
import { MessageList } from "./components/MessageList";
import { FileTree } from "./components/FileTree";
import { DiffView } from "./components/DiffView";
import { PluginsModal } from "./components/PluginsModal";
import {
  SettingsModal,
  loadSettings,
  type AppSettings,
} from "./components/SettingsModal";
import { UsagePanel } from "./components/UsagePanel";
import { ToastHost, type ToastItem } from "./components/Toast";
import type {
  GitFile,
  Project,
  Thread,
  ThreadMessage,
  TimelineItem,
  TreeNode,
} from "./types";
import { clearDraft, loadDraft, relativeTime, saveDraft } from "./lib/format";

const SUGGESTIONS = [
  "梳理本仓库结构，用中文总结架构与入口",
  "检查最近改动里有没有明显 bug",
  "给当前项目补一份简洁的 README（中文）",
  "找可以安全重构的地方，先给方案再改",
];

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [input, setInput] = useState("");
  const [showRight, setShowRight] = useState(true);
  const [rightTab, setRightTab] = useState<"changes" | "files">("changes");
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [gitFiles, setGitFiles] = useState<GitFile[]>([]);
  const [branch, setBranch] = useState<string>("");
  const [diff, setDiff] = useState("");
  const [activeFile, setActiveFile] = useState<string | undefined>();
  const [modal, setModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCwd, setNewCwd] = useState("");
  const [ghModal, setGhModal] = useState(false);
  const [ghStatus, setGhStatus] = useState<{
    connected: boolean;
    login?: string;
    name?: string | null;
    avatar_url?: string;
    error?: string;
  } | null>(null);
  const [ghRepos, setGhRepos] = useState<
    Array<{
      id: number;
      name: string;
      full_name: string;
      description: string | null;
      private: boolean;
      clone_url: string;
      language: string | null;
      updated_at: string;
      stargazers_count: number;
    }>
  >([]);
  const [ghQuery, setGhQuery] = useState("");
  const [ghLoading, setGhLoading] = useState(false);
  const [ghCloning, setGhCloning] = useState<string | null>(null);
  const [cloneParent, setCloneParent] = useState("");
  const [commitMsg, setCommitMsg] = useState("");
  const [gitBusy, setGitBusy] = useState(false);
  const [gitNotice, setGitNotice] = useState<string | null>(null);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [agentLogs, setAgentLogs] = useState<string[]>([]);
  const [atQuery, setAtQuery] = useState<string | null>(null);
  const [atFiles, setAtFiles] = useState<string[]>([]);
  const [usage, setUsage] = useState<{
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
  } | null>(null);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [modelId, setModelId] = useState<string>(() => {
    try {
      return localStorage.getItem("grok-webui-model") || "";
    } catch {
      return "";
    }
  });
  const [customModel, setCustomModel] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [filterProj, setFilterProj] = useState("");
  const [filterThread, setFilterThread] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const [showJumpBottom, setShowJumpBottom] = useState(false);
  const [runElapsed, setRunElapsed] = useState(0);
  const runStartedAt = useRef<number | null>(null);
  const wasConnected = useRef<boolean | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const [msgQuery, setMsgQuery] = useState("");
  const [showMsgSearch, setShowMsgSearch] = useState(false);
  /** 流式 chunk 合并，减少 React 重渲染 */
  const chunkBuf = useRef<
    Map<string, { text: string; thought: string; threadId: string }>
  >(new Map());
  const chunkRaf = useRef<number | null>(null);

  const activeModel = modelId || "grok-4.5";

  const toast = useCallback((text: string, type: ToastItem["type"] = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, type, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const {
    supported: speechOk,
    listening,
    interim,
    error: speechErr,
    lang: speechLang,
    setLang: setSpeechLang,
    toggle: toggleSpeech,
    stop: stopSpeech,
    clearError: clearSpeechError,
  } = useSpeech({
    continuous: true,
    onFinal: (text) => {
      setInput((prev) => {
        if (!prev) return text;
        // 中文一般直接拼接；英文在词间补空格
        const needSpace = /[A-Za-z0-9]$/.test(prev) && /^[A-Za-z0-9]/.test(text);
        return prev + (needSpace ? " " : "") + text;
      });
    },
  });

  const project = useMemo(
    () => projects.find((p) => p.id === projectId) || null,
    [projects, projectId]
  );

  const filteredProjects = useMemo(() => {
    const q = filterProj.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) => p.name.toLowerCase().includes(q) || p.cwd.toLowerCase().includes(q)
    );
  }, [projects, filterProj]);

  const filteredThreads = useMemo(() => {
    const q = filterThread.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) => t.title.toLowerCase().includes(q));
  }, [threads, filterThread]);

  const refreshSide = useCallback(async (pid: string) => {
    try {
      const [t, g] = await Promise.all([api.tree(pid), api.git(pid)]);
      setTree(t.tree);
      setGitFiles(g.files || []);
      setBranch(g.branch || "");
      const d = await api.diff(pid);
      setDiff(d.diff || "");
    } catch {
      /* ignore */
    }
  }, []);

  // 只启动时拉一次项目 + GitHub 状态
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await api.listProjects();
        if (cancelled) return;
        setProjects(list);
        let savedPid = "";
        try {
          savedPid = localStorage.getItem("grok-webui-project") || "";
        } catch {
          /* ignore */
        }
        const prefer =
          (savedPid && list.find((p) => p.id === savedPid)?.id) || list[0]?.id || null;
        if (prefer) setProjectId((cur) => cur || prefer);
      } catch (e) {
        if (!cancelled) setErr(String(e));
      }
      try {
        const st = await api.githubStatus();
        if (!cancelled) setGhStatus(st);
      } catch {
        if (!cancelled) setGhStatus({ connected: false, error: "无法读取 GitHub 状态" });
      }
      try {
        const m = await api.models();
        if (cancelled) return;
        setModels(m.models || []);
        setModelId((cur) => {
          if (cur && (m.models.some((x) => x.id === cur) || cur.includes("/"))) return cur;
          // 允许缓存里没有的自定义 id
          if (cur) return cur;
          return m.defaultId || m.models[0]?.id || "grok-4.5";
        });
      } catch {
        if (!cancelled) {
          setModels([
            { id: "grok-4.5", name: "Grok 4.5", is_default: true },
            { id: "grok-composer-2.5-fast", name: "Composer 2.5" },
          ]);
          setModelId((cur) => cur || "grok-4.5");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!modelId) return;
    try {
      localStorage.setItem("grok-webui-model", modelId);
    } catch {
      /* ignore */
    }
  }, [modelId]);

  // 记住上次项目
  useEffect(() => {
    if (!projectId) return;
    try {
      localStorage.setItem("grok-webui-project", projectId);
    } catch {
      /* ignore */
    }
  }, [projectId]);

  // 按任务保存草稿（防抖）
  useEffect(() => {
    if (!threadId) return;
    const t = window.setTimeout(() => saveDraft(threadId, input), 400);
    return () => clearTimeout(t);
  }, [threadId, input]);

  // 点击外部关闭模型菜单
  useEffect(() => {
    if (!modelMenuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!modelPickerRef.current?.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [modelMenuOpen]);

  const openGithub = async () => {
    setGhModal(true);
    setGhLoading(true);
    try {
      const [st, parent] = await Promise.all([
        api.githubStatus(),
        api.githubCloneParent(),
      ]);
      setGhStatus(st);
      setCloneParent(parent.path);
      if (st.connected) {
        const { repos } = await api.githubRepos(ghQuery || undefined);
        setGhRepos(repos);
      } else {
        setGhRepos([]);
      }
    } catch (e) {
      setErr(String(e));
    } finally {
      setGhLoading(false);
    }
  };

  const searchGithub = async () => {
    setGhLoading(true);
    try {
      const { repos } = await api.githubRepos(ghQuery || undefined);
      setGhRepos(repos);
    } catch (e) {
      setErr(String(e));
    } finally {
      setGhLoading(false);
    }
  };

  const cloneFromGithub = async (repo: {
    full_name: string;
    clone_url: string;
    name: string;
  }) => {
    setGhCloning(repo.full_name);
    try {
      const { project } = await api.githubClone({
        clone_url: repo.clone_url,
        full_name: repo.full_name,
        name: repo.name,
        target_parent: cloneParent || undefined,
      });
      const list = await api.listProjects();
      setProjects(list);
      setProjectId(project.id);
      setGhModal(false);
    } catch (e) {
      setErr(String(e));
    } finally {
      setGhCloning(null);
    }
  };

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await api.listThreads(projectId);
        if (cancelled) return;
        setThreads(list);
        let savedTid = "";
        try {
          savedTid = localStorage.getItem("grok-webui-thread") || "";
        } catch {
          /* ignore */
        }
        const pick =
          list.find((t) => t.id === savedTid) || list[0] || null;
        if (pick) {
          const t = await api.getThread(pick.id);
          if (cancelled) return;
          setThread(t);
          setThreadId(t.id);
          setUsage(t.usage || null);
          setInput(loadDraft(t.id));
        } else {
          setThread(null);
          setThreadId(null);
          setUsage(null);
          setInput("");
        }
        await refreshSide(projectId);
      } catch (e) {
        if (!cancelled) setErr(String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, refreshSide]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  useEffect(() => {
    if (!settings.autoScroll || showJumpBottom) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread?.messages, thread?.status, settings.autoScroll, showJumpBottom]);

  // 运行计时
  useEffect(() => {
    if (thread?.status === "running") {
      if (!runStartedAt.current) runStartedAt.current = Date.now();
      const tick = () =>
        setRunElapsed(Math.floor((Date.now() - (runStartedAt.current || Date.now())) / 1000));
      tick();
      const id = window.setInterval(tick, 1000);
      return () => clearInterval(id);
    }
    runStartedAt.current = null;
    setRunElapsed(0);
  }, [thread?.status, threadId]);

  // 输入框随内容增高
  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(220, Math.max(72, el.scrollHeight))}px`;
  }, [input, interim, listening]);

  const patchMessage = useCallback((messageId: string, fn: (m: ThreadMessage) => ThreadMessage) => {
    setThread((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: prev.messages.map((m) => (m.id === messageId ? fn(m) : m)),
      };
    });
  }, []);

  const flushChunkBuf = useCallback(() => {
    chunkRaf.current = null;
    const buf = chunkBuf.current;
    if (!buf.size) return;
    chunkBuf.current = new Map();
    setThread((prev) => {
      if (!prev) return prev;
      let messages = prev.messages;
      let changed = false;
      for (const [messageId, d] of buf) {
        if (d.threadId !== prev.id) continue;
        messages = messages.map((m) => {
          if (m.id !== messageId || m.role !== "assistant") return m;
          changed = true;
          let next = m;
          if (d.thought) {
            const timeline = [...(next.timeline || [])] as TimelineItem[];
            const last = timeline[timeline.length - 1];
            if (last && last.kind === "thought") {
              timeline[timeline.length - 1] = { ...last, text: last.text + d.thought };
            } else {
              timeline.push({
                id: `${next.id}-thought-${timeline.length}`,
                kind: "thought",
                text: d.thought,
              });
            }
            next = { ...next, thoughts: next.thoughts + d.thought, timeline };
          }
          if (d.text) {
            const timeline = [...(next.timeline || [])] as TimelineItem[];
            const last = timeline[timeline.length - 1];
            if (last && last.kind === "text") {
              timeline[timeline.length - 1] = { ...last, text: last.text + d.text };
            } else {
              timeline.push({
                id: `${next.id}-text-${timeline.length}`,
                kind: "text",
                text: d.text,
              });
            }
            next = { ...next, text: next.text + d.text, timeline };
          }
          return next;
        });
      }
      return changed ? { ...prev, messages } : prev;
    });
  }, []);

  const onEvent = useCallback(
    (ev: { type: string; payload: any }) => {
      const p = ev.payload || {};
      if (ev.type === "error") {
        const msg = p.message || "未知错误";
        setErr(msg);
        toast(msg, "error");
        return;
      }
      if (ev.type === "message" && p.threadId === threadId) {
        setThread((prev) => {
          if (!prev) return prev;
          const exists = prev.messages.some((m) => m.id === p.message.id);
          if (exists) {
            return {
              ...prev,
              messages: prev.messages.map((m) => (m.id === p.message.id ? p.message : m)),
            };
          }
          return { ...prev, messages: [...prev.messages, p.message] };
        });
        return;
      }
      if (ev.type === "chunk" && p.threadId === threadId) {
        const chunk = p.text || "";
        if (!chunk || !p.messageId) return;
        const kind = p.kind === "thought" ? "thought" : p.kind === "text" ? "text" : null;
        if (!kind) return;
        const cur = chunkBuf.current.get(p.messageId) || {
          text: "",
          thought: "",
          threadId: p.threadId as string,
        };
        if (kind === "text") cur.text += chunk;
        else cur.thought += chunk;
        cur.threadId = p.threadId;
        chunkBuf.current.set(p.messageId, cur);
        if (chunkRaf.current == null) {
          chunkRaf.current = requestAnimationFrame(flushChunkBuf);
        }
        return;
      }
      if (ev.type === "tool" && p.threadId === threadId) {
        patchMessage(p.messageId, (m) => {
          if (m.role !== "assistant") return m;
          const tools = [...m.tools];
          const idx = tools.findIndex((t) => t.id === p.tool.id);
          const isNew = idx < 0;
          if (idx >= 0) tools[idx] = p.tool;
          else tools.push(p.tool);
          let timeline = m.timeline ? [...m.timeline] : [];
          if (isNew) {
            // 避免重复 tool 节点
            const exists = timeline.some(
              (it) => it.kind === "tool" && it.toolId === p.tool.id
            );
            if (!exists) {
              timeline = [
                ...timeline,
                {
                  id: `${m.id}-tool-${p.tool.id}`,
                  kind: "tool" as const,
                  toolId: p.tool.id,
                },
              ];
            }
          }
          return { ...m, tools, timeline };
        });
        return;
      }
      if (ev.type === "plan" && p.threadId === threadId) {
        patchMessage(p.messageId, (m) => {
          if (m.role !== "assistant") return m;
          const timeline = [...(m.timeline || [])] as TimelineItem[];
          const last = timeline[timeline.length - 1];
          if (last && last.kind === "plan") {
            timeline[timeline.length - 1] = { ...last, entries: p.plan };
          } else {
            timeline.push({
              id: `${m.id}-plan-${timeline.length}`,
              kind: "plan",
              entries: p.plan,
            });
          }
          return { ...m, plan: p.plan, timeline };
        });
        return;
      }
      if (ev.type === "message_done" && p.threadId === threadId) {
        patchMessage(p.messageId, (m) =>
          m.role === "assistant" ? { ...m, status: "done" } : m
        );
        if (projectId) refreshSide(projectId);
        if (projectId) {
          api.listThreads(projectId).then(setThreads).catch(() => {});
        }
        return;
      }
      if (ev.type === "thread_status" && p.threadId === threadId) {
        setThread((prev) => (prev ? { ...prev, status: p.status } : prev));
        setThreads((prev) =>
          prev.map((t) => (t.id === p.threadId ? { ...t, status: p.status } : t))
        );
        return;
      }
      if (ev.type === "git" && p.projectId === projectId) {
        setGitFiles(p.files || []);
        setBranch(p.branch || "");
      }
      if (ev.type === "usage" && p.threadId === threadId) {
        setUsage(p.usage);
      }
      if (ev.type === "message_done" && p.threadId === threadId && p.usage) {
        setUsage(p.usage);
      }
      if (ev.type === "agent_log" && p.threadId === threadId) {
        const line = `[${p.level || "log"}] ${p.text || ""}`;
        setAgentLogs((prev) => [...prev.slice(-200), line]);
      }
      if (ev.type === "hello") {
        setAgentLogs((prev) => [...prev, `[sys] ${p.message || "connected"}`]);
      }
    },
    [threadId, projectId, patchMessage, refreshSide, toast, flushChunkBuf]
  );

  const { connected, send } = useSocket(onEvent);

  // 断线 / 重连提示（跳过首次挂载）
  useEffect(() => {
    if (wasConnected.current === null) {
      wasConnected.current = connected;
      return;
    }
    if (wasConnected.current && !connected) {
      toast("与后端断开，正在重连…", "error");
    } else if (!wasConnected.current && connected) {
      toast("已重新连接", "info");
    }
    wasConnected.current = connected;
  }, [connected, toast]);

  const sendPrompt = async (text: string) => {
    const body = text.trim();
    if (!body || !threadId) return;
    if (!connected) {
      const msg = "后端未连接：请确认已启动 npm run dev，并刷新页面";
      setErr(msg);
      toast(msg, "error");
      return;
    }
    if (thread?.status === "running") {
      const msg = "任务仍在运行。请点「停止」或 Esc；卡住时点停止强制解锁。";
      setErr(msg);
      toast(msg, "error");
      return;
    }
    stopSpeech();
    setErr(null);
    setInput("");
    clearDraft(threadId);
    setThread((prev) => (prev ? { ...prev, status: "running" } : prev));
    const ok = send("prompt", {
      threadId,
      text: body,
      model: activeModel,
      effort: settings.effort || undefined,
    });
    if (!ok) {
      setErr("WebSocket 未连接，请确认后端已启动并刷新");
      setThread((prev) => (prev ? { ...prev, status: "idle" } : prev));
      setInput(body);
      saveDraft(threadId, body);
    }
  };

  const cancel = useCallback(() => {
    if (!threadId) return;
    send("cancel", { threadId });
    // 本地立刻解锁，避免卡死在 running
    setThread((prev) => (prev ? { ...prev, status: "idle" } : prev));
    setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, status: "idle" } : t)));
    setAgentLogs((prev) => [...prev, "[sys] 已请求停止 / 强制解锁"]);
  }, [threadId, send]);

  const loadThread = async (id: string) => {
    // 切换前刷掉未合并 chunk，并保存当前草稿
    if (chunkRaf.current != null) {
      cancelAnimationFrame(chunkRaf.current);
      chunkRaf.current = null;
      flushChunkBuf();
    }
    if (threadId) saveDraft(threadId, input);

    const t = await api.getThread(id);
    // running 可能是后台 Agent 仍在跑（全局池），不要 force_idle 杀进程
    if (t.status === "running") {
      toast("该任务仍在运行中，可点停止结束。", "info");
    }
    setThread(t);
    setThreadId(t.id);
    setUsage(t.usage || null);
    setAgentLogs([]);
    setMsgQuery("");
    setShowMsgSearch(false);
    setInput(loadDraft(id));
    try {
      localStorage.setItem("grok-webui-thread", id);
    } catch {
      /* ignore */
    }
  };

  const removeThread = async (id: string) => {
    if (!confirm("删除该任务及其对话记录？")) return;
    await api.deleteThread(id);
    if (projectId) {
      const list = await api.listThreads(projectId);
      setThreads(list);
      if (threadId === id) {
        if (list[0]) await loadThread(list[0].id);
        else {
          setThread(null);
          setThreadId(null);
          setUsage(null);
        }
      }
    }
  };

  const removeProject = async (id: string) => {
    if (!confirm("删除该项目？（仅从列表移除，不删磁盘文件）")) return;
    await api.removeProject(id);
    const list = await api.listProjects();
    setProjects(list);
    if (projectId === id) {
      setProjectId(list[0]?.id || null);
      setThreads([]);
      setThread(null);
      setThreadId(null);
    }
  };

  const exportThread = () => {
    if (!threadId) return;
    window.open(api.exportThreadUrl(threadId), "_blank");
  };

  const onComposerChange = (value: string) => {
    setInput(value);
    // @ 文件引用
    const m = value.match(/(?:^|[\s\n])@([^\s@]*)$/);
    if (m && projectId) {
      const q = m[1] || "";
      setAtQuery(q);
      api.searchFiles(projectId, q || ".").then((r) => setAtFiles(r.files || [])).catch(() => setAtFiles([]));
    } else {
      setAtQuery(null);
      setAtFiles([]);
    }
  };

  const insertAtFile = (file: string) => {
    setInput((prev) => prev.replace(/(?:^|[\s\n])@([^\s@]*)$/, (all) => {
      const lead = all.startsWith("@") ? "" : all[0];
      return `${lead}@${file} `;
    }));
    setAtQuery(null);
    setAtFiles([]);
    taRef.current?.focus();
  };

  const createThread = useCallback(async () => {
    if (!projectId) return;
    try {
      const t = await api.createThread(projectId);
      const list = await api.listThreads(projectId);
      setThreads(list);
      await loadThread(t.id);
      toast("已新建任务", "info");
      requestAnimationFrame(() => taRef.current?.focus());
    } catch (e) {
      toast(String(e), "error");
    }
  }, [projectId, toast]);

  const addProject = async () => {
    try {
      const p = await api.addProject(newName.trim(), newCwd.trim());
      setModal(false);
      setNewName("");
      setNewCwd("");
      const list = await api.listProjects();
      setProjects(list);
      setProjectId(p.id);
    } catch (e) {
      setErr(String(e));
    }
  };

  const openGitFile = async (path: string) => {
    if (!projectId) return;
    setActiveFile(path);
    setRightTab("changes");
    const d = await api.diff(projectId, path);
    setDiff(d.diff || "");
  };

  const doCommitPush = async () => {
    if (!projectId) return;
    const msg = commitMsg.trim();
    if (!msg) {
      setErr("请先填写提交说明");
      return;
    }
    setGitBusy(true);
    setGitNotice(null);
    try {
      const r = await api.gitCommitPush(projectId, msg);
      setGitNotice(r.message + (r.detail ? ` · ${r.detail.slice(0, 120)}` : ""));
      setCommitMsg("");
      await refreshSide(projectId);
    } catch (e) {
      setErr(String(e));
    } finally {
      setGitBusy(false);
    }
  };

  const doPushOnly = async () => {
    if (!projectId) return;
    setGitBusy(true);
    setGitNotice(null);
    try {
      const r = await api.gitPush(projectId);
      setGitNotice(r.message);
      await refreshSide(projectId);
    } catch (e) {
      setErr(String(e));
    } finally {
      setGitBusy(false);
    }
  };

  const doCommitOnly = async () => {
    if (!projectId) return;
    const msg = commitMsg.trim();
    if (!msg) {
      setErr("请先填写提交说明");
      return;
    }
    setGitBusy(true);
    setGitNotice(null);
    try {
      const r = await api.gitCommit(projectId, msg);
      setGitNotice(r.ok ? `已提交 ${r.commit}` : r.message);
      if (r.ok) setCommitMsg("");
      await refreshSide(projectId);
    } catch (e) {
      setErr(String(e));
    } finally {
      setGitBusy(false);
    }
  };

  const openFile = async (path: string) => {
    if (!projectId) return;
    setActiveFile(path);
    try {
      const f = await api.file(projectId, path);
      setDiff(`--- a/${path}\n+++ b/${path}\n@@\n${f.content}`);
      setRightTab("files");
    } catch (e) {
      setErr(String(e));
    }
  };

  const running = thread?.status === "running";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const inField = tag === "input" || tag === "textarea" || (e.target as HTMLElement)?.isContentEditable;

      if (e.key === "Escape" && thread?.status === "running") {
        e.preventDefault();
        cancel();
        return;
      }
      // Ctrl+N 新任务
      if (mod && (e.key === "n" || e.key === "N") && !e.shiftKey) {
        e.preventDefault();
        void createThread();
        return;
      }
      // Ctrl+L 聚焦输入框
      if (mod && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        taRef.current?.focus();
        return;
      }
      // Ctrl+/ 打开设置（快捷键说明）
      if (mod && e.key === "/") {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }
      // Ctrl+F 消息内搜索
      if (mod && (e.key === "f" || e.key === "F") && thread) {
        e.preventDefault();
        setShowMsgSearch(true);
        return;
      }
      // Ctrl+Shift+L 切换日志
      if (mod && e.shiftKey && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        setSettings((s) => {
          const next = { ...s, showLogs: !s.showLogs };
          localStorage.setItem("grok-webui-settings", JSON.stringify(next));
          return next;
        });
        return;
      }
      // 非输入框时按 / 聚焦
      if (!mod && e.key === "/" && !inField) {
        e.preventDefault();
        taRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [thread?.status, cancel, createThread, thread]);

  const displayMessages = useMemo(() => {
    if (!thread?.messages?.length) return [];
    const q = msgQuery.trim().toLowerCase();
    if (!q) return thread.messages;
    return thread.messages.filter((m) => {
      if (m.role === "user") return m.text.toLowerCase().includes(q);
      const blob = `${m.text}\n${m.thoughts || ""}\n${m.error || ""}`.toLowerCase();
      return blob.includes(q);
    });
  }, [thread?.messages, msgQuery]);

  const onMessagesScroll = () => {
    const el = messagesRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpBottom(dist > 120);
  };

  const jumpBottom = () => {
    setShowJumpBottom(false);
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const fmtElapsed = (s: number) => {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}:${String(r).padStart(2, "0")}` : `${r}s`;
  };

  return (
    <div className={clsx("app", !showRight && "no-right")}>
      <ToastHost items={toasts} onDismiss={dismissToast} />
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">G</div>
          <div>
            <h1>Grok Code</h1>
            <p>Grok 中文 Agent WebUI · v1.6</p>
          </div>
        </div>

        <div className="sidebar-section" style={{ paddingBottom: 4 }}>
          <button
            className="list-item"
            style={{
              border: "1px solid var(--border-soft)",
              background: "var(--bg-2)",
            }}
            onClick={openGithub}
            title="连接 GitHub 仓库"
          >
            {ghStatus?.avatar_url ? (
              <img
                src={ghStatus.avatar_url}
                alt=""
                width={20}
                height={20}
                style={{ borderRadius: "50%", flexShrink: 0 }}
              />
            ) : (
              <Github size={18} style={{ flexShrink: 0 }} />
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="title">
                {ghStatus?.connected ? `@${ghStatus.login}` : "连接 GitHub"}
              </div>
              <div className="sub">
                {ghStatus?.connected
                  ? "浏览 / 克隆你的仓库"
                  : ghStatus?.error || "点击登录并导入仓库"}
              </div>
            </div>
          </button>
        </div>

        <div className="sidebar-section">
          <div className="section-head">
            <span>项目</span>
            <div style={{ display: "flex", gap: 2 }}>
              <button className="icon-btn" title="从 GitHub 导入" onClick={openGithub}>
                <Github size={16} />
              </button>
              <button className="icon-btn" title="添加本地项目" onClick={() => setModal(true)}>
                <FolderPlus size={16} />
              </button>
            </div>
          </div>
          <input
            className="side-filter"
            placeholder="筛选项目…"
            value={filterProj}
            onChange={(e) => setFilterProj(e.target.value)}
          />
          <div className="list" style={{ maxHeight: 160 }}>
            {filteredProjects.map((p) => (
              <div
                key={p.id}
                className={clsx("list-item", projectId === p.id && "active")}
                onClick={() => setProjectId(p.id)}
                style={{ cursor: "pointer" }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="title">{p.name}</div>
                  <div className="sub" title={p.cwd}>{p.cwd}</div>
                </div>
                <button
                  className="icon-btn"
                  title="删除项目"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeProject(p.id);
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {!projects.length && (
              <div style={{ color: "var(--text-mute)", fontSize: 12, padding: 8 }}>
                还没有项目，点右上角添加
              </div>
            )}
          </div>
        </div>

        <div className="sidebar-section grow">
          <div className="section-head">
            <span>任务</span>
            <button className="icon-btn" title="新任务" onClick={createThread} disabled={!projectId}>
              <Plus size={16} />
            </button>
          </div>
          <input
            className="side-filter"
            placeholder="筛选任务…"
            value={filterThread}
            onChange={(e) => setFilterThread(e.target.value)}
          />
          <div className="list">
            {filteredThreads.map((t) => (
              <div
                key={t.id}
                className={clsx(
                  "list-item",
                  threadId === t.id && "active",
                  t.status === "running" && "is-running"
                )}
                onClick={() => loadThread(t.id)}
                onDoubleClick={async () => {
                  const title = prompt("重命名任务", t.title);
                  if (title == null || !title.trim()) return;
                  await api.renameThread(t.id, title.trim());
                  if (projectId) setThreads(await api.listThreads(projectId));
                  if (threadId === t.id) {
                    const nt = await api.getThread(t.id);
                    setThread(nt);
                  }
                }}
                style={{ cursor: "pointer" }}
                title="单击切换 · 双击重命名"
              >
                <span className={clsx("dot", t.status)} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="title">
                    {t.title}
                    {t.status === "running" && (
                      <span className="thread-run-badge">运行</span>
                    )}
                  </div>
                  <div className="sub" title={new Date(t.updatedAt).toLocaleString()}>
                    {relativeTime(t.updatedAt)}
                    {t.modelId ? ` · ${t.modelId}` : ""}
                  </div>
                </div>
                <button
                  className="icon-btn"
                  title="删除任务"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeThread(t.id);
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {projectId && !threads.length && (
              <div style={{ color: "var(--text-mute)", fontSize: 12, padding: 8 }}>
                点 + 或按 <kbd className="kbd-inline">Ctrl</kbd>+
                <kbd className="kbd-inline">N</kbd> 新建任务
              </div>
            )}
          </div>
        </div>

        <div className="sidebar-foot" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => setPluginsOpen(true)}>
              <Puzzle size={14} /> 插件
            </button>
            <button className="btn btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => setSettingsOpen(true)}>
              <Settings size={14} /> 设置
            </button>
          </div>
          <span className={clsx("status-pill", connected && "ok")}>
            <span className="sdot" />
            {connected ? "后端已连接" : "后端未连接"}
          </span>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <h2
            className={clsx(thread && "title-editable")}
            title={thread ? "双击重命名" : undefined}
            onDoubleClick={async () => {
              if (!thread) return;
              const title = prompt("重命名任务", thread.title);
              if (title == null || !title.trim()) return;
              await api.renameThread(thread.id, title.trim());
              if (projectId) setThreads(await api.listThreads(projectId));
              setThread(await api.getThread(thread.id));
            }}
          >
            {thread?.title || "选择或创建任务"}
          </h2>
          {project && <span className="path" title={project.cwd}>{project.cwd}</span>}
          {branch && (
            <span className="chip">
              <GitBranch size={12} style={{ verticalAlign: -1, marginRight: 4 }} />
              {branch}
            </span>
          )}
          {running && <span className="chip accent">运行中</span>}
          {activeModel && (
            <span className="chip accent" title="当前模型">
              {models.find((m) => m.id === activeModel)?.name || activeModel}
            </span>
          )}
          {settings.effort && (
            <span className="chip" title="推理强度">
              {settings.effort}
            </span>
          )}
          <UsagePanel usage={usage} />
          {projectId && (
            <button
              className="icon-btn"
              title="新任务 (Ctrl+N)"
              onClick={() => void createThread()}
            >
              <Plus size={16} />
            </button>
          )}
          {threadId && (
            <button
              className="icon-btn"
              title="搜索对话 (Ctrl+F)"
              onClick={() => setShowMsgSearch((v) => !v)}
            >
              <Search size={16} />
            </button>
          )}
          {threadId && (
            <button className="icon-btn" title="导出 Markdown" onClick={exportThread}>
              <DownloadIcon size={16} />
            </button>
          )}
          <button
            className="icon-btn"
            title="Agent 日志 (Ctrl+Shift+L)"
            onClick={() =>
              setSettings((s) => {
                const next = { ...s, showLogs: !s.showLogs };
                localStorage.setItem("grok-webui-settings", JSON.stringify(next));
                return next;
              })
            }
          >
            <ScrollText size={16} />
          </button>
          <button className="icon-btn" title="设置 (Ctrl+/)" onClick={() => setSettingsOpen(true)}>
            <Settings size={16} />
          </button>
          <button className="icon-btn" title="插件管理" onClick={() => setPluginsOpen(true)}>
            <Puzzle size={16} />
          </button>
          <button
            className="icon-btn"
            title={showRight ? "隐藏侧栏" : "显示侧栏"}
            onClick={() => setShowRight((v) => !v)}
          >
            {showRight ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          </button>
          {projectId && (
            <button className="icon-btn" title="刷新变更" onClick={() => refreshSide(projectId)}>
              <RefreshCw size={16} />
            </button>
          )}
        </div>

        {settings.showLogs && (
          <div className="log-panel">
            <div className="log-head">
              Agent 日志
              <button type="button" className="icon-btn" onClick={() => setAgentLogs([])} title="清空">
                <Trash2 size={12} />
              </button>
            </div>
            <pre className="log-body">
              {agentLogs.length ? agentLogs.join("\n") : "（暂无日志）"}
            </pre>
          </div>
        )}

        <div className="messages" ref={messagesRef} onScroll={onMessagesScroll}>
          {err && (
            <div className="err" style={{ maxWidth: 860, margin: "0 auto", width: "100%" }}>
              {err}
              <button
                style={{ marginLeft: 12, textDecoration: "underline" }}
                onClick={() => setErr(null)}
              >
                关闭
              </button>
            </div>
          )}

          {showMsgSearch && thread && (
            <div className="msg-search-bar">
              <Search size={14} />
              <input
                autoFocus
                placeholder="搜索本任务消息…"
                value={msgQuery}
                onChange={(e) => setMsgQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setShowMsgSearch(false);
                    setMsgQuery("");
                  }
                }}
              />
              <span className="msg-search-count">
                {msgQuery.trim()
                  ? `${displayMessages.length}/${thread.messages.length}`
                  : thread.messages.length}
              </span>
              <button
                type="button"
                className="icon-btn"
                title="关闭"
                onClick={() => {
                  setShowMsgSearch(false);
                  setMsgQuery("");
                }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {running && (
            <div className="run-banner">
              <span className="run-banner-dot" />
              <span>Agent 运行中</span>
              <span className="run-banner-time">
                <Clock size={12} /> {fmtElapsed(runElapsed)}
              </span>
              <button type="button" className="run-banner-stop" onClick={cancel}>
                <Square size={12} /> 停止 · Esc
              </button>
            </div>
          )}

          {!thread && (
            <div className="empty">
              <h3>用 Grok 可视化改代码</h3>
              <p>
                添加本地项目 → 新建任务 → 描述目标。思考过程、工具调用、回复按时间线流式展示，侧栏可看 Git Diff
                都会在界面里展示。
              </p>
              {!projectId && (
                <button className="btn btn-primary" onClick={() => setModal(true)}>
                  <FolderPlus size={16} /> 添加项目
                </button>
              )}
              {projectId && (
                <button className="btn btn-primary" onClick={createThread}>
                  <Plus size={16} /> 新建任务
                </button>
              )}
            </div>
          )}

          {thread && thread.messages.length === 0 && (
            <div className="empty">
              <h3>从这里开始</h3>
              <p>描述你要做的事。Agent 会读仓库、改文件、跑命令。</p>
              <div className="suggestions">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => sendPrompt(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {thread && thread.messages.length > 0 && (
            <>
              {msgQuery.trim() && displayMessages.length === 0 && (
                <div className="empty" style={{ margin: "24px auto" }}>
                  <p>没有匹配「{msgQuery}」的消息</p>
                </div>
              )}
              <MessageList
                messages={displayMessages}
                bottomRef={bottomRef}
                expandThoughts={settings.expandThoughts !== false}
              />
            </>
          )}

          {showJumpBottom && (
            <button type="button" className="jump-bottom" onClick={jumpBottom} title="回到底部">
              <ArrowDown size={16} />
              最新
            </button>
          )}
        </div>

        <div className="composer">
          <div className={clsx("composer-box", listening && "listening")}>
            {listening && (
              <div className="voice-bar">
                <span className="voice-dot" />
                正在听…
                {interim ? <span className="voice-interim"> {interim}</span> : " 请说话"}
              </div>
            )}
            <textarea
              ref={taRef}
              placeholder={
                thread
                  ? listening
                    ? "实时语音识别中，文字会写入这里…"
                    : "描述任务… Enter 发送 · 麦克风可语音输入"
                  : "请先选择或创建一个任务"
              }
              value={listening && interim ? `${input}${input && !/[\s\n]$/.test(input) ? "" : ""}${interim}` : input}
              disabled={!thread}
              onChange={(e) => {
                if (listening && interim) {
                  const shown = e.target.value;
                  if (interim && shown.endsWith(interim)) {
                    onComposerChange(shown.slice(0, shown.length - interim.length));
                  } else {
                    onComposerChange(shown);
                  }
                } else {
                  onComposerChange(e.target.value);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  sendPrompt(input + (listening ? interim : ""));
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey && !atQuery) {
                  e.preventDefault();
                  sendPrompt(input + (listening ? interim : ""));
                }
                if (e.key === "Escape" && atQuery != null) {
                  setAtQuery(null);
                  setAtFiles([]);
                }
              }}
            />
            {atQuery != null && atFiles.length > 0 && (
              <div className="at-menu">
                {atFiles.slice(0, 12).map((f) => (
                  <button key={f} type="button" className="at-item" onClick={() => insertAtFile(f)}>
                    {f}
                  </button>
                ))}
              </div>
            )}
            <div className="composer-actions">
              <div className="model-picker" ref={modelPickerRef} title="切换模型（下一条消息生效）">
                {customModel ? (
                  <input
                    className="model-input"
                    value={modelId}
                    autoFocus
                    placeholder="模型 ID，如 grok-4.5"
                    onChange={(e) => setModelId(e.target.value.trim())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setCustomModel(false);
                        setModelMenuOpen(false);
                      }
                      if (e.key === "Escape") {
                        setCustomModel(false);
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className={clsx("model-trigger", modelMenuOpen && "open")}
                    onClick={() => setModelMenuOpen((v) => !v)}
                  >
                    <span className="model-trigger-label">
                      {models.find((m) => m.id === activeModel)?.name || activeModel || "选择模型"}
                      {models.find((m) => m.id === activeModel)?.is_default ? "（默认）" : ""}
                    </span>
                    <span className="model-caret">{modelMenuOpen ? "▴" : "▾"}</span>
                  </button>
                )}
                {modelMenuOpen && !customModel && (
                  <div className="model-menu" role="listbox">
                    <div className="model-menu-hint">
                      账号可用 {models.length} 个 · 点选即可（显示名 ≠ 内部 ID）
                    </div>
                    {models.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="option"
                        className={clsx("model-option", m.id === activeModel && "active")}
                        onClick={() => {
                          setModelId(m.id);
                          setCustomModel(false);
                          setModelMenuOpen(false);
                        }}
                      >
                        <span className="model-option-name">
                          {m.name}
                          {m.is_default ? "（默认）" : ""}
                        </span>
                        <span className="model-option-id">{m.id}</span>
                        {m.description && (
                          <span className="model-option-desc">{m.description}</span>
                        )}
                      </button>
                    ))}
                    {models.length === 0 && (
                      <div className="model-option-desc" style={{ padding: 10 }}>
                        暂无模型列表，可点「自定义」手动填 ID
                      </div>
                    )}
                    <button
                      type="button"
                      className="model-option custom"
                      onClick={() => {
                        setCustomModel(true);
                        setModelMenuOpen(false);
                      }}
                    >
                      <span className="model-option-name">自定义模型 ID…</span>
                      <span className="model-option-desc">手动输入任意可用 ID</span>
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className="model-toggle"
                  onClick={() => {
                    setCustomModel((v) => !v);
                    setModelMenuOpen(false);
                  }}
                  title={customModel ? "从列表选择" : "手动输入模型 ID"}
                >
                  {customModel ? "列表" : "自定义"}
                </button>
              </div>
              <span className="hint">
                {listening
                  ? "🎙 实时听写"
                  : input.trim()
                    ? "草稿已自动保存 · Enter 发送"
                    : "自动批准工具 · Ctrl+N 新任务"}
              </span>
              {speechOk && (
                <>
                  <select
                    className="lang-select"
                    value={speechLang}
                    onChange={(e) => setSpeechLang(e.target.value as SpeechLang)}
                    title="语音识别语言"
                    disabled={!thread}
                  >
                    <option value="zh-CN">中文</option>
                    <option value="zh-TW">粵/繁</option>
                    <option value="en-US">English</option>
                    <option value="ja-JP">日本語</option>
                  </select>
                  <button
                    className={clsx("btn", listening ? "btn-danger voice-btn" : "btn-ghost voice-btn")}
                    disabled={!thread}
                    onClick={() => {
                      clearSpeechError();
                      toggleSpeech();
                    }}
                    title={listening ? "停止语音" : "开始实时语音转文字"}
                  >
                    {listening ? <MicOff size={14} /> : <Mic size={14} />}
                    {listening ? "停止" : "语音"}
                  </button>
                </>
              )}
              {!speechOk && (
                <span className="hint" title="请使用 Chrome 或 Edge">
                  无语音 API
                </span>
              )}
              {running ? (
                <button className="btn btn-danger" onClick={cancel}>
                  <Square size={14} /> 停止
                </button>
              ) : (
                <button
                  className="btn btn-primary"
                  disabled={!thread || !(input + interim).trim() || !connected || !activeModel}
                  onClick={() => sendPrompt(input + (listening ? interim : ""))}
                >
                  <Send size={14} /> 发送
                </button>
              )}
            </div>
            {speechErr && (
              <div className="voice-error">
                {speechErr}
                <button type="button" onClick={clearSpeechError}>
                  关闭
                </button>
              </div>
            )}
          </div>
        </div>
      </main>

      {showRight && (
        <aside className="right">
          <div className="right-tabs">
            <button
              className={clsx(rightTab === "changes" && "active")}
              onClick={() => setRightTab("changes")}
            >
              变更 {gitFiles.length ? `(${gitFiles.length})` : ""}
            </button>
            <button
              className={clsx(rightTab === "files" && "active")}
              onClick={() => setRightTab("files")}
            >
              <Files size={12} style={{ marginRight: 4, verticalAlign: -1 }} />
              文件
            </button>
          </div>
          <div className="right-body">
            {rightTab === "changes" && (
              <>
                <div className="push-panel">
                  <div className="push-panel-title">提交并推送到 GitHub</div>
                  <textarea
                    className="commit-input"
                    placeholder="提交说明，例如：修复登录问题"
                    value={commitMsg}
                    onChange={(e) => setCommitMsg(e.target.value)}
                    rows={2}
                    disabled={gitBusy || !projectId}
                  />
                  <div className="push-actions">
                    <button
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      disabled={gitBusy || !projectId || !commitMsg.trim()}
                      onClick={doCommitPush}
                      title="git add -A && commit && push"
                    >
                      <Upload size={14} />
                      {gitBusy ? "处理中…" : "提交并推送"}
                    </button>
                    <button
                      className="btn btn-ghost"
                      disabled={gitBusy || !projectId || !commitMsg.trim()}
                      onClick={doCommitOnly}
                      title="仅本地 commit"
                    >
                      <Check size={14} />
                      仅提交
                    </button>
                    <button
                      className="btn btn-ghost"
                      disabled={gitBusy || !projectId}
                      onClick={doPushOnly}
                      title="仅 git push"
                    >
                      <Upload size={14} />
                      仅推送
                    </button>
                  </div>
                  {gitNotice && <div className="git-notice">{gitNotice}</div>}
                  <div className="push-hint">
                    使用本机 GITHUB_TOKEN / gh 凭据推送到 origin
                    {branch ? `（${branch}）` : ""}
                  </div>
                </div>

                <div style={{ marginBottom: 8 }}>
                  {gitFiles.length === 0 && (
                    <div style={{ color: "var(--text-mute)", fontSize: 12, padding: 8 }}>
                      工作区无变更
                    </div>
                  )}
                  {gitFiles.map((f) => (
                    <div
                      key={f.path}
                      className="git-file"
                      onClick={() => openGitFile(f.path)}
                    >
                      <span className={clsx("st", f.status.replace(/\s/g, ""))}>{f.status}</span>
                      <span className="fp">{f.path}</span>
                    </div>
                  ))}
                </div>
                <DiffView diff={diff} />
              </>
            )}
            {rightTab === "files" && (
              <>
                <FileTree tree={tree} active={activeFile} onOpen={openFile} />
                {activeFile && rightTab === "files" && diff && (
                  <div style={{ marginTop: 12, borderTop: "1px solid var(--border-soft)", paddingTop: 8 }}>
                    <div style={{ fontSize: 11, color: "var(--text-mute)", marginBottom: 6 }}>
                      {activeFile}
                    </div>
                    <DiffView diff={diff} />
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      )}

      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>添加本地项目</h3>
            <p>指向本机已有代码目录。Agent 会在该目录下读写与执行命令。</p>
            <label>显示名称（可空）</label>
            <input
              placeholder="例如：我的后端"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <label>绝对路径</label>
            <input
              placeholder="C:\Users\lenovo\projects\my-app"
              value={newCwd}
              onChange={(e) => setNewCwd(e.target.value)}
            />
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setModal(false)}>
                取消
              </button>
              <button className="btn btn-primary" onClick={addProject} disabled={!newCwd.trim()}>
                添加
              </button>
            </div>
          </div>
        </div>
      )}

      {pluginsOpen && <PluginsModal onClose={() => setPluginsOpen(false)} />}
      {settingsOpen && (
        <SettingsModal
          value={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {ghModal && (
        <div className="modal-backdrop" onClick={() => setGhModal(false)}>
          <div
            className="modal"
            style={{ width: "min(640px, calc(100vw - 32px))", maxHeight: "85vh", display: "flex", flexDirection: "column" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Github size={20} />
              GitHub 仓库
            </h3>
            {ghStatus?.connected ? (
              <p>
                已连接 <strong>@{ghStatus.login}</strong>
                {ghStatus.name ? `（${ghStatus.name}）` : ""}
                · 克隆到：
                <code style={{ fontSize: 12 }}>{cloneParent || "…"}</code>
              </p>
            ) : (
              <p style={{ color: "var(--danger)" }}>
                {ghStatus?.error || "未连接 GitHub"}
                <br />
                <span style={{ color: "var(--text-mute)", fontSize: 12 }}>
                  在终端执行 <code>gh auth login</code>，或设置环境变量{" "}
                  <code>GITHUB_TOKEN</code> 后重启 WebUI。
                </span>
              </p>
            )}

            {ghStatus?.connected && (
              <>
                <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                  <input
                    style={{ flex: 1, marginBottom: 0 }}
                    placeholder="搜索仓库名…"
                    value={ghQuery}
                    onChange={(e) => setGhQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") searchGithub();
                    }}
                  />
                  <button className="btn btn-ghost" onClick={searchGithub} disabled={ghLoading}>
                    <Search size={14} /> 搜索
                  </button>
                </div>
                <label style={{ marginBottom: 6 }}>克隆目录（父路径）</label>
                <input
                  value={cloneParent}
                  onChange={(e) => setCloneParent(e.target.value)}
                  placeholder="C:\Users\lenovo\projects"
                />
                <div
                  className="list"
                  style={{
                    maxHeight: 360,
                    border: "1px solid var(--border-soft)",
                    borderRadius: 8,
                    padding: 6,
                    marginBottom: 12,
                  }}
                >
                  {ghLoading && (
                    <div style={{ padding: 12, color: "var(--text-mute)", fontSize: 13 }}>
                      加载中…
                    </div>
                  )}
                  {!ghLoading && !ghRepos.length && (
                    <div style={{ padding: 12, color: "var(--text-mute)", fontSize: 13 }}>
                      没有仓库
                    </div>
                  )}
                  {ghRepos.map((r) => (
                    <div
                      key={r.id}
                      className="list-item"
                      style={{ alignItems: "center", cursor: "default" }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {r.private ? <Lock size={12} /> : <Globe size={12} />}
                          {r.full_name}
                        </div>
                        <div className="sub">
                          {r.description || "无描述"}
                          {r.language ? ` · ${r.language}` : ""}
                          {` · ★${r.stargazers_count}`}
                        </div>
                      </div>
                      <button
                        className="btn btn-primary"
                        style={{ flexShrink: 0, height: 28, fontSize: 12 }}
                        disabled={!!ghCloning}
                        onClick={() => cloneFromGithub(r)}
                      >
                        <Download size={12} />
                        {ghCloning === r.full_name ? "克隆中…" : "克隆并打开"}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setGhModal(false)}>
                关闭
              </button>
              {ghStatus?.connected && (
                <button className="btn btn-ghost" onClick={openGithub} disabled={ghLoading}>
                  <RefreshCw size={14} /> 刷新
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
