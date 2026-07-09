import type { Project, Thread, TreeNode, GitFile } from "../types";

const base = "";

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(base + url, {
      headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
      ...init,
    });
  } catch {
    throw new Error("无法连接后端，请确认已在 5200 端口启动 npm run dev");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    const msg = err.error || res.statusText || `HTTP ${res.status}`;
    if (res.status === 500 && /Internal Server Error/i.test(msg)) {
      throw new Error("服务暂时不可用（可能正在重启），请刷新页面重试");
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export type ModelInfo = {
  id: string;
  name: string;
  description?: string;
  context_window?: number;
  is_default?: boolean;
  supports_reasoning_effort?: boolean;
  reasoning_effort?: string | null;
  agent_type?: string;
};

export const api = {
  health: () => json<{ ok: boolean; model?: string }>("/api/health"),
  models: () =>
    json<{ models: ModelInfo[]; defaultId: string; source: string }>("/api/models"),
  listProjects: () => json<Project[]>("/api/projects"),
  addProject: (name: string, cwd: string) =>
    json<Project>("/api/projects", { method: "POST", body: JSON.stringify({ name, cwd }) }),
  removeProject: (id: string) => json<{ ok: boolean }>(`/api/projects/${id}`, { method: "DELETE" }),
  renameProject: (id: string, name: string) =>
    json<Project>(`/api/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),
  listThreads: (projectId: string) => json<Thread[]>(`/api/projects/${projectId}/threads`),
  createThread: (projectId: string, title?: string) =>
    json<Thread>(`/api/projects/${projectId}/threads`, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  getThread: (id: string) => json<Thread>(`/api/threads/${id}`),
  renameThread: (id: string, title: string) =>
    json<Thread>(`/api/threads/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  deleteThread: (id: string) => json<{ ok: boolean }>(`/api/threads/${id}`, { method: "DELETE" }),
  exportThreadUrl: (id: string) => `/api/threads/${id}/export`,
  tree: (projectId: string) =>
    json<{ cwd: string; tree: TreeNode[] }>(`/api/projects/${projectId}/tree`),
  file: (projectId: string, path: string) =>
    json<{ path: string; content: string }>(
      `/api/projects/${projectId}/file?path=${encodeURIComponent(path)}`
    ),
  searchFiles: (projectId: string, q: string) =>
    json<{ files: string[] }>(
      `/api/projects/${projectId}/search-files?q=${encodeURIComponent(q)}`
    ),
  git: (projectId: string) =>
    json<{ ok: boolean; branch?: string; files: GitFile[] }>(`/api/projects/${projectId}/git`),
  diff: (projectId: string, path?: string) =>
    json<{ diff: string }>(
      `/api/projects/${projectId}/diff${path ? `?path=${encodeURIComponent(path)}` : ""}`
    ),
  gitRemote: (projectId: string) =>
    json<{
      ok: boolean;
      remote?: string;
      url?: string;
      branch?: string;
      ahead?: number;
      behind?: number;
    }>(`/api/projects/${projectId}/git/remote`),
  gitCommit: (projectId: string, message: string, paths?: string[]) =>
    json<{ ok: boolean; commit?: string; message: string; staged: number }>(
      `/api/projects/${projectId}/git/commit`,
      { method: "POST", body: JSON.stringify({ message, paths }) }
    ),
  gitPush: (projectId: string) =>
    json<{ ok: boolean; message: string; remote?: string; branch?: string }>(
      `/api/projects/${projectId}/git/push`,
      { method: "POST", body: JSON.stringify({}) }
    ),
  gitCommitPush: (projectId: string, message: string) =>
    json<{
      ok: boolean;
      committed: boolean;
      pushed: boolean;
      commit?: string;
      message: string;
      detail: string;
    }>(`/api/projects/${projectId}/git/commit-push`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),

  githubStatus: () =>
    json<{
      connected: boolean;
      login?: string;
      name?: string | null;
      avatar_url?: string;
      html_url?: string;
      source?: string;
      error?: string;
    }>("/api/github/status"),

  githubRepos: (q?: string, page = 1) =>
    json<{
      repos: Array<{
        id: number;
        name: string;
        full_name: string;
        description: string | null;
        private: boolean;
        html_url: string;
        clone_url: string;
        default_branch: string;
        updated_at: string;
        language: string | null;
        stargazers_count: number;
      }>;
      page: number;
    }>(`/api/github/repos?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ""}`),

  githubClone: (body: {
    clone_url: string;
    full_name?: string;
    name?: string;
    target_parent?: string;
  }) =>
    json<{ project: Project; cwd: string }>("/api/github/clone", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  githubCloneParent: () => json<{ path: string }>("/api/github/clone-parent"),

  plugins: () =>
    json<{
      installed: PluginItem[];
      available: PluginItem[];
    }>("/api/plugins"),
  pluginsInstall: (source: string, trust = true) =>
    json<{ ok: boolean; message: string }>("/api/plugins/install", {
      method: "POST",
      body: JSON.stringify({ source, trust }),
    }),
  pluginsUninstall: (name: string) =>
    json<{ ok: boolean; message: string }>("/api/plugins/uninstall", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  pluginsEnable: (name: string) =>
    json<{ ok: boolean; message: string }>("/api/plugins/enable", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  pluginsDisable: (name: string) =>
    json<{ ok: boolean; message: string }>("/api/plugins/disable", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  pluginsUpdate: (name?: string) =>
    json<{ ok: boolean; message: string }>("/api/plugins/update", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  marketplace: () => json<{ sources: MarketplaceSource[] }>("/api/plugins/marketplace"),
  marketplaceAdd: (url: string) =>
    json<{ ok: boolean; message: string }>("/api/plugins/marketplace/add", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  marketplaceRemove: (url: string) =>
    json<{ ok: boolean; message: string }>("/api/plugins/marketplace/remove", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  marketplaceUpdate: (name?: string) =>
    json<{ ok: boolean; message: string }>("/api/plugins/marketplace/update", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
};

export type PluginItem = {
  status?: string;
  name: string;
  version?: string | null;
  description?: string | null;
  marketplace?: string | null;
  skill_count?: number;
  has_hooks?: boolean;
  has_agents?: boolean;
  has_mcp?: boolean;
  enabled?: boolean;
  path?: string;
  scope?: string;
  id?: string;
};

export type MarketplaceSource = {
  name: string;
  kind?: string;
  source?: { url?: string; branch?: string | null };
};
