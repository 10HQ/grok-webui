import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const execFileAsync = promisify(execFile);

export type GhUser = {
  login: string;
  name?: string | null;
  avatar_url?: string;
  html_url?: string;
};

export type GhRepo = {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  html_url: string;
  clone_url: string;
  ssh_url: string;
  default_branch: string;
  updated_at: string;
  language: string | null;
  stargazers_count: number;
};

function tokenFromEnv(): string | null {
  return (
    process.env.GITHUB_TOKEN ||
    process.env.GH_TOKEN ||
    process.env.GROK_GITHUB_TOKEN ||
    null
  );
}

async function ghToken(): Promise<string | null> {
  const env = tokenFromEnv();
  if (env) return env;
  try {
    const { stdout } = await execFileAsync("gh", ["auth", "token"], {
      windowsHide: true,
      timeout: 10000,
    });
    const t = stdout.trim();
    return t || null;
  } catch {
    return null;
  }
}

async function apiFetch<T>(urlPath: string, token: string): Promise<T> {
  const res = await fetch(`https://api.github.com${urlPath}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "grok-webui",
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json() as Promise<T>;
}

export async function getGithubStatus(): Promise<{
  connected: boolean;
  login?: string;
  name?: string | null;
  avatar_url?: string;
  html_url?: string;
  source?: "env" | "gh";
  error?: string;
}> {
  try {
    const envTok = tokenFromEnv();
    const token = await ghToken();
    if (!token) {
      return {
        connected: false,
        error: "未检测到 GitHub 登录。请设置 GITHUB_TOKEN，或运行 gh auth login",
      };
    }
    const user = await apiFetch<GhUser>("/user", token);
    return {
      connected: true,
      login: user.login,
      name: user.name,
      avatar_url: user.avatar_url,
      html_url: user.html_url,
      source: envTok ? "env" : "gh",
    };
  } catch (e) {
    return { connected: false, error: String(e) };
  }
}

export async function listRepos(opts?: {
  page?: number;
  per_page?: number;
  query?: string;
}): Promise<{ repos: GhRepo[]; page: number }> {
  const token = await ghToken();
  if (!token) throw new Error("GitHub 未连接");

  const page = opts?.page || 1;
  const per_page = Math.min(opts?.per_page || 30, 100);
  const q = (opts?.query || "").trim();

  if (q) {
    // 搜自己的仓库
    const user = await apiFetch<GhUser>("/user", token);
    const data = await apiFetch<{ items: GhRepo[] }>(
      `/search/repositories?q=${encodeURIComponent(`${q} user:${user.login}`)}&per_page=${per_page}&page=${page}`,
      token
    );
    return { repos: data.items || [], page };
  }

  const repos = await apiFetch<GhRepo[]>(
    `/user/repos?sort=updated&per_page=${per_page}&page=${page}&affiliation=owner,collaborator,organization_member`,
    token
  );
  return { repos, page };
}

export async function cloneRepo(opts: {
  cloneUrl: string;
  targetDir: string;
  name?: string;
}): Promise<{ cwd: string }> {
  const parent = path.resolve(opts.targetDir);
  if (!fs.existsSync(parent)) {
    fs.mkdirSync(parent, { recursive: true });
  }

  // 从 URL 推断目录名
  let folder = opts.name;
  if (!folder) {
    const base = opts.cloneUrl.replace(/\.git$/i, "").split("/").pop() || "repo";
    folder = base;
  }
  const cwd = path.join(parent, folder);
  if (fs.existsSync(cwd)) {
    // 已存在则直接用
    return { cwd };
  }

  await new Promise<void>((resolve, reject) => {
    const args = ["clone", opts.cloneUrl, cwd];
    const child = spawn("git", args, {
      windowsHide: true,
      env: {
        ...process.env,
        // 让 git 走已有 gh/凭据
        GIT_TERMINAL_PROMPT: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let err = "";
    child.stderr?.on("data", (d) => {
      err += d.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(err || `git clone 失败 code=${code}`));
    });
  });

  return { cwd };
}

export function defaultCloneParent(): string {
  const home = process.env.USERPROFILE || process.env.HOME || process.cwd();
  const dir = path.join(home, "projects");
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      return home;
    }
  }
  return dir;
}
