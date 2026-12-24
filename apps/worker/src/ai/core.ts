import { ApiError, insert, notFound, one, uid, type Ctx, type Param, type Row } from "../lib";
import type { Env } from "../env";

/** What the agent did or was refused. Ids and codes only: no message text, names or keys. */
export const event = (c: Ctx, kind: "security" | "connection" | "budget" | "tool" | "approval" | "memory" | "knowledge" | "task" | "publish", code: string, detail: Row = {}, severity: "info" | "warning" | "critical" = "info", task: string | null = null) =>
  insert(c.env, "ai_events", { id: uid("aev"), at: Date.now(), user_id: c.actor.id, task_id: task, kind, severity, code, detail: JSON.stringify(detail).slice(0, 1000) });
export const json = <T>(s: string | null | undefined, d: T): T => { try { return s ? (JSON.parse(s) as T) : d; } catch { return d; } };
/** Same object, same text: approvals are bound to this. */
export const canonical = (v: unknown): string => (Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).filter((k) => (v as Row)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Row)[k])}`).join(",")}}` : JSON.stringify(v ?? null));
export const must = async (env: Env, sql: string, ...p: Param[]): Promise<Row> => { const r = await one(env, sql, ...p); if (!r) throw notFound(); return r; };
export const code = (e: unknown) => (e instanceof ApiError ? e.code : "internal");

/* ── Test seam ── Tests replace the network and the clock of external services here. Nothing in the environment can reach it. */
let net: typeof fetch | null = null;
export const setAiFetch = (f: typeof fetch | null) => { net = f; };
export const fetcher: typeof fetch = (i, o) => (net ?? fetch)(i, o);
