import { useCallback, useEffect, useRef, useState } from "react";

export type SocketEvent = { type: string; payload: any };

export function useSocket(onEvent: (ev: SocketEvent) => void) {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ws: WebSocket | null = null;

    const connect = () => {
      if (closed) return;
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const url = `${proto}://${location.host}/ws`;
      try {
        ws = new WebSocket(url);
      } catch {
        if (!closed) retry = setTimeout(connect, 2000);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (!closed) setConnected(true);
      };
      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        // 退避重连，不要疯狂刷
        if (!closed) retry = setTimeout(connect, 2000);
      };
      ws.onerror = () => {
        // 交给 onclose 重连
        try {
          ws?.close();
        } catch {
          /* ignore */
        }
      };
      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data) as SocketEvent;
          handler.current(data);
        } catch {
          /* ignore */
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
      wsRef.current = null;
    };
  }, []);

  const send = useCallback((type: string, payload?: unknown) => {
    const sock = wsRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(JSON.stringify({ type, payload }));
      return true;
    }
    return false;
  }, []);

  // re-export for callers that need raw send with model etc.

  return { connected, send };
}
