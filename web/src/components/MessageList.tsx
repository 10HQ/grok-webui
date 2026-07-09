import type { RefObject } from "react";
import { useState } from "react";
import { Markdown } from "./Markdown";
import type { ThreadMessage } from "../types";
import { Wrench, Brain, ListChecks, Copy, Check } from "lucide-react";

function ToolCard({
  title,
  status,
  input,
  output,
  paths,
}: {
  title: string;
  status: string;
  input?: unknown;
  output?: unknown;
  paths?: string[];
}) {
  const st = (status || "").toLowerCase();
  return (
    <details className="tool-card" open={st === "running" || st === "in_progress" || st === "pending"}>
      <summary>
        <Wrench size={14} />
        <span className="t-title">{title}</span>
        {paths?.[0] && (
          <span style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--text-mute)" }}>
            {paths[0]}
          </span>
        )}
        <span className={`t-status ${st}`}>{status || "…"}</span>
      </summary>
      <div className="tool-body">
        {input != null && (
          <>
            <div style={{ color: "var(--text-dim)", marginBottom: 4 }}>输入</div>
            {typeof input === "string" ? input : JSON.stringify(input, null, 2)}
            {"\n\n"}
          </>
        )}
        {output != null && (
          <>
            <div style={{ color: "var(--text-dim)", marginBottom: 4 }}>输出</div>
            {typeof output === "string" ? output : JSON.stringify(output, null, 2)}
          </>
        )}
        {input == null && output == null && "（无详情）"}
      </div>
    </details>
  );
}

function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="msg-copy"
      title="复制"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1200);
        } catch {
          /* ignore */
        }
      }}
    >
      {ok ? <Check size={12} /> : <Copy size={12} />}
      {ok ? "已复制" : "复制"}
    </button>
  );
}

export function MessageList({
  messages,
  bottomRef,
}: {
  messages: ThreadMessage[];
  bottomRef?: RefObject<HTMLDivElement | null>;
}) {
  if (!messages.length) return null;

  return (
    <>
      {messages.map((m) => {
        if (m.role === "user") {
          return (
            <div key={m.id} className="msg msg-user">
              <div className="bubble">
                <div className="msg-toolbar">
                  <CopyBtn text={m.text} />
                </div>
                {m.text}
              </div>
            </div>
          );
        }
        return (
          <div key={m.id} className="msg msg-assistant">
            <div className="label-row">
              <div className="label">Grok · 助手</div>
              {(m.text || m.thoughts) && (
                <CopyBtn
                  text={[m.thoughts ? `思考:\n${m.thoughts}\n\n` : "", m.text || m.error || ""]
                    .join("")
                    .trim()}
                />
              )}
            </div>

            {m.thoughts && (
              <details className="thought">
                <summary>
                  <Brain size={12} style={{ display: "inline", marginRight: 6, verticalAlign: -1 }} />
                  思考过程
                </summary>
                <pre>{m.thoughts}</pre>
              </details>
            )}

            {m.plan && m.plan.length > 0 && (
              <div className="plan-box">
                <h4>
                  <ListChecks size={12} style={{ display: "inline", marginRight: 6, verticalAlign: -1 }} />
                  执行计划
                </h4>
                <ol>
                  {m.plan.map((p, i) => (
                    <li key={i}>
                      {p.content}
                      {p.status ? ` · ${p.status}` : ""}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {m.tools.length > 0 && (
              <div className="tools">
                {m.tools.map((t) => (
                  <ToolCard
                    key={t.id}
                    title={t.title}
                    status={t.status}
                    input={t.input}
                    output={t.output}
                    paths={t.paths}
                  />
                ))}
              </div>
            )}

            {m.text && <Markdown text={m.text} />}
            {m.status === "streaming" && !m.text && (
              <div style={{ color: "var(--text-mute)", fontSize: 13 }}>正在生成…</div>
            )}
            {m.status === "error" && <div className="err">{m.error || "执行出错"}</div>}
          </div>
        );
      })}
      <div ref={bottomRef} />
    </>
  );
}
