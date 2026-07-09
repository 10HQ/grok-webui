import { useCallback, useEffect, useRef, useState } from "react";

export type SocketEvent = { type: string; payload: any };

type Queued = { type: string; payload?: unknown };

/**
 * 稳健 WebSocket：指数退避重连 + 心跳 + 断线期间消息队列
 */
export function useSocket(onEvent: (ev: SocketEvent) => void) {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [reconnects, setReconnects] = useState(0);
  const handler = useRef(onEvent);
  handler.current = onEvent;
  const queueRef = useRef<Queued[]>([]);
  const attemptRef = useRef(0);
  const pingTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const flushQueue = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    while (queueRef.current.length) {
      const item = queueRef.current.shift()!;
      try {
        ws.send(JSON.stringify(item));
      } catch {
        queueRef.current.unshift(item);
        break;
      }
    }
  }, []);

  useEffect(() => {
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ws: WebSocket | null = null;

    const clearPing = () => {
      if (pingTimer.current) {
        clearInterval(pingTimer.current);
        pingTimer.current = null;
      }
    };

    const connect = () => {
      if (closed) return;
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const url = `${proto}://${location.host}/ws`;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleRetry();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (closed) return;
        attemptRef.current = 0;
        setConnected(true);
        setReconnects((n) => n + 1);
        flushQueue();
        clearPing();
        pingTimer.current = setInterval(() => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            try {
              wsRef.current.send(JSON.stringify({ type: "ping", payload: { t: Date.now() } }));
            } catch {
              /* ignore */
            }
          }
        }, 25000);
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        clearPing();
        if (!closed) scheduleRetry();
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          /* ignore */
        }
      };

      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data) as SocketEvent;
          if (data.type === "pong") return;
          handler.current(data);
        } catch {
          /* ignore */
        }
      };
    };

    const scheduleRetry = () => {
      if (closed) return;
      attemptRef.current += 1;
      const n = Math.min(attemptRef.current, 6);
      const delay = Math.min(1000 * 2 ** (n - 1), 15000);
      retry = setTimeout(connect, delay);
    };

    connect();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      clearPing();
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
      wsRef.current = null;
    };
  }, [flushQueue]);

  const send = useCallback((type: string, payload?: unknown) => {
    const sock = wsRef.current;
    const msg = { type, payload };
    if (sock && sock.readyState === WebSocket.OPEN) {
      try {
        sock.send(JSON.stringify(msg));
        return true;
      } catch {
        /* fall through to queue */
      }
    }
    // 仅队列非高频控制消息
    if (type === "prompt" || type === "cancel" || type === "force_idle") {
      queueRef.current.push(msg);
      if (queueRef.current.length > 20) queueRef.current.shift();
    }
    return false;
  }, []);

  return { connected, send, reconnects };
}
