import { useCallback, useEffect, useRef, useState } from "react";

export type SpeechLang = "zh-CN" | "en-US" | "zh-TW" | "ja-JP";

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: any) => void) | null;
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
};

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function speechSupported(): boolean {
  return typeof window !== "undefined" && !!getRecognitionCtor();
}

/**
 * 浏览器实时语音识别（Web Speech API）
 * Chrome / Edge 支持较好；Firefox 可能不可用。
 */
export function useSpeech(opts?: {
  lang?: SpeechLang;
  continuous?: boolean;
  onFinal?: (text: string) => void;
  onInterim?: (text: string) => void;
}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<SpeechLang>(opts?.lang || "zh-CN");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListen = useRef(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const supported = speechSupported();

  const stop = useCallback(() => {
    wantListen.current = false;
    try {
      recRef.current?.stop();
    } catch {
      /* ignore */
    }
    try {
      recRef.current?.abort();
    } catch {
      /* ignore */
    }
    recRef.current = null;
    setListening(false);
    setInterim("");
  }, []);

  const start = useCallback(() => {
    setError(null);
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setError("当前浏览器不支持语音识别，请用 Chrome / Edge");
      return;
    }

    // 重启前先停旧的
    try {
      recRef.current?.abort();
    } catch {
      /* ignore */
    }

    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = opts?.continuous !== false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    recRef.current = rec;
    wantListen.current = true;

    rec.onstart = () => setListening(true);

    rec.onresult = (ev: any) => {
      let interimBuf = "";
      let finalBuf = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        const t = r[0]?.transcript || "";
        if (r.isFinal) finalBuf += t;
        else interimBuf += t;
      }
      if (interimBuf) {
        setInterim(interimBuf);
        optsRef.current?.onInterim?.(interimBuf);
      }
      if (finalBuf) {
        setInterim("");
        optsRef.current?.onFinal?.(finalBuf);
      }
    };

    rec.onerror = (ev: any) => {
      const code = ev?.error || "error";
      // no-speech / aborted 不算致命
      if (code === "aborted" || code === "no-speech") return;
      if (code === "not-allowed") {
        setError("麦克风权限被拒绝，请在浏览器设置中允许");
        wantListen.current = false;
        setListening(false);
        return;
      }
      if (code === "network") {
        setError("语音服务网络错误（部分环境需能访问 Google 语音接口）");
        return;
      }
      setError(`语音识别错误: ${code}`);
    };

    rec.onend = () => {
      // continuous 模式下浏览器常会自动结束，需要自动续听
      if (wantListen.current && optsRef.current?.continuous !== false) {
        try {
          rec.start();
          return;
        } catch {
          // 稍后重试
          setTimeout(() => {
            if (!wantListen.current) return;
            try {
              rec.start();
            } catch {
              setListening(false);
              wantListen.current = false;
            }
          }, 250);
          return;
        }
      }
      setListening(false);
      setInterim("");
    };

    try {
      rec.start();
    } catch (e) {
      setError(String(e));
      setListening(false);
      wantListen.current = false;
    }
  }, [lang, opts?.continuous]);

  const toggle = useCallback(() => {
    if (listening || wantListen.current) stop();
    else start();
  }, [listening, start, stop]);

  useEffect(() => {
    return () => stop();
  }, [stop]);

  // 切换语言时若在听，重启
  useEffect(() => {
    if (!wantListen.current) return;
    stop();
    const t = setTimeout(() => start(), 100);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  return {
    supported,
    listening,
    interim,
    error,
    lang,
    setLang,
    start,
    stop,
    toggle,
    clearError: () => setError(null),
  };
}
