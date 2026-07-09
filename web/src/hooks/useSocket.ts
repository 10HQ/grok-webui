import { useCallback, useEffect, useRef, useState } from "react";

export type SocketEvent = { type: string; payload: any };

type Queued = { type: string; payload?: unknown };
type Listener = (ev: SocketEvent) => void;

/**
 * 进程级单例 WebSocket：避免 React 严格模式/重复挂载造成多连接反复断开。
 */
class SocketHub {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private queue: Queued[] = [];
  private attempt = 0;
  private closed = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private statusListeners = new Set<(ok: boolean) => void>();
  connected = false;

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onStatus(fn: (ok: boolean) => void) {
    this.statusListeners.add(fn);
    fn(this.connected);
    return () => this.statusListeners.delete(fn);
  }

  private setConnected(ok: boolean) {
    this.connected = ok;
    for (const fn of this.statusListeners) {
      try {
        fn(ok);
      } catch {
        /* ignore */
      }
    }
  }

  private emit(ev: SocketEvent) {
    for (const fn of this.listeners) {
      try {
        fn(ev);
      } catch {
        /* ignore */
      }
    }
  }

  private clearPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private flush() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    while (this.queue.length) {
      const item = this.queue.shift()!;
      try {
        this.ws.send(JSON.stringify(item));
      } catch {
        this.queue.unshift(item);
        break;
      }
    }
  }

  connect() {
    if (this.closed) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const proto = location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${location.host}/ws`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempt = 0;
      this.setConnected(true);
      this.flush();
      this.clearPing();
      // 心跳：避免中间设备/浏览器空闲断线
      this.pingTimer = setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          try {
            this.ws.send(JSON.stringify({ type: "ping", payload: { t: Date.now() } }));
          } catch {
            /* ignore */
          }
        }
      }, 20000);
    };

    ws.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data) as SocketEvent;
        if (data.type === "pong") return;
        this.emit(data);
      } catch {
        /* ignore */
      }
    };

    ws.onerror = () => {
      // 交给 onclose 重连
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.clearPing();
      this.setConnected(false);
      if (!this.closed) this.scheduleRetry();
    };
  }

  private scheduleRetry() {
    if (this.closed || this.retryTimer) return;
    this.attempt += 1;
    const n = Math.min(this.attempt, 6);
    const delay = Math.min(800 * 2 ** (n - 1), 12000);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  send(type: string, payload?: unknown): boolean {
    const msg = { type, payload };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
        return true;
      } catch {
        /* queue */
      }
    }
    if (type === "prompt" || type === "cancel" || type === "force_idle") {
      this.queue.push(msg);
      if (this.queue.length > 30) this.queue.shift();
    }
    // 确保在连
    this.connect();
    return false;
  }

  shutdown() {
    // 单例不因单个组件卸载而关闭，页面卸载时由 beforeunload 处理
  }

  forceClose() {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.clearPing();
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
    this.setConnected(false);
  }
}

const hub = new SocketHub();

// 页面加载即连接
if (typeof window !== "undefined") {
  hub.connect();
  window.addEventListener("online", () => hub.connect());
  window.addEventListener("beforeunload", () => {
    // 正常关页：不强制 kill agent（服务端已不在 disconnect 时杀）
  });
}

export function useSocket(onEvent: (ev: SocketEvent) => void) {
  const [connected, setConnected] = useState(hub.connected);
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    const offMsg = hub.subscribe((ev) => handler.current(ev));
    const offStatus = hub.onStatus(setConnected);
    hub.connect();
    return () => {
      offMsg();
      offStatus();
      // 不 close socket —— 单例保持
    };
  }, []);

  const send = useCallback((type: string, payload?: unknown) => hub.send(type, payload), []);

  return { connected, send, reconnects: 0 };
}
