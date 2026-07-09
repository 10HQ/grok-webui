import { useEffect, useMemo, useState } from "react";
import {
  Puzzle,
  Download,
  Trash2,
  RefreshCw,
  Plus,
  Power,
  PowerOff,
  Store,
  Search,
} from "lucide-react";
import { api, type PluginItem, type MarketplaceSource } from "../hooks/useApi";

type Tab = "installed" | "market" | "sources";

export function PluginsModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("market");
  const [installed, setInstalled] = useState<PluginItem[]>([]);
  const [available, setAvailable] = useState<PluginItem[]>([]);
  const [sources, setSources] = useState<MarketplaceSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [customSource, setCustomSource] = useState("");
  const [marketUrl, setMarketUrl] = useState("");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, m] = await Promise.all([api.plugins(), api.marketplace()]);
      setInstalled(p.installed || []);
      setAvailable(p.available || []);
      setSources(m.sources || []);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const installedNames = useMemo(
    () => new Set(installed.map((p) => p.name.toLowerCase())),
    [installed]
  );

  const filter = (list: PluginItem[]) => {
    const s = q.trim().toLowerCase();
    if (!s) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(s) ||
        (p.description || "").toLowerCase().includes(s) ||
        (p.marketplace || "").toLowerCase().includes(s)
    );
  };

  const run = async (key: string, fn: () => Promise<{ message?: string }>) => {
    setBusy(key);
    setNotice(null);
    setError(null);
    try {
      const r = await fn();
      setNotice(r.message || "完成");
      await load();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal plugins-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Puzzle size={20} />
          插件管理
        </h3>
        <p style={{ marginBottom: 10 }}>
          对接 Grok CLI 插件系统：安装市场插件、GitHub 源、本地路径，启用/禁用/卸载。
        </p>

        <div className="plugin-tabs">
          <button className={tab === "market" ? "active" : ""} onClick={() => setTab("market")}>
            <Store size={14} /> 市场
          </button>
          <button
            className={tab === "installed" ? "active" : ""}
            onClick={() => setTab("installed")}
          >
            <Puzzle size={14} /> 已安装 ({installed.length})
          </button>
          <button className={tab === "sources" ? "active" : ""} onClick={() => setTab("sources")}>
            源
          </button>
          <button className="btn btn-ghost" style={{ marginLeft: "auto" }} onClick={() => load()} disabled={!!busy}>
            <RefreshCw size={14} /> 刷新
          </button>
        </div>

        {(tab === "market" || tab === "installed") && (
          <div style={{ display: "flex", gap: 8, margin: "10px 0" }}>
            <div style={{ position: "relative", flex: 1 }}>
              <Search
                size={14}
                style={{ position: "absolute", left: 10, top: 11, color: "var(--text-mute)" }}
              />
              <input
                style={{ paddingLeft: 30, marginBottom: 0 }}
                placeholder="搜索插件…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
          </div>
        )}

        {tab === "market" && (
          <>
            <div className="install-bar">
              <input
                style={{ flex: 1, marginBottom: 0 }}
                placeholder="自定义安装：owner/repo 或 https://github.com/... 或本地路径"
                value={customSource}
                onChange={(e) => setCustomSource(e.target.value)}
              />
              <button
                className="btn btn-primary"
                disabled={!customSource.trim() || !!busy}
                onClick={() =>
                  run(`install:${customSource}`, () => api.pluginsInstall(customSource.trim(), true))
                }
              >
                <Plus size={14} /> 安装
              </button>
            </div>
            <div className="plugin-list">
              {loading && <div className="plugin-empty">加载中…</div>}
              {!loading &&
                filter(available).map((p) => {
                  const isIn = installedNames.has(p.name.toLowerCase());
                  return (
                    <div key={`${p.marketplace}-${p.name}`} className="plugin-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="plugin-name">
                          {p.name}
                          {p.marketplace && (
                            <span className="plugin-badge">{p.marketplace}</span>
                          )}
                          {isIn && <span className="plugin-badge ok">已安装</span>}
                        </div>
                        <div className="plugin-desc">
                          {p.description || "无描述"}
                          {p.has_mcp ? " · MCP" : ""}
                          {p.has_hooks ? " · Hooks" : ""}
                          {p.has_agents ? " · Agents" : ""}
                        </div>
                      </div>
                      <button
                        className="btn btn-primary"
                        style={{ height: 28, fontSize: 12 }}
                        disabled={!!busy || isIn}
                        onClick={() =>
                          run(`install:${p.name}`, () =>
                            api.pluginsInstall(
                              // 市场插件用名字安装；若失败用户可改自定义
                              p.name,
                              true
                            )
                          )
                        }
                      >
                        <Download size={12} />
                        {busy === `install:${p.name}` ? "安装中…" : isIn ? "已装" : "安装"}
                      </button>
                    </div>
                  );
                })}
              {!loading && !filter(available).length && (
                <div className="plugin-empty">市场暂无匹配插件（可先刷新源）</div>
              )}
            </div>
          </>
        )}

        {tab === "installed" && (
          <div className="plugin-list">
            {loading && <div className="plugin-empty">加载中…</div>}
            {!loading &&
              filter(installed).map((p) => (
                <div key={p.id || p.name} className="plugin-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="plugin-name">
                      {p.name}
                      {p.version && <span className="plugin-badge">v{p.version}</span>}
                      {p.scope && <span className="plugin-badge">{p.scope}</span>}
                    </div>
                    <div className="plugin-desc">
                      {p.description || p.path || "已安装"}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <button
                      className="btn btn-ghost"
                      style={{ height: 28, fontSize: 12 }}
                      disabled={!!busy}
                      onClick={() =>
                        run(`enable:${p.name}`, () => api.pluginsEnable(p.name))
                      }
                      title="启用"
                    >
                      <Power size={12} />
                    </button>
                    <button
                      className="btn btn-ghost"
                      style={{ height: 28, fontSize: 12 }}
                      disabled={!!busy}
                      onClick={() =>
                        run(`disable:${p.name}`, () => api.pluginsDisable(p.name))
                      }
                      title="禁用"
                    >
                      <PowerOff size={12} />
                    </button>
                    <button
                      className="btn btn-ghost"
                      style={{ height: 28, fontSize: 12 }}
                      disabled={!!busy}
                      onClick={() =>
                        run(`update:${p.name}`, () => api.pluginsUpdate(p.name))
                      }
                      title="更新"
                    >
                      <RefreshCw size={12} />
                    </button>
                    <button
                      className="btn btn-danger"
                      style={{ height: 28, fontSize: 12 }}
                      disabled={!!busy}
                      onClick={() => {
                        if (!confirm(`确认卸载插件 ${p.name}？`)) return;
                        run(`rm:${p.name}`, () => api.pluginsUninstall(p.name));
                      }}
                      title="卸载"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            {!loading && !filter(installed).length && (
              <div className="plugin-empty">还没有已安装插件，去「市场」安装</div>
            )}
          </div>
        )}

        {tab === "sources" && (
          <>
            <div className="install-bar">
              <input
                style={{ flex: 1, marginBottom: 0 }}
                placeholder="添加市场源：owner/repo 或 git URL"
                value={marketUrl}
                onChange={(e) => setMarketUrl(e.target.value)}
              />
              <button
                className="btn btn-primary"
                disabled={!marketUrl.trim() || !!busy}
                onClick={() =>
                  run(`mkt-add`, () => api.marketplaceAdd(marketUrl.trim()))
                }
              >
                <Plus size={14} /> 添加源
              </button>
              <button
                className="btn btn-ghost"
                disabled={!!busy}
                onClick={() => run("mkt-upd", () => api.marketplaceUpdate())}
              >
                <RefreshCw size={14} /> 同步全部
              </button>
            </div>
            <div className="plugin-list">
              {sources.map((s) => (
                <div key={s.name} className="plugin-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="plugin-name">{s.name}</div>
                    <div className="plugin-desc">
                      {s.kind || "git"} · {s.source?.url || "—"}
                    </div>
                  </div>
                  <button
                    className="btn btn-danger"
                    style={{ height: 28, fontSize: 12 }}
                    disabled={!!busy || !s.source?.url}
                    onClick={() => {
                      if (!s.source?.url) return;
                      if (!confirm(`移除源 ${s.name}？`)) return;
                      run(`mkt-rm:${s.name}`, () =>
                        api.marketplaceRemove(s.source!.url!)
                      );
                    }}
                  >
                    <Trash2 size={12} /> 移除
                  </button>
                </div>
              ))}
              {!sources.length && <div className="plugin-empty">无市场源</div>}
            </div>
          </>
        )}

        {notice && <div className="git-notice" style={{ marginTop: 10 }}>{notice}</div>}
        {error && <div className="err" style={{ marginTop: 10 }}>{error}</div>}

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
