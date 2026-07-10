import { useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";

function CodeBlock({ className, children }: { className?: string; children?: ReactNode }) {
  const [ok, setOk] = useState(false);
  const lang = /language-([\w-]+)/.exec(className || "")?.[1] || "";
  const text = String(children ?? "").replace(/\n$/, "");

  return (
    <div className="md-code">
      <div className="md-code-head">
        <span className="md-code-lang">{lang || "code"}</span>
        <button
          type="button"
          className="md-code-copy"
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
      </div>
      <pre className={className}>
        <code className={className}>{text}</code>
      </pre>
    </div>
  );
}

export function Markdown({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const isBlock = Boolean(className) || String(children).includes("\n");
            if (!isBlock) {
              return (
                <code className="md-inline-code" {...props}>
                  {children}
                </code>
              );
            }
            return <CodeBlock className={className}>{children}</CodeBlock>;
          },
          pre({ children }) {
            // code 组件已包 pre，避免双重包裹
            return <>{children}</>;
          },
          a({ href, children }) {
            return (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {children}
              </a>
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
