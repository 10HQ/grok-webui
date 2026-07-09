import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type TreeNode = {
  name: string;
  path: string;
  type: "file" | "dir";
  children?: TreeNode[];
};

const IGNORE = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  ".grok",
  ".grok-webui",
]);

export function listTree(root: string, maxDepth = 3, rel = "", depth = 0): TreeNode[] {
  const abs = path.join(root, rel);
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(abs, { withFileTypes: true });
  } catch {
    return [];
  }

  const nodes: TreeNode[] = [];
  for (const ent of entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name);
  })) {
    if (ent.name.startsWith(".") && ent.name !== ".env.example") {
      if (IGNORE.has(ent.name) || ent.name === ".git") continue;
    }
    if (IGNORE.has(ent.name)) continue;
    const childRel = path.join(rel, ent.name).replace(/\\/g, "/");
    if (ent.isDirectory()) {
      const node: TreeNode = {
        name: ent.name,
        path: childRel,
        type: "dir",
      };
      if (depth < maxDepth) {
        node.children = listTree(root, maxDepth, childRel, depth + 1);
      }
      nodes.push(node);
    } else {
      nodes.push({ name: ent.name, path: childRel, type: "file" });
    }
  }
  return nodes;
}

export function readTextFile(root: string, relPath: string, maxBytes = 200_000): string {
  const abs = path.resolve(root, relPath);
  if (!abs.startsWith(path.resolve(root))) throw new Error("路径越界");
  const buf = fs.readFileSync(abs);
  if (buf.length > maxBytes) {
    return buf.subarray(0, maxBytes).toString("utf8") + "\n\n/* …截断 */";
  }
  return buf.toString("utf8");
}

export async function gitStatus(root: string): Promise<{
  ok: boolean;
  branch?: string;
  files: Array<{ path: string; status: string }>;
  raw?: string;
}> {
  try {
    const { stdout: branchOut } = await execFileAsync(
      "git",
      ["-C", root, "rev-parse", "--abbrev-ref", "HEAD"],
      { windowsHide: true }
    );
    const { stdout } = await execFileAsync("git", ["-C", root, "status", "--porcelain", "-u"], {
      windowsHide: true,
      maxBuffer: 5 * 1024 * 1024,
    });
    const files = stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const status = line.slice(0, 2).trim() || line.slice(0, 2);
        const p = line.slice(3).trim().replace(/^"+|"+$/g, "");
        return { path: p, status };
      });
    return { ok: true, branch: branchOut.trim(), files };
  } catch (e) {
    return { ok: false, files: [], raw: String(e) };
  }
}

export async function gitDiff(root: string, file?: string): Promise<string> {
  try {
    // 先确认是 git 仓库，避免把 usage 帮助刷到 UI
    await execFileAsync("git", ["-C", root, "rev-parse", "--is-inside-work-tree"], {
      windowsHide: true,
    });
  } catch {
    return "";
  }
  try {
    const args = ["-C", root, "diff", "--no-color"];
    if (file) args.push("--", file);
    const { stdout } = await execFileAsync("git", args, {
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
    });
    if (stdout) return stdout;
    const staged = await execFileAsync(
      "git",
      ["-C", root, "diff", "--cached", "--no-color", ...(file ? ["--", file] : [])],
      {
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
      }
    );
    return staged.stdout || "";
  } catch {
    return "";
  }
}

async function isGitRepo(root: string): Promise<boolean> {
  try {
    await execFileAsync("git", ["-C", root, "rev-parse", "--is-inside-work-tree"], {
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

export async function gitRemote(root: string): Promise<{
  ok: boolean;
  remote?: string;
  url?: string;
  branch?: string;
  ahead?: number;
  behind?: number;
}> {
  if (!(await isGitRepo(root))) return { ok: false };
  try {
    const { stdout: branchOut } = await execFileAsync(
      "git",
      ["-C", root, "rev-parse", "--abbrev-ref", "HEAD"],
      { windowsHide: true }
    );
    let url = "";
    try {
      const { stdout } = await execFileAsync(
        "git",
        ["-C", root, "remote", "get-url", "origin"],
        { windowsHide: true }
      );
      url = stdout.trim();
    } catch {
      /* no origin */
    }
    let ahead = 0;
    let behind = 0;
    try {
      await execFileAsync("git", ["-C", root, "fetch", "--dry-run"], {
        windowsHide: true,
        timeout: 15000,
      }).catch(() => null);
      const { stdout } = await execFileAsync(
        "git",
        ["-C", root, "rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
        { windowsHide: true }
      );
      const parts = stdout.trim().split(/\s+/);
      ahead = Number(parts[0] || 0);
      behind = Number(parts[1] || 0);
    } catch {
      /* no upstream */
    }
    return {
      ok: true,
      remote: url ? "origin" : undefined,
      url: url || undefined,
      branch: branchOut.trim(),
      ahead,
      behind,
    };
  } catch (e) {
    return { ok: false };
  }
}

function resolveGithubToken(): string | null {
  return (
    process.env.GITHUB_TOKEN ||
    process.env.GH_TOKEN ||
    process.env.GROK_GITHUB_TOKEN ||
    null
  );
}

async function resolveToken(): Promise<string | null> {
  const env = resolveGithubToken();
  if (env) return env;
  try {
    const { stdout } = await execFileAsync("gh", ["auth", "token"], {
      windowsHide: true,
      timeout: 10000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/** 带 GitHub token 的 git 环境，避免交互式弹窗；不把 token 写进 remote URL 文件 */
async function gitEnvWithAuth(): Promise<NodeJS.ProcessEnv> {
  const token = await resolveToken();
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
  };
  if (token) {
    // git 2.9+ 支持 extraheader；Bearer 对 classic PAT 与 fine-grained 都可用
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = "http.https://github.com/.extraheader";
    env.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: bearer ${token}`;
  }
  return env;
}

export async function gitCommit(
  root: string,
  message: string,
  opts?: { paths?: string[] }
): Promise<{ ok: boolean; commit?: string; message: string; staged: number }> {
  if (!(await isGitRepo(root))) {
    throw new Error("当前目录不是 Git 仓库");
  }
  const msg = (message || "").trim();
  if (!msg) throw new Error("提交说明不能为空");

  const env = await gitEnvWithAuth();

  // stage
  if (opts?.paths?.length) {
    await execFileAsync("git", ["-C", root, "add", "--", ...opts.paths], {
      windowsHide: true,
      env,
    });
  } else {
    await execFileAsync("git", ["-C", root, "add", "-A"], { windowsHide: true, env });
  }

  const { stdout: stagedOut } = await execFileAsync(
    "git",
    ["-C", root, "diff", "--cached", "--name-only"],
    { windowsHide: true, env }
  );
  const staged = stagedOut.split(/\r?\n/).filter(Boolean).length;
  if (staged === 0) {
    return { ok: false, message: "没有可提交的变更", staged: 0 };
  }

  // 若未配置 user，用临时 identity（不写进全局 gitconfig）
  let name = "Grok Code";
  let email = "grok-webui@local";
  try {
    const { stdout: n } = await execFileAsync("git", ["-C", root, "config", "user.name"], {
      windowsHide: true,
    });
    if (n.trim()) name = n.trim();
  } catch {
    /* use default */
  }
  try {
    const { stdout: e } = await execFileAsync("git", ["-C", root, "config", "user.email"], {
      windowsHide: true,
    });
    if (e.trim()) email = e.trim();
  } catch {
    /* use default */
  }

  await execFileAsync(
    "git",
    [
      "-C",
      root,
      "-c",
      `user.name=${name}`,
      "-c",
      `user.email=${email}`,
      "commit",
      "-m",
      msg,
    ],
    { windowsHide: true, env, maxBuffer: 4 * 1024 * 1024 }
  );

  const { stdout: sha } = await execFileAsync("git", ["-C", root, "rev-parse", "--short", "HEAD"], {
    windowsHide: true,
    env,
  });
  return { ok: true, commit: sha.trim(), message: msg, staged };
}

export async function gitPush(
  root: string,
  opts?: { setUpstream?: boolean }
): Promise<{ ok: boolean; message: string; remote?: string; branch?: string }> {
  if (!(await isGitRepo(root))) {
    throw new Error("当前目录不是 Git 仓库");
  }
  const env = await gitEnvWithAuth();
  const token = await resolveToken();
  if (!token) {
    throw new Error("未找到 GitHub Token（GITHUB_TOKEN / gh auth），无法推送");
  }

  const { stdout: branchOut } = await execFileAsync(
    "git",
    ["-C", root, "rev-parse", "--abbrev-ref", "HEAD"],
    { windowsHide: true, env }
  );
  const branch = branchOut.trim();

  let remoteUrl = "";
  try {
    const { stdout } = await execFileAsync("git", ["-C", root, "remote", "get-url", "origin"], {
      windowsHide: true,
      env,
    });
    remoteUrl = stdout.trim();
  } catch {
    throw new Error("没有 origin 远程，请先关联 GitHub 仓库");
  }

  const args = ["-C", root, "push"];
  if (opts?.setUpstream !== false) {
    // 无 upstream 时 -u；有的话也无害
    args.push("-u", "origin", branch);
  } else {
    args.push("origin", branch);
  }

  try {
    const { stdout, stderr } = await execFileAsync("git", args, {
      windowsHide: true,
      env,
      maxBuffer: 8 * 1024 * 1024,
      timeout: 120000,
    });
    const out = `${stdout || ""}\n${stderr || ""}`.trim();
    return {
      ok: true,
      message: out || `已推送到 origin/${branch}`,
      remote: remoteUrl.replace(/\/\/[^@]+@/, "//***@"),
      branch,
    };
  } catch (e: any) {
    const detail = e?.stderr || e?.message || String(e);
    // 脱敏
    const safe = String(detail).replace(/\/\/[^@\s]+@/g, "//***@").replace(/ghp_[A-Za-z0-9]+/g, "ghp_***");
    throw new Error(`推送失败: ${safe}`);
  }
}

/** 简易文件名搜索，用于 @ 引用 */
export function searchFiles(root: string, query: string, limit = 40): string[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const out: string[] = [];

  function walk(rel: string, depth: number) {
    if (out.length >= limit || depth > 6) return;
    const abs = path.join(root, rel);
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (out.length >= limit) break;
      if (IGNORE.has(ent.name) || (ent.name.startsWith(".") && ent.name !== ".env.example")) {
        if (ent.name !== ".github") continue;
      }
      const child = path.join(rel, ent.name).replace(/\\/g, "/");
      if (ent.isDirectory()) {
        walk(child === ent.name ? ent.name : child, depth + 1);
      } else if (ent.name.toLowerCase().includes(q) || child.toLowerCase().includes(q)) {
        out.push(child.startsWith("/") ? child.slice(1) : child);
      }
    }
  }
  walk("", 0);
  return out;
}

export async function gitCommitAndPush(
  root: string,
  message: string,
  opts?: { paths?: string[]; skipCommitIfClean?: boolean }
): Promise<{
  ok: boolean;
  committed: boolean;
  pushed: boolean;
  commit?: string;
  message: string;
  detail: string;
}> {
  const commitResult = await gitCommit(root, message, { paths: opts?.paths });
  if (!commitResult.ok) {
    // 干净工作区：仍尝试 push 本地未推送的 commit
    if (opts?.skipCommitIfClean !== false) {
      try {
        const pushResult = await gitPush(root);
        return {
          ok: true,
          committed: false,
          pushed: true,
          message: "无新变更，已推送本地已有提交",
          detail: pushResult.message,
        };
      } catch (e) {
        return {
          ok: false,
          committed: false,
          pushed: false,
          message: commitResult.message,
          detail: String(e),
        };
      }
    }
    return {
      ok: false,
      committed: false,
      pushed: false,
      message: commitResult.message,
      detail: commitResult.message,
    };
  }

  const pushResult = await gitPush(root);
  return {
    ok: true,
    committed: true,
    pushed: true,
    commit: commitResult.commit,
    message: `已提交 ${commitResult.commit} 并推送`,
    detail: pushResult.message,
  };
}
