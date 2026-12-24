import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

export type LiveState = "live" | "connecting" | "offline";
/**
 * Listens for the server's revision number and reloads the operations screens when it changes.
 * The stream carries no business data, so a missed or repeated event costs nothing: the next read always returns the current state.
 */
export function useLive(): { state: LiveState; delay: number | null } {
  const qc = useQueryClient(), [state, set] = useState<LiveState>("connecting"), [delay, setDelay] = useState<number | null>(null), last = useRef(-1);
  useEffect(() => {
    let es: EventSource | null = null, stop = false, again: ReturnType<typeof setTimeout> | undefined, slow: ReturnType<typeof setTimeout> | undefined, rest: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/ops/") });
    const open = () => {
      if (stop || es) return; es = new EventSource("/api/live");
      es.onopen = () => { clearTimeout(slow); slow = undefined; set("live"); };
      es.onmessage = (e) => { const v = JSON.parse(e.data as string) as { revision: number; changed_at: number }; if (v.revision === last.current) return; if (last.current >= 0) setDelay(Math.max(0, Date.now() - v.changed_at)); last.current = v.revision; refresh(); };
      // The stream ends on purpose about once a minute and reopens by itself, so only a longer gap is shown.
      es.onerror = () => { slow ??= setTimeout(() => set("offline"), 4_000); if (es?.readyState === EventSource.CLOSED) { es = null; clearTimeout(again); again = setTimeout(open, 5_000); } };
    };
    const close = () => { es?.close(); es = null; };
    const seen = () => { clearTimeout(rest); if (document.hidden) rest = setTimeout(close, 60_000); else if (!es) { set("connecting"); open(); refresh(); } }; // a hidden tab stops asking after a minute
    open(); document.addEventListener("visibilitychange", seen); addEventListener("online", open);
    return () => { stop = true; close(); clearTimeout(again); clearTimeout(slow); clearTimeout(rest); document.removeEventListener("visibilitychange", seen); removeEventListener("online", open); };
  }, [qc]);
  return { state, delay };
}
