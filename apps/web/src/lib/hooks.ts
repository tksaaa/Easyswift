import { THEMES, type Theme } from "@easyswift/shared/settings";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { addDays, dayOf } from "@easyswift/shared/time";

/** Filters live in the address bar, so a view can be bookmarked and Back works. */
export function useParams2(): [Record<string, string>, (patch: Record<string, string | null | undefined>) => void] {
  const [sp, set] = useSearchParams(), v = useMemo(() => Object.fromEntries(sp), [sp]);
  const up = useCallback((patch: Record<string, string | null | undefined>) => set((p) => { const n = new URLSearchParams(p); for (const [k, x] of Object.entries(patch)) if (x) n.set(k, x); else n.delete(k); if (!("page" in patch)) n.delete("page"); return n; }, { replace: true }), [set]);
  return [v, up];
}
export function useDebounced<T>(v: T, ms = 250) { const [d, set] = useState(v); useEffect(() => { const h = setTimeout(() => set(v), ms); return () => clearTimeout(h); }, [v, ms]); return d; }
export function useMedia(q: string) { const [m, set] = useState(() => matchMedia(q).matches); useEffect(() => { const x = matchMedia(q), h = () => set(x.matches); x.addEventListener("change", h); return () => x.removeEventListener("change", h); }, [q]); return m; }
export function useOnline() { const [o, set] = useState(navigator.onLine); useEffect(() => { const h = () => set(navigator.onLine); addEventListener("online", h); addEventListener("offline", h); return () => { removeEventListener("online", h); removeEventListener("offline", h); }; }, []); return o; }
export function useLatest<T>(v: T) { const r = useRef(v); useEffect(() => { r.current = v; }); return r; }
export const today = () => dayOf(Date.now());
export const shift = (d: string, n: number) => addDays(d, n);
export function useTheme(): [Theme, (t: Theme) => void] {
  const [t, set] = useState<Theme>(() => THEMES.find((x) => x === localStorage.getItem("es.theme")) ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  useEffect(() => { document.documentElement.dataset.theme = t; document.dispatchEvent(new Event("es:theme")); }, [t]);
  return [t, (x) => { localStorage.setItem("es.theme", x); set(x); }];
}
