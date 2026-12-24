import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

export type LiveState = "live" | "connecting" | "offline";
/**
 * Listens for the server's revision number and reloads the operations screens when it changes.
 * The stream carries no business data, so a missed or repeated event costs nothing: the next read always returns the current state.
 */
export function useLive(enabled = true): { state: LiveState; delay: number | null } {
  const qc = useQueryClient(), [state, set] = useState<LiveState>("connecting"), [delay, setDelay] = useState<number | null>(null), last = useRef(-1);
  useEffect(() => {
    if (!enabled) return;
    let es: EventSource | null = null, stop = false, again: ReturnType<typeof setTimeout> | undefined, slow: ReturnType<typeof setTimeout> | undefined, rest: ReturnType<typeof setTimeout> | undefined;
    // Only active views refetch. In particular, toggling the map or opening a
    // booking must not discard the current search, filters or edited forms.
    const refresh = () => void qc.invalidateQueries({ type: "active", predicate: (q) => {
      const path = String(q.queryKey[0]);
      return path.startsWith("/ops/") || ["/orders", "/orders/counts", "/analytics/overview", "/notifications", "/conversations"].includes(path);
    } });
    const open = () => {
      if (stop || es || document.hidden || !navigator.onLine) return; es = new EventSource("/api/live");
      es.onopen = () => { clearTimeout(slow); slow = undefined; set("live"); };
      es.onmessage = (e) => { const v = JSON.parse(e.data as string) as { revision: number; changed_at: number }; if (v.revision === last.current) return; if (last.current >= 0) setDelay(Math.max(0, Date.now() - v.changed_at)); last.current = v.revision; refresh(); };
      // The stream ends on purpose about once a minute and reopens by itself, so only a longer gap is shown.
      es.onerror = () => { slow ??= setTimeout(() => set("offline"), 4_000); if (es?.readyState === EventSource.CLOSED) { es = null; clearTimeout(again); again = setTimeout(open, 5_000); } };
    };
    const close = () => { clearTimeout(again); clearTimeout(slow); slow = undefined; es?.close(); es = null; };
    const offline = () => { close(); set("offline"); };
    const seen = () => { clearTimeout(rest); if (document.hidden) rest = setTimeout(close, 60_000); else if (navigator.onLine) { if (!es) { set("connecting"); open(); } refresh(); } }; // a hidden tab stops asking after a minute
    if (navigator.onLine) open(); else offline();
    document.addEventListener("visibilitychange", seen); addEventListener("online", seen); addEventListener("offline", offline);
    return () => { stop = true; close(); clearTimeout(rest); document.removeEventListener("visibilitychange", seen); removeEventListener("online", seen); removeEventListener("offline", offline); };
  }, [qc, enabled]);
  return { state, delay };
}
