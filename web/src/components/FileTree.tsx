import { useState } from "react";
import { ChevronDown, ChevronRight, File, Folder } from "lucide-react";
import type { TreeNode } from "../types";
import clsx from "clsx";

function Node({
  node,
  depth,
  active,
  onOpen,
}: {
  node: TreeNode;
  depth: number;
  active?: string;
  onOpen: (path: string) => void;
}) {
  const [open, setOpen] = useState(depth < 1);
  if (node.type === "dir") {
    return (
      <div className="tree-node">
        <div
          className="tree-row"
          style={{ paddingLeft: 6 + depth * 10 }}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <Folder size={14} />
          <span>{node.name}</span>
        </div>
        {open &&
          node.children?.map((c) => (
            <Node key={c.path} node={c} depth={depth + 1} active={active} onOpen={onOpen} />
          ))}
      </div>
    );
  }
  return (
    <div
      className={clsx("tree-row", active === node.path && "active")}
      style={{ paddingLeft: 6 + depth * 10 + 18 }}
      onClick={() => onOpen(node.path)}
    >
      <File size={14} />
      <span>{node.name}</span>
    </div>
  );
}

export function FileTree({
  tree,
  active,
  onOpen,
}: {
  tree: TreeNode[];
  active?: string;
  onOpen: (path: string) => void;
}) {
  if (!tree.length) {
    return <div style={{ color: "var(--text-mute)", fontSize: 12, padding: 8 }}>空目录或无权访问</div>;
  }
  return (
    <div>
      {tree.map((n) => (
        <Node key={n.path} node={n} depth={0} active={active} onOpen={onOpen} />
      ))}
    </div>
  );
}
