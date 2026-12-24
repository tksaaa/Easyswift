import { dayOf } from "@easyswift/shared/time";
import type { BudgetScope } from "@easyswift/shared/ai";
import { all, ApiError, dbError, one, run, uid, type Ctx, type Param, type Row } from "../lib";
import { notify } from "../services/notify";
import { getSettings } from "../services/settings";
import { event, json } from "./core";

/* Amounts are whole micro-dollars. One dollar per million tokens is exactly one micro-dollar per token. */
export interface Price { in?: number; cached?: number; out?: number; image?: number | null; second?: number; over?: { tokens: number; in: number; cached: number; out: number }; next?: { from: string; in: number; cached?: number; out: number } }
export interface Tokens { input: number; cached: number; output: number }
export function priceOf(raw: string | null, now: number): Price | null { const p = json<Price | null>(raw, null); return p?.next && dayOf(now) >= p.next.from ? { ...p, ...p.next, next: undefined } : p; }
export function tokenCost(p: Price | null, u: Tokens): number | null {
  if (!p || p.in == null || p.out == null) return null; const r = p.over && u.input > p.over.tokens ? p.over : p, cached = Math.min(u.cached, u.input);
  return Math.ceil((u.input - cached) * r.in! + cached * (r.cached ?? r.in!) + u.output * r.out!);
}
/** Close enough to plan with: Arabic runs near two letters a token, Latin near four. Always labelled an estimate. */
export const guessTokens = (s: string) => { const ar = (s.match(/[\u0600-\u06ff]/g) ?? []).length; return Math.ceil(ar / 2 + (s.length - ar) / 3.5); };
export const toFils = (micros: number, rateE4: number) => (micros * rateE4) / 1e8; // µ$ → $ → AED → fils
export const toMicros = (fils: number, rateE4: number) => Math.floor((fils * 1e8) / rateE4);

export interface Charge { key: string; provider: string; model: string; feature: "chat" | "image" | "video" | "voice" | "research" | "whatsapp"; est_micros: number | null; task_id?: string | null; conversation_id?: string | null; approval_id?: string | null; /** micro-dollars a person has approved for this task */ cap?: number | null }
export class NeedsApproval extends Error { constructor(public why: "budget_not_set" | "price_unknown" | "task_limit" | "costly_media", public est: number | null) { super(why); } }

const month = (d: string) => d.slice(0, 7);
const COUNT = "status IN ('reserved','settled','failed')", COST = "COALESCE(cost_micros,est_micros,0)";
function matches(scope: string, id: string, x: Charge, user: string) {
  return scope === "monthly" || scope === "daily" || (scope === "provider" && id === x.provider) || (scope === "model" && id === `${x.provider}:${x.model}`) || (scope === "user" && id === user) || (scope === "task" && !!x.task_id) || scope === x.feature;
}
function window(scope: BudgetScope, id: string, x: { task_id?: string | null }, day: string): [string, Param[]] {
  if (scope === "task") return ["task_id=?", [x.task_id ?? "-"]];
  const time: [string, Param[]] = scope === "daily" ? ["day=?", [day]] : ["day>=? AND day<=?", [`${month(day)}-01`, `${month(day)}-31`]], more: Partial<Record<BudgetScope, string>> = { provider: " AND provider=?", model: " AND provider||':'||model=?", user: " AND user_id=?" };
  if (more[scope]) return [time[0] + more[scope], [...time[1], id]];
  return ["image", "video", "voice", "whatsapp", "research"].includes(scope) ? [time[0] + " AND feature=?", [...time[1], scope]] : time;
}
/**
 * Holds money before anything chargeable is called. The check and the write are one statement, so two tasks cannot both take the last dirham.
 * Without a monthly budget, or with an unknown price, a person has to approve an amount for the task first.
 */
export async function reserve(c: Ctx, x: Charge): Promise<string> {
  const user = c.actor.id!, day = dayOf(c.now), rate = (await getSettings(c.env)).ai_usd_aed_rate_e4 as number, prior = await one(c.env, "SELECT id,status FROM ai_usage WHERE key=?", x.key);
  if (prior) throw new ApiError(409, "duplicate_request");
  const list = (await all(c.env, "SELECT * FROM ai_budgets WHERE active=1")).filter((b) => matches(b.scope, b.scope_id, x, user)), est = x.est_micros ?? 0;
  const spent = x.task_id ? ((await one(c.env, `SELECT COALESCE(SUM(${COST}),0) n FROM ai_usage WHERE task_id=? AND ${COUNT}`, x.task_id))!.n as number) : 0, covered = x.approval_id != null || (x.cap != null && spent + est <= x.cap);
  if (est > 0 || x.est_micros == null) {
    if (x.est_micros == null && !x.approval_id && x.cap == null) throw new NeedsApproval("price_unknown", null);
    if (!list.some((b) => b.scope === "monthly") && !covered) throw new NeedsApproval(x.cap == null ? "budget_not_set" : "task_limit", est);
    if (x.cap != null && spent + est > x.cap && !x.approval_id) throw new NeedsApproval("task_limit", est);
  }
  const id = uid("use"), conds: string[] = [], args: Param[] = [];
  // Recheck the task-specific authorization in the write as well. Two calls
  // can read the same balance before either inserts its reservation.
  if (x.task_id && x.cap != null && !x.approval_id) {
    conds.push(`(SELECT COALESCE(SUM(${COST}),0) FROM ai_usage WHERE ${COUNT} AND task_id=?)+?<=?`);
    args.push(x.task_id, est, x.cap);
  }
  for (const b of list) if (b.hard) { const [w, p] = window(b.scope, b.scope_id, x, day); conds.push(`(SELECT COALESCE(SUM(${COST}),0) FROM ai_usage WHERE ${COUNT} AND ${w})+?<=?`); args.push(...p, est, toMicros(b.limit_minor, rate)); }
  let n = 0;
  try { n = await run(c.env, `INSERT INTO ai_usage (id,at,day,key,user_id,task_id,conversation_id,provider,model,feature,status,est_micros,aed_rate_e4,approval_id) SELECT ?,?,?,?,?,?,?,?,?,?,'reserved',?,?,?${conds.length ? ` WHERE ${conds.join(" AND ")}` : ""}`, id, c.now, day, x.key, user, x.task_id, x.conversation_id, x.provider, x.model, x.feature, x.est_micros, rate, x.approval_id, ...args); } catch (e) { throw dbError(e); }
  if (!n) { await event(c, "budget", "budget_exceeded", { provider: x.provider, feature: x.feature, est_micros: est }, "warning", x.task_id ?? null).run(); throw new ApiError(402, "budget_exceeded", { scopes: await over(c, list, x, day, est, rate) }); }
  await warn(c, list, x, day, rate);
  return id;
}
async function used(c: Ctx, b: Row, x: { task_id?: string | null }, day: string) { const [w, p] = window(b.scope, b.scope_id, x, day); return (await one(c.env, `SELECT COALESCE(SUM(${COST}),0) n FROM ai_usage WHERE ${COUNT} AND ${w}`, ...p))!.n as number; }
async function over(c: Ctx, list: Row[], x: Charge, day: string, est: number, rate: number) { const out: string[] = []; for (const b of list) if (b.hard && (await used(c, b, x, day)) + est > toMicros(b.limit_minor, rate)) out.push(b.scope); return out; }
async function warn(c: Ctx, list: Row[], x: Charge, day: string, rate: number) {
  for (const b of list) if (b.scope !== "task") { const lim = toMicros(b.limit_minor, rate), u = await used(c, b, x, day); if (lim && u * 10_000 >= lim * b.warn_bp) await notify(c, { category: "integration", severity: "warning", permission: "ai.manage", params: { kind: "ai_budget" }, link: "/ai/usage", dedupe: `aibudget:${b.id}:${b.scope === "daily" ? day : month(day)}` }); }
}
/** Replaces the hold with what the provider reported. A record is settled once; a second report changes nothing. */
export const settle = (c: Ctx, id: string, r: { cost_micros: number | null; estimated?: boolean; tokens?: Tokens; units?: number }) =>
  run(c.env, "UPDATE ai_usage SET status='settled',cost_micros=COALESCE(?,est_micros),estimated=?,input_tokens=?,cached_tokens=?,output_tokens=?,units=?,settled_at=? WHERE id=? AND status='reserved'", r.cost_micros, r.estimated || r.cost_micros == null ? 1 : 0, r.tokens?.input ?? 0, r.tokens?.cached ?? 0, r.tokens?.output ?? 0, r.units, Date.now(), id);
export const release = (c: Ctx, id: string) => run(c.env, "UPDATE ai_usage SET status='released',cost_micros=0,settled_at=? WHERE id=? AND status='reserved'", Date.now(), id);
/** The provider may have charged for a call we lost sight of, so the hold stays counted. */
export const lost = (c: Ctx, id: string) => run(c.env, "UPDATE ai_usage SET status='failed',cost_micros=est_micros,estimated=1,settled_at=? WHERE id=? AND status='reserved'", Date.now(), id);

export async function budgets(c: Ctx) {
  const day = dayOf(c.now), rate = (await getSettings(c.env)).ai_usd_aed_rate_e4 as number, rows = await all(c.env, "SELECT * FROM ai_budgets ORDER BY scope,scope_id");
  return Promise.all(rows.map(async (b) => ({ ...b, used_minor: b.scope === "task" ? null : Math.ceil(toFils(await used(c, b, {}, day), rate)) })));
}
export async function usageReport(c: Ctx, days: number) {
  const day = dayOf(c.now), rate = (await getSettings(c.env)).ai_usd_aed_rate_e4 as number, from = dayOf(c.now - (days - 1) * 86400_000), prev = dayOf(new Date(`${month(day)}-01T00:00:00Z`).getTime() - 86400_000), F = `COALESCE(SUM(CASE WHEN status='settled' AND estimated=0 THEN cost_micros END),0) actual_micros,COALESCE(SUM(CASE WHEN status='settled' AND estimated=1 OR status='failed' THEN ${COST} END),0) estimated_micros,COALESCE(SUM(CASE WHEN status='reserved' THEN ${COST} END),0) pending_micros`;
  const sum = (w: string, ...p: Param[]) => one(c.env, `SELECT ${F},COUNT(*) calls,COALESCE(SUM(status='failed'),0) failed FROM ai_usage WHERE ${w}`, ...p), by = (k: string, name = k) => all(c.env, `SELECT ${k} id,${name} name,${F},COUNT(*) calls,SUM(input_tokens) input_tokens,SUM(output_tokens) output_tokens FROM ai_usage u WHERE day>=? AND status<>'released' GROUP BY 1 ORDER BY 3 DESC LIMIT 50`, from);
  const [today, this_month, last_month, days_, provider, model, user, task, feature, limits] = await Promise.all([sum("day=?", day), sum("day LIKE ?", month(day) + "%"), sum("day LIKE ?", month(prev) + "%"), all(c.env, `SELECT day,${F} FROM ai_usage WHERE day>=? GROUP BY day ORDER BY day`, from), by("provider"), by("provider||':'||model"), by("user_id", "(SELECT name FROM users WHERE id=u.user_id)"), by("task_id", "(SELECT substr(goal,1,80) FROM ai_tasks WHERE id=u.task_id)"), by("feature"), budgets(c)]);
  return { rate_e4: rate, from, today, this_month, last_month, days: days_, provider, model, user, task, feature, budgets: limits, has_monthly: limits.some((b) => (b as Row).scope === "monthly" && (b as Row).active) };
}
