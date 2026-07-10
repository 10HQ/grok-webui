import type { RefObject } from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Markdown } from "./Markdown";
import type { ThreadMessage, TimelineItem, ToolEvent } from "../types";
import { Wrench, Brain, ListChecks, Copy, Check, ChevronDown } from "lucide-react";
import clsx from "clsx";

function toolStatusLabel(status: string): string {
  const s = (status || "").toLowerCase();
  if (s === "running" || s === "in_progress") return "运行中";
  if (s === "pending") return "等待中";
  if (s === "completed" || s === "done" || s === "success") return "完成";
  if (s === "failed" || s === "error") return "失败";
  if (s === "cancelled" || s === "canceled") return "已取消";
  return status || "…";
}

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
  const running = st === "running" || st === "in_progress" || st === "pending";
  return (
    <details className="tool-card" open={running}>
      <summary>
        <Wrench size={14} />
        <span className="t-title">{title}</span>
        {paths?.[0] && (
          <span className="t-path" title={paths[0]}>
            {paths[0]}
          </span>
        )}
        <span className={`t-status ${st}`}>{toolStatusLabel(status)}</span>
      </summary>
      <div className="tool-body">
        {input != null && (
          <>
            <div className="tool-sec-label">输入</div>
            {typeof input === "string" ? input : JSON.stringify(input, null, 2)}
            {"\n\n"}
          </>
        )}
        {output != null && (
          <>
            <div className="tool-sec-label">输出</div>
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

/** 思考块：流式时默认展开、自动滚底、支持折叠/展开全文 */
function ThoughtBlock({
  text,
  streaming,
  forceOpen,
  index,
}: {
  text: string;
  streaming: boolean;
  forceOpen: boolean;
  index: number;
}) {
  const bodyRef = useRef<HTMLPreElement>(null);
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const chars = text.length;

  useEffect(() => {
    if (streaming || forceOpen) setOpen(true);
  }, [streaming, forceOpen]);

  useEffect(() => {
    if (!open || !streaming || !bodyRef.current) return;
    bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [text, open, streaming]);

  if (!text.trim()) return null;

  return (
    <div className={clsx("thought", streaming && "thinking", !open && "collapsed")}>
      <button
        type="button"
        className="thought-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <Brain size={14} className="thought-icon" />
        <span className="thought-title">
          思考过程
          {index > 0 ? ` · ${index + 1}` : ""}
        </span>
        {streaming && (
          <span className="thought-live">
            <span className="thought-pulse" />
            思考中
          </span>
        )}
        <span className="thought-meta">{chars.toLocaleString()} 字</span>
        <ChevronDown size={14} className={clsx("thought-chevron", open && "up")} />
      </button>
      {open && (
        <div className="thought-body-wrap">
          <pre
            ref={bodyRef}
            className={clsx("thought-body", expanded && "expanded")}
          >
            {text}
            {streaming && <span className="thought-caret" />}
          </pre>
          {chars > 800 && (
            <button
              type="button"
              className="thought-expand"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "收起" : "展开全部"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function PlanBox({
  entries,
}: {
  entries: Array<{ content: string; status?: string }>;
}) {
  if (!entries.length) return null;
  return (
    <div className="plan-box">
      <h4>
        <ListChecks size={12} style={{ display: "inline", marginRight: 6, verticalAlign: -1 }} />
        执行计划
      </h4>
      <ol>
        {entries.map((p, i) => (
          <li key={i}>
            {p.content}
            {p.status ? ` · ${p.status}` : ""}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** 旧消息无 timeline 时合成展示顺序 */
function synthesizeTimeline(m: Extract<ThreadMessage, { role: "assistant" }>): TimelineItem[] {
  if (m.timeline && m.timeline.length > 0) return m.timeline;
  const items: TimelineItem[] = [];
  if (m.thoughts?.trim()) {
    items.push({ id: `${m.id}-th`, kind: "thought", text: m.thoughts });
  }
  if (m.plan?.length) {
    items.push({ id: `${m.id}-pl`, kind: "plan", entries: m.plan });
  }
  for (const t of m.tools || []) {
    items.push({ id: `${m.id}-t-${t.id}`, kind: "tool", toolId: t.id });
  }
  if (m.text?.trim()) {
    items.push({ id: `${m.id}-tx`, kind: "text", text: m.text });
  }
  return items;
}

const UserMsg = memo(function UserMsg({ text }: { text: string }) {
  return (
    <div className="msg msg-user">
      <div className="bubble">
        <div className="msg-toolbar">
          <CopyBtn text={text} />
        </div>
        {text}
      </div>
    </div>
  );
});

const AssistantMsg = memo(function AssistantMsg({
  m,
  expandThoughts,
}: {
  m: Extract<ThreadMessage, { role: "assistant" }>;
  expandThoughts: boolean;
}) {
  const toolsById = useMemo(() => {
    const map = new Map<string, ToolEvent>();
    for (const t of m.tools || []) map.set(t.id, t);
    return map;
  }, [m.tools]);

  const items = useMemo(() => synthesizeTimeline(m), [m]);
  const streaming = m.status === "streaming";
  const lastThoughtId = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].kind === "thought") return items[i].id;
    }
    return null;
  }, [items]);
  let thoughtIdx = 0;

  const copyAll = [
    m.thoughts ? `【思考过程】\n${m.thoughts}\n\n` : "",
    m.text || m.error || "",
  ]
    .join("")
    .trim();

  const anyToolRunning = m.tools.some((t) =>
    /run|pend|progress|running|in_progress/i.test(t.status || "")
  );
  const phase =
    streaming && !m.text && (m.thoughts || !anyToolRunning)
      ? m.thoughts
        ? "thinking"
        : anyToolRunning
          ? "tools"
          : "thinking"
      : streaming && anyToolRunning
        ? "tools"
        : streaming
          ? "writing"
          : m.status;

  return (
    <div className={clsx("msg msg-assistant", streaming && "is-streaming")}>
      <div className="label-row">
        <div className="label">
          Grok · 助手
          {phase === "thinking" && <span className="phase-tag thinking">思考中</span>}
          {phase === "tools" && <span className="phase-tag tools">调用工具</span>}
          {phase === "writing" && <span className="phase-tag writing">生成中</span>}
          {m.status === "done" && m.thoughts && (
            <span className="phase-tag done">含思考</span>
          )}
        </div>
        {copyAll && <CopyBtn text={copyAll} />}
      </div>

      <div className="msg-stream">
        {items.map((item) => {
          if (item.kind === "thought") {
            const idx = thoughtIdx++;
            return (
              <ThoughtBlock
                key={item.id}
                text={item.text}
                streaming={
                  streaming && item.id === lastThoughtId && phase === "thinking"
                }
                forceOpen={expandThoughts || streaming}
                index={idx}
              />
            );
          }
          if (item.kind === "plan") {
            return <PlanBox key={item.id} entries={item.entries} />;
          }
          if (item.kind === "tool") {
            const t = toolsById.get(item.toolId);
            if (!t) return null;
            return (
              <ToolCard
                key={item.id}
                title={t.title}
                status={t.status}
                input={t.input}
                output={t.output}
                paths={t.paths}
              />
            );
          }
          if (item.kind === "text") {
            return (
              <div key={item.id} className="msg-text-block">
                <Markdown text={item.text} />
                {streaming && item.id === items.filter((x) => x.kind === "text").at(-1)?.id && (
                  <span className="stream-caret" aria-hidden />
                )}
              </div>
            );
          }
          return null;
        })}
      </div>

      {streaming && !m.text && !m.thoughts && items.length === 0 && (
        <div className="typing">
          <span />
          <span />
          <span />
          正在连接 Agent…
        </div>
      )}
      {streaming && m.thoughts && !m.text && (
        <div className="typing subtle">
          <span />
          <span />
          <span />
          思考写入中…
        </div>
      )}
      {m.status === "error" && <div className="err">{m.error || "执行出错"}</div>}
    </div>
  );
});

export function MessageList({
  messages,
  bottomRef,
  expandThoughts = true,
}: {
  messages: ThreadMessage[];
  bottomRef?: RefObject<HTMLDivElement | null>;
  /** 默认展开思考过程 */
  expandThoughts?: boolean;
}) {
  if (!messages.length) return null;

  return (
    <>
      {messages.map((m) =>
        m.role === "user" ? (
          <UserMsg key={m.id} text={m.text} />
        ) : (
          <AssistantMsg key={m.id} m={m} expandThoughts={expandThoughts} />
        )
      )}
      <div ref={bottomRef} />
    </>
  );
}
