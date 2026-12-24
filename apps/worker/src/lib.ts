import type { Permission } from "@easyswift/shared/access";
import type { Env } from "./env";

export class ApiError extends Error {
  constructor(public status: number, public code: string, public detail?: unknown) { super(code); }
}
export const notFound = () => new ApiError(404, "not_found");
export const bad = (code: string, detail?: unknown) => new ApiError(422, code, detail);
export const conflict = (code: string, detail?: unknown) => new ApiError(409, code, detail);

export interface Actor { id: string | null; name: string; permissions: Set<string>; employee_id: string | null; roles: string[] }
export const SYSTEM: Actor = { id: null, name: "system", permissions: new Set(), employee_id: null, roles: [] };
/** Everything a service needs: bindings, who is acting, and the id that ties logs together. */
export interface Ctx { env: Env; actor: Actor; cid: string; now: number }
export const systemCtx = (env: Env, cid: string = crypto.randomUUID()): Ctx => ({ env, actor: SYSTEM, cid, now: Date.now() });
export const can = (c: Ctx, p: Permission) => c.actor.permissions.has(p);

export const uid = (p: string) => `${p}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- D1 rows are untyped at the driver boundary
export type Row = Record<string, any>;
export type Param = string | number | null | undefined;
const bind = (env: Env, sql: string, p: Param[]) => env.DB.prepare(sql).bind(...p.map((x) => (x === undefined ? null : x)));
export const st = (env: Env, sql: string, ...p: Param[]) => bind(env, sql, p);
export const all = async <T = Row>(env: Env, sql: string, ...p: Param[]): Promise<T[]> => (await bind(env, sql, p).all<T>()).results;
export const one = async <T = Row>(env: Env, sql: string, ...p: Param[]): Promise<T | null> => (await bind(env, sql, p).first<T>()) ?? null;
export const run = async (env: Env, sql: string, ...p: Param[]) => { try { return (await bind(env, sql, p).run()).meta.changes; } catch (e) { throw dbError(e); } };

export function insert(env: Env, table: string, row: Record<string, Param>, suffix = "") {
  const k = Object.keys(row);
  return bind(env, `INSERT INTO ${table} (${k.join(",")}) VALUES (${k.map(() => "?").join(",")}) ${suffix}`, k.map((x) => row[x]));
}
export function update(env: Env, table: string, id: string, row: Record<string, Param>) {
  const k = Object.keys(row);
  return bind(env, `UPDATE ${table} SET ${k.map((x) => `${x}=?`).join(",")} WHERE id=?`, [...k.map((x) => row[x]), id]);
}

const CONSTRAINTS: [RegExp, number, string][] = [
  [/resource_slots/, 409, "booking_conflict"], [/batch_guard_ck/, 409, "stale_record"], [/orders_paid_ck|subs_paid_ck/, 422, "overpayment"], [/orders_refund_ck|pay_ck/, 422, "refund_exceeds_payment"],
  [/subs_credits_ck|no_credits_left/, 409, "no_credits_left"], [/subscription_usage|subscription_reservations/, 409, "credit_already_used"], [/inv_stock_ck|team_stock_ck/, 409, "insufficient_stock"], [/loy_ck/, 409, "insufficient_points"], [/loyalty_transactions/, 409, "already_rewarded"],
  [/promo_uses_ck/, 409, "promo_exhausted"], [/customers\.phone/, 409, "duplicate_phone"], [/users\.email/, 409, "duplicate_email"], [/idempotency_key/, 409, "duplicate_request"], [/reconciliations/, 409, "day_closed"],
  [/append_only|completed_order_frozen/, 409, "record_locked"], [/FOREIGN KEY/, 409, "in_use_or_missing"], [/UNIQUE/, 409, "duplicate"], [/CHECK|NOT NULL/, 422, "invalid_value"],
];
export function dbError(e: unknown): unknown {
  const m = e instanceof Error ? e.message + " " + String((e as { cause?: unknown }).cause ?? "") : "";
  if (!/constraint|append_only|no_credits_left|completed_order_frozen/i.test(m)) return e;
  const hit = CONSTRAINTS.find(([r]) => r.test(m));
  return hit ? new ApiError(hit[1], hit[2]) : e;
}
type Stmts = (D1PreparedStatement | null | undefined | false)[];
export async function batch(env: Env, stmts: Stmts) {
  try { return await env.DB.batch(stmts.filter((s): s is D1PreparedStatement => !!s)); } catch (e) { throw dbError(e); }
}
/** Runs a batch only if every condition still holds; otherwise nothing is written and the caller gets 409 stale_record. */
export const guard = (env: Env, cond: string, ...p: Param[]) => bind(env, `INSERT INTO batch_guards (ok) SELECT CASE WHEN EXISTS (${cond}) THEN 1 ELSE 0 END`, p);
export const guarded = (env: Env, g: D1PreparedStatement[], stmts: Stmts) => batch(env, [...g, ...stmts, env.DB.prepare("DELETE FROM batch_guards")]);

const SENSITIVE = /phone|email|address|^lat$|^lng$|password|token|secret|^name$|plate|notes|body|location/i;
/** Audit entries record which personal fields changed, never their contents. */
export const redact = (o: unknown): unknown => (o && typeof o === "object" && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, SENSITIVE.test(k) && v != null && v !== "" ? "[redacted]" : redact(v)])) : o);
export const audit = (c: Ctx, action: string, entity: string, entity_id: string | null, detail?: unknown) =>
  insert(c.env, "audit_logs", { id: uid("aud"), at: c.now, actor_id: c.actor.id, action, entity, entity_id, detail: detail === undefined ? null : JSON.stringify(redact(detail)).slice(0, 4000), correlation_id: c.cid });

export const log = (level: "info" | "warn" | "error", event: string, f: Record<string, unknown> = {}) => console[level === "info" ? "log" : level](JSON.stringify({ level, event, ...f }));
export async function nextNumber(env: Env, key: string): Promise<number> {
  const r = await one<{ value: number }>(env, "INSERT INTO counters (key,value) VALUES (?,1) ON CONFLICT(key) DO UPDATE SET value=value+1 RETURNING value", key);
  return r!.value;
}
export const sha256 = async (s: string | ArrayBuffer | Uint8Array) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", typeof s === "string" ? new TextEncoder().encode(s) : (s as BufferSource)))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const timingSafeEqual = (a: string, b: string) => { const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b); let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0); return d === 0; };
export const like = (q: string) => `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;

/** Fixed-window limiter in D1: exact enough for sign-in and public forms, and shared by every isolate. */
export async function rateLimit(env: Env, key: string, limit: number, windowMs: number, now = Date.now()) {
  const r = await one<{ count: number; reset_at: number }>(env, "INSERT INTO rate_limits (key,count,reset_at) VALUES (?1,1,?2) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset_at<=?3 THEN 1 ELSE count+1 END, reset_at=CASE WHEN reset_at<=?3 THEN ?2 ELSE reset_at END RETURNING count,reset_at", key, now + windowMs, now);
  if (r!.count > limit) throw new ApiError(429, "too_many_requests", { retry_after: Math.max(1, Math.ceil((r!.reset_at - now) / 1000)) });
}
/** Reads a request or reply body and stops at the limit, whatever length its sender declared. */
export async function readLimited(m: { body: ReadableStream | null; headers: Headers }, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const big = () => new ApiError(413, "file_too_large"); if (Number(m.headers.get("content-length") ?? 0) > max) throw big(); if (!m.body) return new Uint8Array(0);
  const r = m.body.getReader() as ReadableStreamDefaultReader<Uint8Array>, parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { value, done } = await r.read(); if (done) break; n += value.byteLength; if (n > max) { await r.cancel(); throw big(); } parts.push(value); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.byteLength; } return out;
}
