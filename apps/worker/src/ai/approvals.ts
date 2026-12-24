import type { Permission } from "@easyswift/shared/access";
import { all, ApiError, audit, batch, can, conflict, insert, notFound, one, run, sha256, st, uid, update, type Ctx, type Row } from "../lib";
import { loadActor } from "../auth";
import type { Env } from "../env";
import { notify } from "../services/notify";
import { getSettings } from "../services/settings";
import { canonical, code, event, json } from "./core";

export interface Check { code: string; ok: boolean; detail?: string | number | null }
export interface Preview { title_en: string; title_ar: string; /** exact text, picture and account a person is asked to agree to */ content?: { label: string; text: string }[]; media_id?: string | null; mime?: string | null; account?: string | null; recipients?: { name: string; id: string; language?: string }[]; recipient_count?: number; excluded?: Row; cost_micros?: number | null; cost_note?: string; affects?: { type: string; id: string; label: string }[]; checks: Check[]; impact_en: string; impact_ar: string }
export interface Prepared { /** everything that matters, spelled out: the approval is bound to its hash */ payload: Row; preview: Preview }
/**
 * An action the agent may only propose. `prepare` turns a request into the exact payload and is run again right before execution:
 * if recipients, text, media, account or the record itself changed in between, the hash differs and the approval is void.
 */
export interface Action { needs: Permission[]; editable: string[]; prepare(c: Ctx, input: Row): Promise<Prepared>; execute(c: Ctx, payload: Row, approval: Row): Promise<Row> }
export const ACTIONS: Record<string, Action> = {};
export const register = (id: string, a: Action) => { ACTIONS[id] = a; };

const APPROVER: Permission = "ai.approve";
export const hashOf = (action: string, payload: Row) => sha256(`${action}\n${canonical(payload)}`);
const trail = (c: Ctx, id: string, kind: string, hash: string, note?: string | null) => insert(c.env, "ai_approval_events", { id: uid("ape"), at: Date.now(), approval_id: id, kind, actor_id: c.actor.id, payload_hash: hash, note });

export async function propose(c: Ctx, action: string, input: Row, o: { reason?: string; task_id?: string | null; conversation_id?: string | null; supersedes?: string } = {}): Promise<{ id: string; preview: Preview }> {
  const a = ACTIONS[action]; if (!a) throw new ApiError(422, "action_unknown");
  const lack = a.needs.filter((p) => !can(c, p)); if (lack.length || !can(c, "ai.use")) throw new ApiError(403, "forbidden", { permission: lack[0] ?? "ai.use" });
  const p = await a.prepare(c, input), hash = await hashOf(action, p.payload), id = uid("app"), hours = (await getSettings(c.env)).ai_approval_hours as number, now = Date.now();
  // the same request in the same conversation is one card, not two
  const twin = await one(c.env, "SELECT id,preview FROM ai_approvals WHERE status='pending' AND action=? AND payload_hash=? AND requested_by=? AND expires_at>?", action, hash, c.actor.id, now); if (twin && twin.id !== o.supersedes) return { id: twin.id, preview: json(twin.preview, p.preview) };
  await batch(c.env, [insert(c.env, "ai_approvals", { id, created_at: now, updated_at: now, action, task_id: o.task_id, conversation_id: o.conversation_id, requested_by: c.actor.id, reason: o.reason?.slice(0, 500), payload: JSON.stringify({ input, payload: p.payload }), payload_hash: hash, preview: JSON.stringify(p.preview), expires_at: now + hours * 3600_000, supersedes_id: o.supersedes }), trail(c, id, "requested", hash, o.supersedes ? `replaces ${o.supersedes}` : null),
    o.supersedes ? st(c.env, "UPDATE ai_approvals SET status='superseded',updated_at=? WHERE id=? AND status IN ('pending','approved')", now, o.supersedes) : null, audit(c, "ai.approval.request", "ai_approval", id, { action })]);
  await notify(c, { category: "integration", permission: APPROVER, params: { kind: "ai_approval" }, link: `/ai/approvals?id=${id}`, dedupe: `aiapp:${id}` });
  return { id, preview: p.preview };
}
export const getApproval = async (c: Ctx, id: string) => { const a = await one(c.env, "SELECT a.*,u.name requester,d.name decider FROM ai_approvals a JOIN users u ON u.id=a.requested_by LEFT JOIN users d ON d.id=a.decided_by WHERE a.id=?", id); if (!a || (a.requested_by !== c.actor.id && !can(c, APPROVER))) throw notFound(); return a; };
export function shape(a: Row): Row { const p = json<{ input: Row; payload: Row }>(a.payload, { input: {}, payload: {} }), late = a.status === "pending" && a.expires_at <= Date.now(); return { ...a, status: late ? "expired" : a.status, payload: undefined, input: p.input, preview: json(a.preview, {}), result: json(a.result, null), editable: ACTIONS[a.action]?.editable ?? [] }; }
export async function listApprovals(c: Ctx, q: { status?: string; limit: number; offset: number }) {
  const mine = can(c, APPROVER) ? null : c.actor.id, open = q.status === "open" ? 1 : 0, past = q.status === "done" ? 1 : 0;
  const rows = await all(c.env, "SELECT a.*,u.name requester,d.name decider FROM ai_approvals a JOIN users u ON u.id=a.requested_by LEFT JOIN users d ON d.id=a.decided_by WHERE (?1 IS NULL OR a.requested_by=?1) AND (?2=0 OR a.status IN ('pending','approved','executing')) AND (?3=0 OR a.status NOT IN ('pending','approved','executing')) ORDER BY a.created_at DESC LIMIT ?4 OFFSET ?5", mine, open, past, q.limit, q.offset);
  return rows.map(shape);
}
/** One person, one decision, one time. Approving queues the action; it does not claim that it happened. */
export async function decide(c: Ctx, id: string, d: { decision: "approve" | "reject"; hash: string; note?: string }) {
  const a = await one(c.env, "SELECT * FROM ai_approvals WHERE id=?", id); if (!a) throw notFound();
  if (!can(c, APPROVER)) { await event(c, "security", "approval_without_permission", { approval: id, action: a.action }, "warning", a.task_id).run(); throw new ApiError(403, "forbidden", { permission: APPROVER }); }
  if (a.payload_hash !== d.hash) throw conflict("approval_changed"); // the card on screen is not the one stored
  const lack = (ACTIONS[a.action]?.needs ?? []).filter((p) => !can(c, p)); if (lack.length) throw new ApiError(403, "forbidden", { permission: lack[0] });
  if (d.decision === "approve" && json<Preview>(a.preview, { checks: [] } as unknown as Preview).checks.some((x) => !x.ok)) throw conflict("checks_failed");
  const now = Date.now(), n = await run(c.env, "UPDATE ai_approvals SET status=?,approved_hash=?,decided_by=?,decided_at=?,note=?,updated_at=? WHERE id=? AND status='pending' AND expires_at>? AND payload_hash=?", d.decision === "approve" ? "approved" : "rejected", d.decision === "approve" ? d.hash : null, c.actor.id, now, d.note?.slice(0, 500), now, id, now, d.hash);
  if (!n) { if (a.status === "pending") { await run(c.env, "UPDATE ai_approvals SET status='expired',updated_at=? WHERE id=? AND status='pending'", now, id); throw conflict("approval_expired"); } throw conflict("approval_already_decided"); }
  await batch(c.env, [trail(c, id, d.decision === "approve" ? "approved" : "rejected", d.hash, d.note), event(c, "approval", d.decision === "approve" ? "approved" : "rejected", { approval: id, action: a.action }, "info", a.task_id), audit(c, `ai.approval.${d.decision}`, "ai_approval", id, { action: a.action })]);
  if (d.decision === "approve") await c.env.AI_JOBS.send({ kind: "ai_approval", id }); else await settleTask(c, a, "rejected");
}
export async function cancelApproval(c: Ctx, id: string) {
  const a = await getApproval(c, id); if (!(await run(c.env, "UPDATE ai_approvals SET status='cancelled',decided_by=?,decided_at=?,updated_at=? WHERE id=? AND status IN ('pending','approved')", c.actor.id, Date.now(), Date.now(), id))) throw conflict("approval_already_decided");
  await batch(c.env, [trail(c, id, "cancelled", a.payload_hash), audit(c, "ai.approval.cancel", "ai_approval", id)]); await settleTask(c, a, "cancelled");
}
/** Changing anything makes a new request; the old approval can never be used for the new content. */
export async function revise(c: Ctx, id: string, patch: Row) {
  const a = await getApproval(c, id), def = ACTIONS[a.action]!; if (!["pending", "approved"].includes(a.status)) throw conflict("approval_already_decided");
  const bad = Object.keys(patch).filter((k) => !def.editable.includes(k)); if (bad.length) throw new ApiError(422, "field_not_editable", { fields: bad });
  return propose(c, a.action, { ...json<{ input: Row }>(a.payload, { input: {} }).input, ...patch }, { reason: a.reason, task_id: a.task_id, conversation_id: a.conversation_id, supersedes: id });
}
/** Runs in the queue. Checks again, in this order: claim once, not expired, same people still allowed, exact payload unchanged, checks still pass. */
export async function executeApproval(env: Env, id: string): Promise<string> {
  const now = Date.now(), a = await one(env, "SELECT * FROM ai_approvals WHERE id=?", id); if (!a) return "missing";
  const sys: Ctx = { env, actor: { id: a.decided_by, name: "", permissions: new Set(), employee_id: null, roles: [] }, cid: id, now };
  if (a.status !== "approved") { await event(sys, "security", "approval_replay_blocked", { approval: id, status: a.status }, "warning", a.task_id).run(); return a.status; }
  if (!(await run(env, "UPDATE ai_approvals SET status='executing',updated_at=? WHERE id=? AND status='approved'", now, id))) return "taken";
  const stop = async (status: "invalidated" | "expired" | "failed", why: string, detail?: unknown) => { await batch(env, [update(env, "ai_approvals", id, { status, result: JSON.stringify({ ok: false, code: why, detail }), executed_at: Date.now(), updated_at: Date.now() }), trail(sys, id, status, a.payload_hash, why), event(sys, status === "failed" ? "approval" : "security", why, { approval: id, action: a.action }, "warning", a.task_id)]); await settleTask(sys, a, status, why); return status; };
  if (a.expires_at <= now) return stop("expired", "approval_expired");
  const def = ACTIONS[a.action], [approver, requester] = await Promise.all([loadActor(env, a.decided_by), loadActor(env, a.requested_by)]);
  if (!def) return stop("failed", "action_unknown");
  if (!approver || !requester || !approver.permissions.has(APPROVER) || !requester.permissions.has("ai.use") || def.needs.some((p) => !approver.permissions.has(p) || !requester.permissions.has(p))) return stop("invalidated", "permission_changed");
  const c: Ctx = { env, actor: approver, cid: id, now }, saved = json<{ input: Row; payload: Row }>(a.payload, { input: {}, payload: {} });
  let again: Prepared; try { again = await def.prepare({ ...c, actor: requester }, saved.input); } catch (e) { return stop("invalidated", code(e)); }
  const hash = await hashOf(a.action, again.payload);
  if (hash !== a.approved_hash || hash !== a.payload_hash || (await hashOf(a.action, saved.payload)) !== a.approved_hash) return stop("invalidated", "content_changed");
  if (again.preview.checks.some((x) => !x.ok)) return stop("invalidated", "checks_failed", again.preview.checks.filter((x) => !x.ok).map((x) => x.code));
  let out: Row;
  try { out = await def.execute(c, saved.payload, a); }
  catch (e) { return stop("failed", code(e), e instanceof ApiError ? e.detail : undefined); }

  // The action has already happened. A persistence or follow-up error must
  // never recast it as an execution failure or permit another attempt.
  const result = JSON.stringify({ ...out, ok: true });
  await batch(env, [
    update(env, "ai_approvals", id, { status: "executed", result, executed_at: Date.now(), updated_at: Date.now() }),
    trail(c, id, "executed", hash), event(c, "approval", "executed", { approval: id, action: a.action }, "info", a.task_id),
    audit(c, "ai.approval.execute", "ai_approval", id, { action: a.action }),
  ]);
  await settleTask(c, a, "executed", undefined, out);
  return "executed";
}
let onSettled: ((c: Ctx, approval: Row, status: string, why?: string, out?: Row) => Promise<void>) | null = null;
/** The engine listens here so that a waiting task can finish or continue. */
export const whenSettled = (f: typeof onSettled) => { onSettled = f; };
const settleTask = async (c: Ctx, a: Row, status: string, why?: string, out?: Row) => { if (onSettled) await onSettled(c, a, status, why, out); };
/** Maintenance only: closes requests nobody answered and marks a crashed execution as unknown instead of repeating it. */
export async function expireApprovals(c: Ctx) {
  for (const a of await all(c.env, "SELECT * FROM ai_approvals WHERE (status='pending' AND expires_at<=?1) OR (status='executing' AND updated_at<?2) LIMIT 50", c.now, c.now - 20 * 60_000)) {
    const status = a.status === "pending" ? "expired" : "failed", why = a.status === "pending" ? "approval_expired" : "outcome_unknown";
    if (await run(c.env, "UPDATE ai_approvals SET status=?,result=?,updated_at=? WHERE id=? AND status=?", status, JSON.stringify({ ok: false, code: why }), c.now, a.id, a.status)) { await trail(c, a.id, status, a.payload_hash, why).run(); await settleTask(c, a, status, why); }
  }
  for (const a of await all(c.env, "SELECT id FROM ai_approvals WHERE status='approved' AND updated_at<? LIMIT 20", c.now - 120_000)) await c.env.AI_JOBS.send({ kind: "ai_approval", id: a.id });
}
