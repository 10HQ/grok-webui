import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import fs from "node:fs";

const execFileAsync = promisify(execFile);

function findGrokBin(): string {
  if (process.env.GROK_BIN) return process.env.GROK_BIN;
  const home = process.env.USERPROFILE || process.env.HOME || "";
  return path.join(home, ".grok", "bin", process.platform === "win32" ? "grok.exe" : "grok");
}

async function grokPlugin(args: string[], timeout = 180000): Promise<string> {
  const bin = findGrokBin();
  if (!fs.existsSync(bin)) {
    throw new Error(`找不到 grok: ${bin}`);
  }
  try {
    const { stdout, stderr } = await execFileAsync(bin, ["plugin", ...args], {
      windowsHide: true,
      timeout,
      maxBuffer: 12 * 1024 * 1024,
      env: { ...process.env },
    });
    return (stdout || stderr || "").trim();
  } catch (e: any) {
    const msg = e?.stderr || e?.stdout || e?.message || String(e);
    throw new Error(String(msg).slice(0, 2000));
  }
}

function parseJsonSafe(text: string): unknown {
  const t = text.trim();
  if (!t) return null;
  // 有时前后有日志行，取第一个 [ 或 {
  const iArr = t.indexOf("[");
  const iObj = t.indexOf("{");
  let start = -1;
  if (iArr >= 0 && iObj >= 0) start = Math.min(iArr, iObj);
  else start = Math.max(iArr, iObj);
  if (start < 0) throw new Error(`非 JSON 输出: ${t.slice(0, 200)}`);
  return JSON.parse(t.slice(start));
}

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
  components?: unknown;
  [key: string]: unknown;
};

export async function listInstalled(): Promise<PluginItem[]> {
  const out = await grokPlugin(["list", "--json"]);
  const data = parseJsonSafe(out);
  return Array.isArray(data) ? (data as PluginItem[]) : [];
}

export async function listAvailable(): Promise<PluginItem[]> {
  const out = await grokPlugin(["list", "--json", "--available"]);
  const data = parseJsonSafe(out);
  return Array.isArray(data) ? (data as PluginItem[]) : [];
}

export async function pluginDetails(name: string): Promise<unknown> {
  const out = await grokPlugin(["details", name]);
  try {
    return parseJsonSafe(out);
  } catch {
    return { raw: out };
  }
}

export async function installPlugin(source: string, trust = true): Promise<{ ok: boolean; message: string }> {
  const src = source.trim();
  if (!src) throw new Error("需要 source（GitHub owner/repo、URL 或本地路径）");
  const args = ["install", src];
  if (trust) args.push("--trust");
  const out = await grokPlugin(args, 300000);
  return { ok: true, message: out || `已安装: ${src}` };
}

export async function uninstallPlugin(name: string, confirm = true): Promise<{ ok: boolean; message: string }> {
  const n = name.trim();
  if (!n) throw new Error("需要插件名");
  const args = ["uninstall", n];
  if (confirm) args.push("--confirm");
  const out = await grokPlugin(args);
  return { ok: true, message: out || `已卸载: ${n}` };
}

export async function enablePlugin(name: string): Promise<{ ok: boolean; message: string }> {
  const out = await grokPlugin(["enable", name.trim()]);
  return { ok: true, message: out || `已启用: ${name}` };
}

export async function disablePlugin(name: string): Promise<{ ok: boolean; message: string }> {
  const out = await grokPlugin(["disable", name.trim()]);
  return { ok: true, message: out || `已禁用: ${name}` };
}

export async function updatePlugins(name?: string): Promise<{ ok: boolean; message: string }> {
  const args = name?.trim() ? ["update", name.trim()] : ["update"];
  const out = await grokPlugin(args, 300000);
  return { ok: true, message: out || "更新完成" };
}

export async function marketplaceList(): Promise<unknown[]> {
  const out = await grokPlugin(["marketplace", "list", "--json"]);
  const data = parseJsonSafe(out);
  return Array.isArray(data) ? data : [];
}

export async function marketplaceAdd(url: string): Promise<{ ok: boolean; message: string }> {
  const u = url.trim();
  if (!u) throw new Error("需要 marketplace URL 或 owner/repo");
  const out = await grokPlugin(["marketplace", "add", u], 180000);
  return { ok: true, message: out || `已添加源: ${u}` };
}

export async function marketplaceRemove(url: string): Promise<{ ok: boolean; message: string }> {
  const u = url.trim();
  if (!u) throw new Error("需要 marketplace URL");
  const out = await grokPlugin(["marketplace", "remove", u]);
  return { ok: true, message: out || `已移除源: ${u}` };
}

export async function marketplaceUpdate(name?: string): Promise<{ ok: boolean; message: string }> {
  const args = name?.trim()
    ? ["marketplace", "update", name.trim()]
    : ["marketplace", "update"];
  const out = await grokPlugin(args, 300000);
  return { ok: true, message: out || "市场已刷新" };
}
