/** 格式化 token 数量 */
export function fmtTok(n: number): string {
  if (!n || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(2)}K`;
  return String(Math.round(n));
}

export function contextPct(used: number, size: number): number | null {
  if (!size || size <= 0) return null;
  return Math.min(100, Math.round((used / size) * 1000) / 10);
}

/** 相对时间：刚刚 / 3 分钟前 / 昨天 … */
export function relativeTime(iso: string | number | Date): string {
  const t = typeof iso === "string" || typeof iso === "number" ? new Date(iso) : iso;
  const ms = t.getTime();
  if (!Number.isFinite(ms)) return "";
  const diff = Date.now() - ms;
  const sec = Math.round(diff / 1000);
  if (sec < 45) return "刚刚";
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} 分钟前`;
  if (sec < 86400) return `${Math.max(1, Math.round(sec / 3600))} 小时前`;
  if (sec < 86400 * 7) return `${Math.max(1, Math.round(sec / 86400))} 天前`;
  return t.toLocaleDateString();
}

export function debounce<T extends (...args: any[]) => void>(fn: T, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...args: Parameters<T>) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

const DRAFT_PREFIX = "grok-webui-draft:";

export function loadDraft(threadId: string): string {
  try {
    return localStorage.getItem(DRAFT_PREFIX + threadId) || "";
  } catch {
    return "";
  }
}

export function saveDraft(threadId: string, text: string) {
  try {
    if (!text.trim()) localStorage.removeItem(DRAFT_PREFIX + threadId);
    else localStorage.setItem(DRAFT_PREFIX + threadId, text);
  } catch {
    /* ignore */
  }
}

export function clearDraft(threadId: string) {
  try {
    localStorage.removeItem(DRAFT_PREFIX + threadId);
  } catch {
    /* ignore */
  }
}
