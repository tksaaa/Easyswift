import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";
import { useRef } from "react";
import type { Key } from "@easyswift/shared/i18n";
import { toast } from "../components/toast";
import { errorText } from "./errors";
import { useI18n } from "./i18n";

/** Rows arrive as JSON whose shape is owned by the Worker; screens read named columns. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export class ApiErr extends Error { constructor(public status: number, public code: string, public detail?: unknown, public cid?: string) { super(code); } }
type Q = Record<string, string | number | boolean | null | undefined>;
export const qs = (q?: Q) => { const s = new URLSearchParams(); for (const [k, v] of Object.entries(q ?? {})) if (v !== undefined && v !== null && v !== "") s.set(k, String(v)); const t = s.toString(); return t ? "?" + t : ""; };

/** Cloudflare Access answers an expired sign-in with a redirect that a page request cannot follow. Loading the page again does follow it. */
function renewAccess() {
  const k = "es.access", last = Number(sessionStorage.getItem(k) ?? 0);
  if (Date.now() - last > 60_000) { sessionStorage.setItem(k, String(Date.now())); location.reload(); }
}
/** Phones drop idle connections, and browsers do not send a POST again by themselves. Repeats only what the server already treats as one action. */
async function send(url: string, init: RequestInit, repeat: boolean) {
  try { return await fetch(url, init); } catch (e) { if (!repeat) throw e; await new Promise((ok) => setTimeout(ok, 600)); return fetch(url, init); }
}
async function call<T>(method: string, path: string, body?: unknown, key?: string): Promise<T> {
  const raw = body instanceof Blob; let r: Response;
  try {
    r = await send("/api" + path, { method, credentials: "same-origin", redirect: "manual", headers: { ...(method === "GET" ? {} : { "x-requested-with": "easyswift" }), ...(body !== undefined ? { "content-type": raw ? body.type || "application/octet-stream" : "application/json" } : {}), ...(key ? { "idempotency-key": key } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }, method === "GET" || !!key || path === "/auth/login");
  } catch { throw new ApiErr(0, "offline"); }
  if (r.type === "opaqueredirect") { if (method === "GET" || path === "/auth/login") renewAccess(); throw new ApiErr(0, "access_expired"); }
  const j = (await r.json().catch(() => null)) as { error?: string; detail?: unknown; correlation_id?: string } | null;
  if (!r.ok) { const code = j?.error ?? "unknown"; if (code === "unauthenticated" || code === "password_change_required") window.dispatchEvent(new Event("es:session")); throw new ApiErr(r.status, code, j?.detail, j?.correlation_id); }
  return j as T;
}
export const api = {
  get: <T = Row>(path: string, q?: Q) => call<T>("GET", path + qs(q)),
  post: <T = Row>(path: string, body: unknown = {}, key?: string) => call<T>("POST", path, body, key),
  put: <T = Row>(path: string, body: unknown = {}) => call<T>("PUT", path, body),
  patch: <T = Row>(path: string, body: unknown = {}) => call<T>("PATCH", path, body),
  del: <T = Row>(path: string) => call<T>("DELETE", path),
};
export function useApi<T = Row>(path: string | null, q?: Q, o?: Partial<UseQueryOptions<T, ApiErr>>) {
  return useQuery<T, ApiErr>({ queryKey: [path, q ?? {}], queryFn: () => api.get<T>(path!, q), enabled: !!path, ...o });
}
const fresh = () => crypto.randomUUID();
/**
 * One user action. The idempotency key stays the same while the outcome is unknown (no connection, server error),
 * so pressing the button again can never record the same thing twice.
 */
export function useAction<V = void, R = Row>(fn: (v: V, key: string) => Promise<R>, o: { ok?: Key; quiet?: boolean; done?: (r: R, v: V) => void; fail?: (e: ApiErr) => boolean | void } = {}) {
  const key = useRef(fresh()), qc = useQueryClient(), i = useI18n();
  const m = useMutation<R, ApiErr, V>({
    mutationFn: (v) => fn(v, key.current),
    onSuccess: async (r, v) => { key.current = fresh(); if (o.ok) toast(i.t(o.ok)); o.done?.(r, v); await qc.invalidateQueries(); },
    onError: (e) => { if (e.status >= 400 && e.status < 500) key.current = fresh(); if (o.fail?.(e) || o.quiet) return; toast(errorText(i, e), "bad"); },
  });
  return { run: (v: V) => { if (!m.isPending) m.mutate(v); }, runAsync: m.mutateAsync, busy: m.isPending, error: m.error, reset: m.reset };
}
export const download = async (path: string, name: string) => {
  const r = await fetch("/api" + path, { credentials: "same-origin" }).catch(() => { throw new ApiErr(0, "offline"); });
  if (!r.ok) throw new ApiErr(r.status, ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "unknown");
  const u = URL.createObjectURL(await r.blob()), a = document.createElement("a"); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10_000);
};
