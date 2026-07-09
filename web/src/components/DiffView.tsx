export function DiffView({ diff }: { diff: string }) {
  if (!diff?.trim()) {
    return (
      <div style={{ color: "var(--text-mute)", fontSize: 12, padding: 8 }}>
        暂无变更（干净工作区，或当前目录不是 Git 仓库）
      </div>
    );
  }
  const lines = diff.split(/\r?\n/);
  return (
    <div className="diff-view">
      {lines.map((line, i) => {
        let cls = "diff-line";
        if (line.startsWith("+") && !line.startsWith("+++")) cls += " add";
        else if (line.startsWith("-") && !line.startsWith("---")) cls += " del";
        else if (line.startsWith("@@") || line.startsWith("diff") || line.startsWith("index"))
          cls += " meta";
        return (
          <div key={i} className={cls}>
            {line || " "}
          </div>
        );
      })}
    </div>
  );
}
