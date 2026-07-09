import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type ModelInfo = {
  id: string;
  name: string;
  description?: string;
  context_window?: number;
  is_default?: boolean;
  supports_reasoning_effort?: boolean;
  reasoning_effort?: string | null;
  agent_type?: string;
  hidden?: boolean;
};

function modelsCachePath(): string {
  const home = process.env.USERPROFILE || process.env.HOME || "";
  return path.join(home, ".grok", "models_cache.json");
}

function findGrokBin(): string {
  if (process.env.GROK_BIN) return process.env.GROK_BIN;
  const home = process.env.USERPROFILE || process.env.HOME || "";
  return path.join(home, ".grok", "bin", process.platform === "win32" ? "grok.exe" : "grok");
}

function parseFromCache(): { models: ModelInfo[]; defaultId: string } | null {
  const p = modelsCachePath();
  if (!fs.existsSync(p)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    const map = raw.models || {};
    const models: ModelInfo[] = [];
    for (const [id, entry] of Object.entries(map as Record<string, any>)) {
      const info = entry?.info || entry || {};
      if (info.hidden) continue;
      models.push({
        id: info.id || id,
        name: info.name || info.id || id,
        description: info.description || "",
        context_window: info.context_window,
        supports_reasoning_effort: !!info.supports_reasoning_effort,
        reasoning_effort: info.reasoning_effort ?? null,
        agent_type: info.agent_type,
        hidden: !!info.hidden,
      });
    }
    if (!models.length) return null;
    // default: env or grok-4.5 or first
    const envDefault = process.env.GROK_MODEL;
    const defaultId =
      (envDefault && models.some((m) => m.id === envDefault) && envDefault) ||
      (models.some((m) => m.id === "grok-4.5") && "grok-4.5") ||
      models[0].id;
    models.forEach((m) => {
      m.is_default = m.id === defaultId;
    });
    // default first
    models.sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.name.localeCompare(b.name));
    return { models, defaultId };
  } catch {
    return null;
  }
}

async function parseFromCli(): Promise<{ models: ModelInfo[]; defaultId: string } | null> {
  try {
    const bin = findGrokBin();
    const { stdout } = await execFileAsync(bin, ["models"], {
      windowsHide: true,
      timeout: 20000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const lines = stdout.split(/\r?\n/);
    let defaultId = process.env.GROK_MODEL || "grok-4.5";
    const models: ModelInfo[] = [];
    for (const line of lines) {
      const def = line.match(/Default model:\s*(\S+)/i);
      if (def) defaultId = def[1];
      const m = line.match(/^\s*[\*\-]\s+(\S+)/);
      if (m) {
        const id = m[1];
        if (id === "(default)") continue;
        models.push({
          id,
          name: id,
          is_default: line.includes("*") || id === defaultId,
        });
      }
    }
    if (!models.length) return null;
    if (!models.some((x) => x.id === defaultId)) defaultId = models[0].id;
    models.forEach((m) => {
      m.is_default = m.id === defaultId;
    });
    return { models, defaultId };
  } catch {
    return null;
  }
}

const FALLBACK: ModelInfo[] = [
  {
    id: "grok-4.5",
    name: "Grok 4.5",
    description: "默认前沿模型",
    is_default: true,
    context_window: 500000,
  },
  {
    id: "grok-composer-2.5-fast",
    name: "Composer 2.5",
    description: "更快的编码模型",
    is_default: false,
    context_window: 200000,
  },
];

export async function listModels(): Promise<{
  models: ModelInfo[];
  defaultId: string;
  source: "cache" | "cli" | "fallback";
}> {
  const cached = parseFromCache();
  if (cached) return { ...cached, source: "cache" };

  const cli = await parseFromCli();
  if (cli) return { ...cli, source: "cli" };

  const defaultId = process.env.GROK_MODEL || "grok-4.5";
  const models = FALLBACK.map((m) => ({
    ...m,
    is_default: m.id === defaultId,
  }));
  return { models, defaultId, source: "fallback" };
}
