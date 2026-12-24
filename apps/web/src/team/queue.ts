import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiErr } from "../lib/api";

/**
 * Steps tapped without a connection. Only order and car ids are kept on the phone, never a name, phone or address.
 * The server accepts a repeated step without repeating its effect, so sending one twice is harmless.
 */
export interface Step { path: string; order: string; car?: string; to: string; checklist?: boolean }
const KEY = "es.team.steps", read = (): Step[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Step[]; } catch { return []; } };
let steps = read(), busy = false; const subs = new Set<() => void>();
const save = (s: Step[]) => { steps = s; localStorage.setItem(KEY, JSON.stringify(s)); subs.forEach((f) => f()); };
export const useSteps = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => steps);
const send = (s: Step) => api.post(s.path, { to: s.to, ...(s.checklist ? { checklist: true } : {}) });
/** Sends now, or keeps the step when there is no connection. Steps already waiting go first, so the order never changes. */
export async function step(s: Step) { if (steps.length) { save([...steps, s]); void flush(); return; } try { await send(s); } catch (e) { if (e instanceof ApiErr && e.code === "offline") save([...steps, s]); else throw e; } }
let failed: ((e: ApiErr) => void) | null = null;
export async function flush() {
  if (busy) return false; busy = true; let sent = false;
  try { while (steps.length) { const s = steps[0]!; try { await send(s); sent = true; } catch (e) { const x = e as ApiErr; if (!x.status || x.status >= 500 || x.status === 401 || x.status === 429) break; failed?.(x); } save(steps.slice(1)); } } finally { busy = false; }
  return sent;
}
export function useFlush(onRefused: (e: ApiErr) => void) {
  const qc = useQueryClient();
  useEffect(() => { failed = onRefused; const go = () => void flush().then((x) => { if (x) void qc.invalidateQueries(); }); go(); addEventListener("online", go); const h = setInterval(go, 15_000); return () => { failed = null; removeEventListener("online", go); clearInterval(h); }; }, [onRefused, qc]);
}
