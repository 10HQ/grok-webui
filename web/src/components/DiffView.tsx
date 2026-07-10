import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";

function statsOf(diff: string) {
  let add = 0;
  let del = 0;
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith("+") && !line.startsWith("+++")) add++;
    else if (line.startsWith("-") && !line.startsWith("---")) del++;
  }
  return { add, del };
}

export function DiffView({ diff }: { diff: string }) {
  const [ok, setOk] = useState(false);
  const stats = useMemo(() => (diff?.trim() ? statsOf(diff) : null), [diff]);

  if (!diff?.trim()) {
    return (
      <div style={{ color: "var(--text-mute)", fontSize: 12, padding: 8 }}>
        暂无变更（干净工作区，或当前目录不是 Git 仓库）
      </div>
    );
  }

  const lines = diff.split(/\r?\n/);

  return (
    <div className="diff-wrap">
      <div className="diff-toolbar">
        <span className="diff-stats">
          {stats && (
            <>
              <span className="diff-add-n">+{stats.add}</span>
              <span className="diff-del-n">−{stats.del}</span>
            </>
          )}
          <span className="diff-lines">{lines.length} 行</span>
        </span>
        <button
          type="button"
          className="md-code-copy"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(diff);
              setOk(true);
              setTimeout(() => setOk(false), 1200);
            } catch {
              /* ignore */
            }
          }}
        >
          {ok ? <Check size={12} /> : <Copy size={12} />}
          {ok ? "已复制" : "复制 diff"}
        </button>
      </div>
      <div className="diff-view">
        {lines.map((line, i) => {
          let cls = "diff-line";
          if (line.startsWith("+") && !line.startsWith("+++")) cls += " add";
          else if (line.startsWith("-") && !line.startsWith("---")) cls += " del";
          else if (
            line.startsWith("@@") ||
            line.startsWith("diff") ||
            line.startsWith("index") ||
            line.startsWith("---") ||
            line.startsWith("+++")
          )
            cls += " meta";
          return (
            <div key={i} className={cls}>
              <span className="diff-ln">{i + 1}</span>
              <span className="diff-tx">{line || " "}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
