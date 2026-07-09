export type Project = {
  id: string;
  name: string;
  cwd: string;
  createdAt: string;
  updatedAt: string;
};

export type ToolEvent = {
  id: string;
  title: string;
  kind?: string;
  status: string;
  input?: unknown;
  output?: unknown;
  paths?: string[];
  ts: string;
};

export type ThreadMessage =
  | { id: string; role: "user"; text: string; ts: string }
  | {
      id: string;
      role: "assistant";
      text: string;
      thoughts: string;
      tools: ToolEvent[];
      plan?: Array<{ content: string; status?: string }>;
      ts: string;
      status: "streaming" | "done" | "error";
      error?: string;
    };

export type Thread = {
  id: string;
  projectId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ThreadMessage[];
  agentSessionId?: string | null;
  status: "idle" | "running" | "error";
  modelId?: string;
  usage?: {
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
  } | null;
};

export type TreeNode = {
  name: string;
  path: string;
  type: "file" | "dir";
  children?: TreeNode[];
};

export type GitFile = { path: string; status: string };
