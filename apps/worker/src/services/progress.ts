import { stageOf } from "@easyswift/shared/stages";
import { ApiError, audit, bad, conflict, guard, guarded, insert, one, all, st, uid, update, type Ctx, type Row } from "../lib";
import { settleExceptions } from "./evidence";
import { recordPayment } from "./finance";
import { enqueue } from "./jobs";
import { assign, getOrder, schedule, transition } from "./orders";
import { getSettings } from "./settings";
import { visitTime, activeCars, carsOf } from "./visits";

/* One-tap steps. They pass through the same rules as the detailed screens: nothing here can skip the area rule, a price or a payment. */
const OPEN = ["draft", "pending_confirmation", "confirmed", "scheduled", "assigned", "on_the_way", "arrived"];

/** With one working team there is nothing to choose. With more, a person chooses. */
export async function onlyTeam(c: Ctx): Promise<string | null> {
  const t = await all<{ id: string }>(c.env, "SELECT id FROM teams WHERE active=1 AND available=1 LIMIT 2"); return t.length === 1 ? t[0]!.id : null;
}
/** Agrees the appointment and gives the job to the only team. Returns what still stands in the way instead of failing. */
export async function confirmBooking(c: Ctx, id: string, start: number | null): Promise<{ status: string; blocked?: string; detail?: unknown }> {
  const step = async (f: () => Promise<unknown>) => { try { await f(); return null; } catch (e) { if (e instanceof ApiError && e.status < 500) return e; throw e; } };
  let o = await getOrder(c, id);
  if (["draft", "pending_confirmation"].includes(o.status)) { const e = await step(() => transition(c, id, "confirmed")); if (e) return { status: o.status, blocked: e.code, detail: e.detail }; o = await getOrder(c, id); }
  if (start && ["confirmed", "scheduled", "assigned"].includes(o.status) && (o.status === "confirmed" || o.scheduled_start !== start)) { const e = await step(() => schedule(c, id, start, { force: true })); if (e) return { status: o.status, blocked: e.code, detail: e.detail }; o = await getOrder(c, id); }
  if (o.status === "scheduled" && !o.employee_id && !o.team_id) { const team = await onlyTeam(c); if (team) { const e = await step(() => assign(c, id, { team_id: team })); if (e) return { status: o.status, blocked: e.code, detail: e.detail }; o = await getOrder(c, id); } }
  return { status: o.status };
}

export async function startWash(c: Ctx, id: string): Promise<Row> {
  let o = await getOrder(c, id); if (!OPEN.includes(o.status)) { if (o.status === "cancelled") throw conflict("order_locked"); return o; } // a repeated tap
  if (["draft", "pending_confirmation"].includes(o.status)) o = await transition(c, id, "confirmed");
  const mine = c.actor.employee_id, team = o.team_id ?? (o.employee_id ? null : await onlyTeam(c)), employee = o.employee_id ?? (team ? null : mine);
  if (!team && !employee) throw bad("assignee_required");
  const s = await getSettings(c.env), start = o.scheduled_start ?? c.now, end = o.scheduled_end ?? start + visitTime(activeCars(await carsOf(c, id)) as { duration_min: number }[], s) * 60_000;
  const van = team ? (await one(c.env, "SELECT fleet_vehicle_id v FROM teams WHERE id=?", team))?.v : null, given = !o.employee_id && !o.team_id;
  // One row in the history: the steps in between were not observed, so no time is written for them.
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND status=? AND version=?", id, o.status, o.version)], [
    update(c.env, "orders", id, { status: "washing", started_at: c.now, scheduled_start: start, scheduled_end: end, employee_id: employee, team_id: team, fleet_vehicle_id: o.fleet_vehicle_id ?? van, version: o.version + 1, updated_at: c.now }),
    st(c.env, "UPDATE order_vehicles SET status='washing',started_at=?1 WHERE id=(SELECT id FROM order_vehicles WHERE order_id=?2 AND status='pending' ORDER BY position LIMIT 1)", c.now, id),
    given && insert(c.env, "order_assignments", { id: uid("asg"), order_id: id, at: c.now, employee_id: employee, team_id: team, actor_id: c.actor.id, source: "start" }),
    insert(c.env, "order_status_history", { id: uid("osh"), order_id: id, at: c.now, from_status: o.status, to_status: "washing", actor_id: c.actor.id, reason: "one_tap" }),
    audit(c, "order.start", "order", id, { ref: o.ref, from: o.status }),
  ]);
  return getOrder(c, id);
}
/** Every car is washed. The booking closes only when the money is settled too. */
export async function finishWash(c: Ctx, id: string): Promise<Row> {
  let o = await getOrder(c, id); if (o.status === "cancelled") throw conflict("order_locked"); if (["quality_check", "completed"].includes(o.status)) return settle(c, id);
  if (OPEN.includes(o.status)) o = await startWash(c, id);
  await transition(c, id, "quality_check", { all: true });
  return settle(c, id);
}
/** A subscription this visit uses that has not been paid for yet. */
const planDue = (c: Ctx, id: string) => one<{ id: string; due: number }>(c.env, "SELECT s.id,s.price_minor-s.paid_minor due FROM order_vehicles v JOIN subscriptions s ON s.id=v.subscription_id WHERE v.order_id=? AND s.status<>'cancelled' AND s.price_minor>s.paid_minor LIMIT 1", id);
/** Closes a washed booking that owes nothing and issues its documents. Safe to call after every change. */
export async function settle(c: Ctx, id: string, payment?: string): Promise<Row> {
  let o = await getOrder(c, id);
  if (o.status === "quality_check" && o.paid_minor - o.refunded_minor >= o.total_minor && !(await planDue(c, id))) { await transition(c, id, "completed"); o = await getOrder(c, id); }
  if (payment) await enqueue(c, "documents", { order_id: id, payment_id: payment }, `docs:${payment}`);
  if (stageOf(o as never) === "completed" && o.total_minor > 0) await enqueue(c, "documents", { order_id: id }, `docs:${id}`);
  return o;
}
export interface PayInput { amount_minor?: number; method?: string }
/** Records money a person confirmed they received. The amount is checked against what is still due, never taken from a customer's word. */
export async function confirmPayment(c: Ctx, id: string, i: PayInput, key: string): Promise<{ id: string; status: string; payment_status: string; due_minor: number; duplicate?: boolean }> {
  const o = await getOrder(c, id), prior = await one(c.env, "SELECT id FROM payments WHERE idempotency_key=?", key), due = o.total_minor - o.paid_minor + o.refunded_minor;
  const plan = !prior && due <= 0 ? await planDue(c, id) : null, open = plan ? plan.due : due;
  if (!prior && open <= 0) throw conflict("already_paid");
  const amount = i.amount_minor ?? open, method = i.method ?? o.payment_method; if (!prior && !method) throw bad("payment_method_required");
  if (!prior && amount > open) throw bad("overpayment", { due_minor: open });
  const p = prior ? { id: prior.id as string, duplicate: true } : await recordPayment(c, plan ? { subscription_id: plan.id, amount_minor: amount, method } : { order_id: id, amount_minor: amount, method }, key);
  const n = await settle(c, id, plan ? undefined : p.id), left = n.total_minor - n.paid_minor + n.refunded_minor;
  if (left <= 0) await settleExceptions(c, id, ["payment_claim", "payment_unclear", "amount_mismatch"]).run();
  return { ...p, status: n.status, payment_status: n.payment_status, due_minor: Math.max(0, left) };
}
