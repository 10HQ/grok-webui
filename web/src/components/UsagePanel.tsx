import clsx from "clsx";
import { contextPct, fmtTok } from "../lib/format";

export type UsageState = {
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

export function UsagePanel({ usage }: { usage: UsageState | null }) {
  const pct =
    usage && usage.contextSize > 0
      ? contextPct(usage.contextUsed, usage.contextSize)
      : null;
  const hasIo = !!usage && (usage.lastInput > 0 || usage.lastOutput > 0 || usage.sumOutput > 0);

  return (
    <div
      className="usage-panel"
      title={
        usage
          ? [
              `上下文占用: ${usage.contextUsed} / ${usage.contextSize || "?"} tokens（ACP 可靠字段）`,
              hasIo
                ? `本轮 输入 ${usage.lastInput} · 输出 ${usage.lastOutput} · 推理 ${usage.lastReasoning} · 缓存 ${usage.lastCached}`
                : "输入/输出：Grok ACP 流式一般不下发明细，本轮完成后会估算",
              `累计 输入 ${usage.sumInput} · 输出 ${usage.sumOutput} · 推理 ${usage.sumReasoning}`,
              `回合 ${usage.turns}`,
            ].join("\n")
          : "发送消息后显示 Token 用量"
      }
    >
      <div className="usage-row">
        <span className="usage-label">Token</span>
        {usage ? (
          <>
            <span className="usage-main">
              上下文 {fmtTok(usage.contextUsed)}
              {usage.contextSize ? ` / ${fmtTok(usage.contextSize)}` : ""}
              {pct != null ? ` (${pct}%)` : ""}
            </span>
            <span className="usage-sep">|</span>
            <span className="usage-sub">
              {hasIo
                ? `本轮 ↑${fmtTok(usage.lastInput)} ↓${fmtTok(usage.lastOutput)}${
                    usage.lastReasoning ? ` 思${fmtTok(usage.lastReasoning)}` : ""
                  }`
                : usage.contextUsed > 0
                  ? "本轮明细待回合结束"
                  : "本轮 —"}
            </span>
            <span className="usage-sep">|</span>
            <span className="usage-sub">
              累计 ↓{fmtTok(usage.sumOutput)} · {usage.turns} 轮
            </span>
          </>
        ) : (
          <span className="usage-sub">用量：尚未统计</span>
        )}
      </div>
      {usage && usage.contextSize > 0 && (
        <div className="usage-bar">
          <div
            className={clsx(
              "usage-bar-fill",
              pct != null && pct >= 85 && "hot",
              pct != null && pct >= 70 && pct < 85 && "warm"
            )}
            style={{ width: `${pct ?? 0}%` }}
          />
        </div>
      )}
    </div>
  );
}
