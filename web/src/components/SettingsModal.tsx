import { Settings } from "lucide-react";

export type AppSettings = {
  theme: "dark" | "light";
  effort: "" | "low" | "medium" | "high";
  showLogs: boolean;
  autoScroll: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  effort: "high",
  showLogs: false,
  autoScroll: true,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem("grok-webui-settings");
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: AppSettings) {
  localStorage.setItem("grok-webui-settings", JSON.stringify(s));
}

export function SettingsModal({
  value,
  onChange,
  onClose,
}: {
  value: AppSettings;
  onChange: (s: AppSettings) => void;
  onClose: () => void;
}) {
  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => {
    const next = { ...value, [k]: v };
    onChange(next);
    saveSettings(next);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: "min(440px, calc(100vw - 32px))" }}>
        <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Settings size={18} /> 设置 / Settings
        </h3>
        <p>本地偏好，保存在浏览器 localStorage。</p>

        <label>主题 Theme</label>
        <select
          className="settings-select"
          value={value.theme}
          onChange={(e) => set("theme", e.target.value as "dark" | "light")}
        >
          <option value="dark">深色 Dark</option>
          <option value="light">浅色 Light</option>
        </select>

        <label>推理强度 Reasoning effort（Grok 4.5）</label>
        <select
          className="settings-select"
          value={value.effort}
          onChange={(e) => set("effort", e.target.value as AppSettings["effort"])}
        >
          <option value="high">High · 最高质量</option>
          <option value="medium">Medium · 均衡</option>
          <option value="low">Low · 更快</option>
          <option value="">默认（不传 --effort）</option>
        </select>

        <label className="settings-check">
          <input
            type="checkbox"
            checked={value.showLogs}
            onChange={(e) => set("showLogs", e.target.checked)}
          />
          显示 Agent 日志面板 Show agent logs
        </label>

        <label className="settings-check">
          <input
            type="checkbox"
            checked={value.autoScroll}
            onChange={(e) => set("autoScroll", e.target.checked)}
          />
          自动滚到最新消息 Auto-scroll
        </label>

        <div className="settings-help">
          <div>快捷键 Shortcuts</div>
          <ul>
            <li>
              <kbd>Ctrl</kbd>+<kbd>Enter</kbd> 发送 Send
            </li>
            <li>
              <kbd>Esc</kbd> 停止生成 Stop
            </li>
            <li>
              输入 <code>@</code> 引用项目文件 Mention files
            </li>
          </ul>
        </div>

        <div className="modal-actions">
          <button className="btn btn-primary" onClick={onClose}>
            完成 Done
          </button>
        </div>
      </div>
    </div>
  );
}
