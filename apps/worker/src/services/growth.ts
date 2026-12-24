import { addDays, DAY, dayOf, dayStart } from "@easyswift/shared/time";
import { all, audit, bad, batch, conflict, guard, guarded, insert, notFound, one, st, uid, update, type Ctx, type Row } from "../lib";
import { syncStatus } from "./finance";
import { notice } from "./notify";
import { getOrder, orderMoney } from "./orders";
import { flagOn, getSettings } from "./settings";
import { activeCars, carsOf } from "./visits";

/* ── Subscriptions ──
   A plan is sold for one car. It waits as "pending" until that car's first completed wash, which starts the validity period.
   Booking only reserves a wash; the credit is used when the car has actually been washed. Every used or returned credit has its own row,
   and a trigger refuses used + reserved credits above the total. */
export async function createSubscription(c: Ctx, i: { customer_id: string; plan_id: string; vehicle_ids: string[] }, renewed_from_id: string | null = null) {
  const p = await one(c.env, "SELECT * FROM subscription_plans WHERE id=? AND active=1", i.plan_id); if (!p) throw bad("plan_not_found");
  const ids = [...new Set(i.vehicle_ids)], s = await getSettings(c.env);
  if (!ids.length || ids.length > p.max_vehicles) throw bad("plan_vehicle_limit", { max: p.max_vehicles });
  const vs = await all(c.env, "SELECT id,category_id FROM vehicles WHERE customer_id=? AND active=1 AND id IN (SELECT value FROM json_each(?))", i.customer_id, JSON.stringify(ids));
  if (vs.length !== ids.length) throw bad("vehicle_not_owned");
  if (p.vehicle_category_id && vs.some((v) => v.category_id !== p.vehicle_category_id)) throw bad("plan_vehicle_category");
  const id = uid("sub");
  await batch(c.env, [insert(c.env, "subscriptions", { id, created_at: c.now, customer_id: i.customer_id, plan_id: p.id, status: "pending", starts_on: "", expires_on: "", valid_days: p.valid_days, credits_total: p.credits, price_minor: p.price_minor, vat_bp: s.vat_enabled ? s.vat_bp : 0, renewed_from_id }),
    ...ids.map((v) => insert(c.env, "subscription_vehicles", { subscription_id: id, vehicle_id: v })), audit(c, renewed_from_id ? "subscription.renew" : "subscription.create", "subscription", id, { plan: p.id })]);
  return id;
}
export async function renewSubscription(c: Ctx, id: string) {
  const s = await one(c.env, "SELECT * FROM subscriptions WHERE id=?", id); if (!s) throw notFound();
  if (s.status === "cancelled") throw conflict("subscription_cancelled"); if (s.status === "pending") throw conflict("subscription_not_started");
  const vs = await all<{ vehicle_id: string }>(c.env, "SELECT vehicle_id FROM subscription_vehicles WHERE subscription_id=?", id);
  return createSubscription(c, { customer_id: s.customer_id, plan_id: s.plan_id, vehicle_ids: vs.map((v) => v.vehicle_id) }, id);
}
export async function cancelSubscription(c: Ctx, id: string, reason: string) {
  const s = await one(c.env, "SELECT status,credits_reserved FROM subscriptions WHERE id=?", id); if (!s) throw notFound(); if (!["active", "pending"].includes(s.status)) throw conflict("subscription_not_active");
  if (s.credits_reserved) throw conflict("subscription_has_bookings", { reserved: s.credits_reserved });
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM subscriptions WHERE id=? AND status=? AND credits_reserved=0", id, s.status)], [update(c.env, "subscriptions", id, { status: "cancelled", cancel_reason: reason, updated_at: c.now }), audit(c, "subscription.cancel", "subscription", id)]);
}
/** What one wash is worth as revenue: its share of the price without VAT. */
const washValue = (s: Row) => { const v = Math.round(s.price_minor / s.credits_total); return v - Math.round((v * s.vat_bp) / (10000 + s.vat_bp)); };
const LOCKED = ["completed", "cancelled"];
/** Reserves one wash for one car of a booking. It covers the plan's service; travel and extras stay payable. */
export async function reserveCredit(c: Ctx, orderId: string, subId: string, carId?: string) {
  const o = await getOrder(c, orderId), s = await one(c.env, "SELECT s.*,p.service_id FROM subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.id=?", subId); if (!s) throw notFound();
  if (LOCKED.includes(o.status)) throw conflict("order_locked"); if (s.customer_id !== o.customer_id) throw bad("subscription_wrong_customer");
  const covers = new Set((await all(c.env, "SELECT vehicle_id v FROM subscription_vehicles WHERE subscription_id=?", subId)).map((x) => x.v)), cars = activeCars(await carsOf(c, orderId)), car = carId ? cars.find((x) => x.id === carId) : (cars.find((x) => covers.has(x.vehicle_id)) ?? cars[0]);
  if (!car) throw bad("vehicle_not_in_order"); if (!car.vehicle_id || !covers.has(car.vehicle_id)) throw bad("subscription_wrong_vehicle"); if (car.subscription_id) throw conflict("credit_already_used");
  if (!["active", "pending"].includes(s.status)) throw conflict(s.status === "redeemed" ? "no_credits_left" : "subscription_not_active");
  if (s.status === "active" && dayOf(o.scheduled_start ?? c.now) > s.expires_on) throw conflict("subscription_expired_by_then", { expires_on: s.expires_on });
  if (s.credits_used + s.credits_reserved >= s.credits_total) throw conflict("no_credits_left");
  const items = await all(c.env, "SELECT * FROM order_items WHERE order_vehicle_id=?", car.id), main = items.find((x) => (s.service_id ? x.service_id === s.service_id : x.kind !== "addon")); if (!main) throw bad("subscription_wrong_service");
  const value = washValue(s), money = await orderMoney(c, o, { covered: { [car.id]: main.unit_minor } });
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=?", orderId, o.version), guard(c.env, "SELECT 1 FROM subscriptions WHERE id=? AND status=? AND credits_used+credits_reserved<credits_total", subId, s.status)], [
    insert(c.env, "subscription_reservations", { id: uid("res"), created_at: c.now, subscription_id: subId, order_id: orderId, order_vehicle_id: car.id, actor_id: c.actor.id }), st(c.env, "UPDATE subscriptions SET credits_reserved=credits_reserved+1, updated_at=? WHERE id=?", c.now, subId),
    update(c.env, "order_vehicles", car.id, { subscription_id: subId, covered_minor: main.unit_minor, subscription_value_minor: value }), update(c.env, "orders", orderId, { ...money, subscription_id: o.subscription_id ?? subId, subscription_value_minor: o.subscription_value_minor + value, version: o.version + 1, updated_at: c.now }), syncStatus(c, orderId), audit(c, "subscription.reserve", "subscription", subId, { order: o.ref })]);
}
/** Gives the wash of one car back. The car becomes payable again. */
export async function dropHold(c: Ctx, o: Row, car: Row): Promise<(D1PreparedStatement | null)[]> {
  if (!car.subscription_id) return [];
  const h = await one(c.env, "SELECT * FROM subscription_reservations WHERE order_vehicle_id=? AND status<>'released'", car.id); if (!h) return [];
  const rest = (await carsOf(c, o.id)).filter((x) => x.id !== car.id && x.subscription_id);
  return [...giveBack(c, h), update(c.env, "orders", o.id, { subscription_id: rest[0]?.subscription_id ?? null, subscription_value_minor: rest.reduce((a, x) => a + x.subscription_value_minor, 0) })];
}
const giveBack = (c: Ctx, h: Row) => [update(c.env, "subscription_reservations", h.id, { status: "released", updated_at: c.now }), h.status === "held" ? st(c.env, "UPDATE subscriptions SET credits_reserved=credits_reserved-1, updated_at=? WHERE id=?", c.now, h.subscription_id) : st(c.env, "UPDATE subscriptions SET credits_used=credits_used-1, status=CASE WHEN status='redeemed' THEN 'active' ELSE status END, updated_at=? WHERE id=?", c.now, h.subscription_id),
  h.status === "consumed" ? insert(c.env, "subscription_usage", { id: uid("use"), at: c.now, subscription_id: h.subscription_id, order_id: h.order_id, order_vehicle_id: h.order_vehicle_id, delta: 1, actor_id: c.actor.id }) : null];
export async function removeCredit(c: Ctx, orderId: string, carId: string) {
  const o = await getOrder(c, orderId); if (LOCKED.includes(o.status)) throw conflict("order_locked");
  const car = (await carsOf(c, orderId)).find((x) => x.id === carId); if (!car?.subscription_id) throw notFound();
  const money = await orderMoney(c, o, { covered: { [carId]: 0 } });
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=?", orderId, o.version)], [...(await dropHold(c, o, car)), update(c.env, "order_vehicles", carId, { subscription_id: null, covered_minor: 0, subscription_value_minor: 0 }), update(c.env, "orders", orderId, { ...money, version: o.version + 1, updated_at: c.now }), syncStatus(c, orderId), audit(c, "subscription.release", "subscription", car.subscription_id, { order: o.ref })]);
}
export async function releaseCredits(c: Ctx, o: Row) {
  const held = await all(c.env, "SELECT * FROM subscription_reservations WHERE order_id=? AND status<>'released'", o.id); if (!held.length) return [];
  return [...held.flatMap((h) => giveBack(c, h)), st(c.env, "UPDATE order_vehicles SET subscription_id=NULL,covered_minor=0,subscription_value_minor=0 WHERE order_id=?", o.id)];
}
/** A booking may not move to a day after the subscription that pays for it has ended. */
export async function creditsFit(c: Ctx, orderId: string, day: string) {
  const late = await one(c.env, "SELECT s.expires_on FROM subscription_reservations h JOIN subscriptions s ON s.id=h.subscription_id WHERE h.order_id=? AND h.status='held' AND s.status='active' AND s.expires_on<? LIMIT 1", orderId, day); if (late) throw conflict("subscription_expired_by_then", { expires_on: late.expires_on });
}
/** Turns reserved washes into used ones. The first completed wash starts the period, and only once. */
export async function completeCredits(c: Ctx, o: Row): Promise<(D1PreparedStatement | null | false)[]> {
  const held = await all(c.env, "SELECT h.*,s.status sub_status,s.valid_days,s.expires_on,s.credits_used,s.credits_total,v.status car FROM subscription_reservations h JOIN subscriptions s ON s.id=h.subscription_id JOIN order_vehicles v ON v.id=h.order_vehicle_id WHERE h.order_id=? AND h.status='held'", o.id), out: (D1PreparedStatement | null | false)[] = [];
  const today = dayOf(c.now), day = o.scheduled_start ? [dayOf(o.scheduled_start), today].sort()[0]! : today; // a wash that runs past midnight still counts for the day it was booked
  for (const h of held) {
    const first = h.sub_status === "pending"; if (!first && (h.sub_status !== "active" || day > h.expires_on)) throw conflict("subscription_expired", { expires_on: h.expires_on });
    const ends = addDays(today, h.valid_days - 1), full = h.credits_used + 1 === h.credits_total;
    out.push(guard(c.env, "SELECT 1 FROM subscriptions WHERE id=? AND status=? AND credits_used=?", h.subscription_id, h.sub_status, h.credits_used), insert(c.env, "subscription_usage", { id: uid("use"), at: c.now, subscription_id: h.subscription_id, order_id: o.id, order_vehicle_id: h.order_vehicle_id, delta: -1, actor_id: c.actor.id }),
      st(c.env, "UPDATE subscriptions SET credits_reserved=credits_reserved-1, credits_used=credits_used+1, status=?, updated_at=? WHERE id=?", full ? "redeemed" : "active", c.now, h.subscription_id), first && update(c.env, "subscriptions", h.subscription_id, { starts_on: today, expires_on: ends, activated_at: c.now, activated_by_order_id: o.id }),
      update(c.env, "subscription_reservations", h.id, { status: "consumed", updated_at: c.now }), audit(c, first ? "subscription.activate" : "subscription.redeem", "subscription", h.subscription_id, { order: o.ref }));
    if (first) for (const l of await all(c.env, "SELECT x.id,x.ref FROM subscription_reservations r JOIN orders x ON x.id=r.order_id WHERE r.subscription_id=? AND r.status='held' AND r.order_id<>? AND x.scheduled_start>=?", h.subscription_id, o.id, dayStart(ends) + DAY)) out.push(notice(c, { category: "subscription_expiry", severity: "warning", permission: "orders.write", params: { ref: l.ref }, link: `/orders/${l.id}`, dedupe: `sublate:${l.id}` }));
  }
  return out;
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
    team !== 0 && insert(c.env, "team_stock", { team_id: i.team_id, item_id: it.id, qty: 0 }, "ON CONFLICT DO NOTHING"), team !== 0 && st(c.env, "UPDATE team_stock SET qty=qty+? WHERE team_id=? AND item_id=?", team, i.team_id, it.id), audit(c, `stock.${i.kind}`, "inventory_item", it.id, { qty: i.qty })]);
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
