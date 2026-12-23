import { addDays, dayOf } from "@easyswift/shared/time";
import { all, audit, bad, batch, conflict, guard, guarded, insert, notFound, one, st, uid, update, type Ctx, type Row } from "../lib";
import { flagOn, getSettings } from "./settings";

/* ── Subscriptions: credits change only together with a usage row, and the check constraint refuses to go below zero ── */
export async function createSubscription(c: Ctx, i: { customer_id: string; plan_id: string; vehicle_ids: string[]; starts_on: string }, renewed_from_id: string | null = null) {
  const p = await one(c.env, "SELECT * FROM subscription_plans WHERE id=? AND active=1", i.plan_id); if (!p) throw bad("plan_not_found");
  const ids = [...new Set(i.vehicle_ids)];
  if (!ids.length || ids.length > p.max_vehicles) throw bad("plan_vehicle_limit", { max: p.max_vehicles });
  const vs = await all(c.env, "SELECT id,category_id FROM vehicles WHERE customer_id=? AND active=1 AND id IN (SELECT value FROM json_each(?))", i.customer_id, JSON.stringify(ids));
  if (vs.length !== ids.length) throw bad("vehicle_not_owned");
  if (p.vehicle_category_id && vs.some((v) => v.category_id !== p.vehicle_category_id)) throw bad("plan_vehicle_category");
  const id = uid("sub");
  await batch(c.env, [insert(c.env, "subscriptions", { id, customer_id: i.customer_id, plan_id: p.id, starts_on: i.starts_on, expires_on: addDays(i.starts_on, p.valid_days - 1), credits_total: p.credits, price_minor: p.price_minor, renewed_from_id }),
    ...ids.map((v) => insert(c.env, "subscription_vehicles", { subscription_id: id, vehicle_id: v })), audit(c, renewed_from_id ? "subscription.renew" : "subscription.create", "subscription", id, { plan: p.id })]);
  return id;
}
export async function renewSubscription(c: Ctx, id: string) {
  const s = await one(c.env, "SELECT * FROM subscriptions WHERE id=?", id); if (!s) throw notFound();
  if (s.status === "cancelled") throw conflict("subscription_cancelled");
  const vs = await all<{ vehicle_id: string }>(c.env, "SELECT vehicle_id FROM subscription_vehicles WHERE subscription_id=?", id), today = dayOf(c.now);
  return createSubscription(c, { customer_id: s.customer_id, plan_id: s.plan_id, vehicle_ids: vs.map((v) => v.vehicle_id), starts_on: s.expires_on >= today ? addDays(s.expires_on, 1) : today }, id);
}
export async function cancelSubscription(c: Ctx, id: string, reason: string) {
  const s = await one(c.env, "SELECT status FROM subscriptions WHERE id=?", id); if (!s) throw notFound(); if (s.status !== "active") throw conflict("subscription_not_active");
  await batch(c.env, [update(c.env, "subscriptions", id, { status: "cancelled", cancel_reason: reason, updated_at: c.now }), audit(c, "subscription.cancel", "subscription", id)]);
}
/** One credit covers the main service of one order. Travel and extras stay payable. */
export async function redeemCredit(c: Ctx, orderId: string, subId: string) {
  const o = await one(c.env, "SELECT * FROM orders WHERE id=?", orderId), s = await one(c.env, "SELECT s.*,p.service_id FROM subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.id=?", subId);
  if (!o || !s) throw notFound();
  if (o.subscription_id) throw conflict("credit_already_used");
  if (["completed", "cancelled"].includes(o.status)) throw conflict("order_locked");
  if (s.customer_id !== o.customer_id) throw bad("subscription_wrong_customer");
  const d = dayOf(o.scheduled_start ?? c.now);
  if (s.status !== "active" || d < s.starts_on || d > s.expires_on) throw conflict("subscription_not_active");
  if (s.credits_used >= s.credits_total) throw conflict("no_credits_left");
  if (!o.vehicle_id || !(await one(c.env, "SELECT 1 x FROM subscription_vehicles WHERE subscription_id=? AND vehicle_id=?", subId, o.vehicle_id))) throw bad("subscription_wrong_vehicle");
  const items = await all(c.env, "SELECT * FROM order_items WHERE order_id=?", orderId), main = items.find((x) => (s.service_id ? x.service_id === s.service_id : x.kind !== "addon"));
  if (!main) throw bad("subscription_wrong_service");
  const discount = Math.min(o.subtotal_minor, Math.max(main.unit_minor, o.discount_minor)), net = o.subtotal_minor - discount + o.travel_fee_minor;
  const inclusive = (await getSettings(c.env)).prices_include_vat, tax = o.vat_bp ? (inclusive ? Math.round((net * o.vat_bp) / (10000 + o.vat_bp)) : Math.round((net * o.vat_bp) / 10000)) : 0;
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=? AND subscription_id IS NULL", orderId, o.version), guard(c.env, "SELECT 1 FROM subscriptions WHERE id=? AND status='active'", subId)], [
    insert(c.env, "subscription_usage", { id: uid("use"), at: c.now, subscription_id: subId, order_id: orderId, delta: -1, actor_id: c.actor.id }), st(c.env, "UPDATE subscriptions SET credits_used=credits_used+1, updated_at=? WHERE id=?", c.now, subId),
    update(c.env, "orders", orderId, { subscription_id: subId, subscription_value_minor: Math.round(s.price_minor / s.credits_total), discount_minor: discount, tax_minor: tax, total_minor: inclusive ? net : net + tax, version: o.version + 1, updated_at: c.now }), audit(c, "subscription.redeem", "subscription", subId, { order: o.ref })]);
}
export async function releaseCredit(c: Ctx, o: Row) {
  if (!o.subscription_id) return [];
  return [insert(c.env, "subscription_usage", { id: uid("use"), at: c.now, subscription_id: o.subscription_id, order_id: o.id, delta: 1, actor_id: c.actor.id }), st(c.env, "UPDATE subscriptions SET credits_used=credits_used-1, updated_at=? WHERE id=?", c.now, o.subscription_id)];
}

/* ── Loyalty: source_key is unique, so the same event can never pay out twice ── */
const account = (c: Ctx, customer: string) => insert(c.env, "loyalty_accounts", { customer_id: customer, referral_code: crypto.randomUUID().slice(0, 8).toUpperCase() }, "ON CONFLICT(customer_id) DO NOTHING");
const points = (c: Ctx, customer: string, kind: string, n: number, key: string, x: Row = {}) => [account(c, customer), insert(c.env, "loyalty_transactions", { id: uid("loy"), at: c.now, customer_id: customer, kind, points: n, source_key: key, actor_id: c.actor.id, ...x }), st(c.env, "UPDATE loyalty_accounts SET balance=balance+? WHERE customer_id=?", n, customer)];
export const ensureAccount = async (c: Ctx, customer: string) => { await account(c, customer).run(); return one(c.env, "SELECT * FROM loyalty_accounts WHERE customer_id=?", customer); };
export async function completionRewards(c: Ctx, o: Row) {
  const s = await getSettings(c.env), out: D1PreparedStatement[] = [];
  if (await flagOn(c.env, "loyalty")) { const n = Math.floor((o.total_minor / 100) * s.loyalty_points_per_aed); if (n > 0) out.push(...points(c, o.customer_id, "earn", n, `earn:${o.id}`, { order_id: o.id })); }
  if (s.referral_points > 0 && (await flagOn(c.env, "referrals"))) {
    const r = await one(c.env, "SELECT * FROM referrals WHERE referred_id=? AND status='pending'", o.customer_id);
    if (r) out.push(...points(c, r.referrer_id, "referral", s.referral_points, `referral:${r.id}`, { order_id: o.id }), st(c.env, "UPDATE referrals SET status='rewarded', rewarded_at=? WHERE id=?", c.now, r.id));
  }
  return out;
}
export async function redeemReward(c: Ctx, customer: string, rewardId: string, key: string) {
  const r = await one(c.env, "SELECT * FROM rewards WHERE id=? AND active=1", rewardId); if (!r) throw notFound();
  await batch(c.env, [...points(c, customer, "redeem", -r.points, `redeem:${key}`, { reward_id: r.id }), audit(c, "loyalty.redeem", "customer", customer, { reward: r.id, points: r.points })]);
}
export async function adjustPoints(c: Ctx, customer: string, n: number, note: string, key: string) { await batch(c.env, [...points(c, customer, "adjust", n, `adjust:${key}`, { note }), audit(c, "loyalty.adjust", "customer", customer, { points: n })]); }
export async function addReferral(c: Ctx, code: string, referred: string) {
  const a = await one(c.env, "SELECT customer_id FROM loyalty_accounts WHERE referral_code=? COLLATE NOCASE", code.trim()); if (!a) throw bad("referral_code_invalid");
  if (a.customer_id === referred) throw bad("referral_self");
  if (await one(c.env, "SELECT 1 x FROM orders WHERE customer_id=? AND status='completed'", referred)) throw conflict("referral_existing_customer");
  await batch(c.env, [insert(c.env, "referrals", { id: uid("ref"), referrer_id: a.customer_id, referred_id: referred }), audit(c, "referral.create", "customer", referred)]);
}

/* ── Stock ── */
export async function moveStock(c: Ctx, i: { item_id: string; kind: "consume" | "allocate" | "return" | "adjust" | "waste"; qty: number; team_id?: string | null; order_id?: string | null; note?: string | null }, key: string) {
  const it = await one(c.env, "SELECT * FROM inventory_items WHERE id=?", i.item_id); if (!it) throw notFound();
  if (i.kind !== "adjust" && i.qty <= 0) throw bad("invalid_quantity"); if (i.qty === 0) throw bad("invalid_quantity");
  if (["allocate", "return"].includes(i.kind) && !i.team_id) throw bad("team_required");
  if (i.kind === "adjust" && !i.note) throw bad("reason_required");
  const fromTeam = i.kind === "return" || (["consume", "waste"].includes(i.kind) && !!i.team_id);
  // Warehouse stock and team stock are separate balances; allocating moves between them.
  const wh = i.kind === "adjust" ? i.qty : i.kind === "return" ? i.qty : fromTeam ? 0 : -i.qty, team = i.kind === "allocate" ? i.qty : fromTeam ? -i.qty : 0;
  await batch(c.env, [insert(c.env, "stock_movements", { id: uid("stk"), at: c.now, item_id: it.id, kind: i.kind, qty: i.kind === "adjust" ? i.qty : ["consume", "waste"].includes(i.kind) ? -i.qty : i.qty, unit_cost_minor: it.unit_cost_minor, team_id: i.team_id, order_id: i.order_id, note: i.note, actor_id: c.actor.id, idempotency_key: key }),
    wh !== 0 && st(c.env, "UPDATE inventory_items SET stock=stock+?, updated_at=? WHERE id=?", wh, c.now, it.id),
    team !== 0 && insert(c.env, "team_stock", { team_id: i.team_id, item_id: it.id, qty: 0 }, "ON CONFLICT DO NOTHING"), team !== 0 && st(c.env, "UPDATE team_stock SET qty=qty+? WHERE team_id=? AND item_id=?", team, i.team_id, it.id), audit(c, "stock." + i.kind, "inventory_item", it.id, { qty: i.qty })]);
}
/** Receiving goods is the only step that books an expense. Using them later is reported as an estimate, never as a second cost. */
export async function purchaseStock(c: Ctx, i: { item_id: string; supplier_id?: string | null; qty: number; total_minor: number; purchased_on: string; record_expense: boolean; method: string }, key: string) {
  const it = await one(c.env, "SELECT * FROM inventory_items WHERE id=?", i.item_id); if (!it) throw notFound();
  const id = uid("pur"), exp = i.record_expense && i.total_minor > 0 ? uid("exp") : null, unit = Math.round((it.stock * it.unit_cost_minor + i.total_minor) / (it.stock + i.qty));
  await batch(c.env, [exp !== null && insert(c.env, "expenses", { id: exp, category_id: "exc_materials", amount_minor: i.total_minor, spent_on: i.purchased_on, description: it.name_en, method: i.method, supplier_id: i.supplier_id, recorded_by: c.actor.id }),
    exp !== null && insert(c.env, "financial_transactions", { id: uid("ftx"), at: c.now, kind: "expense", source_id: exp, amount_minor: -i.total_minor, method: i.method, actor_id: c.actor.id }),
    insert(c.env, "purchases", { id, supplier_id: i.supplier_id, item_id: it.id, qty: i.qty, total_minor: i.total_minor, purchased_on: i.purchased_on, expense_id: exp, recorded_by: c.actor.id, idempotency_key: key }),
    insert(c.env, "stock_movements", { id: uid("stk"), at: c.now, item_id: it.id, kind: "purchase", qty: i.qty, unit_cost_minor: Math.round(i.total_minor / i.qty), actor_id: c.actor.id, idempotency_key: "p:" + key }),
    st(c.env, "UPDATE inventory_items SET stock=stock+?, unit_cost_minor=?, updated_at=? WHERE id=?", i.qty, unit, c.now, it.id), audit(c, "stock.purchase", "inventory_item", it.id, { qty: i.qty, total_minor: i.total_minor })]);
  return id;
}
