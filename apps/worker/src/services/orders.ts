import { canTransition, computeTotals, overrideStatuses, slotsFor, STATUS_TIMESTAMP, nextStatuses, type OrderStatus } from "@easyswift/shared/orders";
import { normalizePhone } from "@easyswift/shared/phone";
import { DAY, dayOf, dayStart, timeOf, weekday } from "@easyswift/shared/time";
import { all, audit, bad, batch, can, conflict, guard, guarded, insert, nextNumber, notFound, one, st, uid, update, type Ctx, type Param, type Row } from "../lib";
import { completionRewards, releaseCredit } from "./growth";
import { locate } from "./geo";
import { notice } from "./notify";
import { getSettings } from "./settings";

export interface ItemInput { service_id: string; qty: number }
export interface OrderInput {
  customer_id?: string; customer?: { name: string; phone: string; language?: string };
  vehicle_id?: string | null; vehicle_category_id?: string | null; items?: ItemInput[]; scheduled_start?: number | null;
  address?: string | null; lat?: number | null; lng?: number | null; location_source?: string | null; location_verified?: boolean;
  discount_minor?: number; promo_code?: string | null; payment_method?: string | null; customer_notes?: string | null; internal_notes?: string | null;
  source?: string; tracking_code?: string | null; conversation_id?: string | null; ai_generated?: boolean; priority?: number; recurring_id?: string | null; allow_duplicate?: boolean;
}

/** Price valid on the service day; a price for the vehicle category beats the base price. */
export async function priceItems(c: Ctx, items: ItemInput[], categoryId: string | null, onDay: string) {
  const out: Row[] = [];
  for (const i of items) {
    const s = await one(c.env, `SELECT s.*, (SELECT price_minor FROM service_prices p WHERE p.service_id=s.id AND (p.vehicle_category_id=?2 OR p.vehicle_category_id IS NULL) AND p.effective_from<=?3 AND (p.effective_to IS NULL OR p.effective_to>=?3)
      ORDER BY (p.vehicle_category_id IS NOT NULL) DESC, p.effective_from DESC, p.created_at DESC LIMIT 1) price FROM services s WHERE s.id=?1 AND s.active=1`, i.service_id, categoryId, onDay);
    if (!s) throw bad("service_not_found", { service_id: i.service_id });
    if (s.price == null) throw bad("price_missing", { service_id: s.id, name_en: s.name_en, name_ar: s.name_ar });
    out.push({ service_id: s.id, kind: s.kind, name_en: s.name_en, name_ar: s.name_ar, qty: i.qty, unit_minor: s.price, total_minor: s.price * i.qty, duration_min: s.duration_min * i.qty, taxable: s.taxable, material_cost_minor: s.material_cost_minor * i.qty });
  }
  return out;
}
async function totals(c: Ctx, items: Row[], zoneId: string | null, discount: number, promoId: string | null, vatBp: number, inclusive: boolean) {
  const zone = zoneId ? await one(c.env, "SELECT travel_fee_minor FROM zones WHERE id=?", zoneId) : null;
  const promo = promoId ? await one<{ kind: "percent" | "fixed"; value: number; min_order_minor: number }>(c.env, "SELECT kind,value,min_order_minor FROM promotions WHERE id=?", promoId) : null;
  return computeTotals({ lines: items.map((i) => ({ unit_minor: i.unit_minor, qty: i.qty, taxable: !!i.taxable })), travel_fee_minor: items.length ? (zone?.travel_fee_minor ?? 0) : 0, discount_minor: discount, promo, vat_bp: vatBp, prices_include_vat: inclusive });
}
export async function findPromo(c: Ctx, code: string) {
  const d = dayOf(c.now), p = await one(c.env, "SELECT * FROM promotions WHERE code=? COLLATE NOCASE AND active=1 AND (starts_on IS NULL OR starts_on<=?) AND (ends_on IS NULL OR ends_on>=?)", code.trim(), d, d);
  if (!p) throw bad("promo_invalid"); if (p.max_uses != null && p.used_count >= p.max_uses) throw conflict("promo_exhausted");
  return p;
}
const duration = (items: Row[]) => items.reduce((s, i) => s + i.duration_min, 0) || 60;

export async function upsertCustomer(c: Ctx, i: { name: string; phone: string; language?: string; source?: string }) {
  const phone = normalizePhone(i.phone); if (!phone) throw bad("validation", [{ path: "phone", message: "phone" }]);
  const id = uid("cus");
  await insert(c.env, "customers", { id, name: i.name, phone, language: i.language ?? "ar", source: i.source ?? null }, "ON CONFLICT(phone) DO NOTHING").run();
  return (await one<{ id: string }>(c.env, "SELECT id FROM customers WHERE phone=?", phone))!.id;
}

export async function createOrder(c: Ctx, i: OrderInput, key: string | null): Promise<{ id: string; ref: string; duplicate?: boolean }> {
  if (key) { const e = await one<{ id: string; ref: string }>(c.env, "SELECT id,ref FROM orders WHERE idempotency_key=?", key); if (e) return { ...e, duplicate: true }; }
  const customer_id = i.customer_id ?? (i.customer ? await upsertCustomer(c, { ...i.customer, source: i.source }) : null);
  if (!customer_id) throw bad("customer_required");
  const cust = await one(c.env, "SELECT id,status FROM customers WHERE id=?", customer_id); if (!cust) throw notFound(); if (cust.status !== "active") throw bad("customer_not_active");
  let cat = i.vehicle_category_id ?? null;
  if (i.vehicle_id) { const v = await one(c.env, "SELECT category_id FROM vehicles WHERE id=? AND customer_id=?", i.vehicle_id, customer_id); if (!v) throw bad("vehicle_not_owned"); cat = v.category_id ?? cat; }
  if (i.scheduled_start && !i.allow_duplicate) {
    const dup = await one(c.env, "SELECT id,ref FROM orders WHERE customer_id=? AND status<>'cancelled' AND scheduled_start=? AND COALESCE(vehicle_id,'')=? LIMIT 1", customer_id, i.scheduled_start, i.vehicle_id ?? "");
    if (dup) throw conflict("duplicate_order", { id: dup.id, ref: dup.ref });
  }
  const s = await getSettings(c.env), loc = await locate(c, i);
  const items = i.items?.length ? await priceItems(c, i.items, cat, dayOf(i.scheduled_start ?? c.now)) : [];
  const promo = i.promo_code ? await findPromo(c, i.promo_code) : null;
  const t = await totals(c, items, loc.zone_id, i.discount_minor ?? 0, promo?.id ?? null, s.vat_enabled ? s.vat_bp : 0, s.prices_include_vat);
  const camp = i.tracking_code ? await one(c.env, "SELECT id FROM campaigns WHERE tracking_code=? COLLATE NOCASE", i.tracking_code) : null;
  const campaign_id = camp?.id ?? promo?.campaign_id ?? null;
  const id = uid("ord"), ref = "ES-" + String(await nextNumber(c.env, "order")).padStart(6, "0"), link = `/orders/${id}`;
  await batch(c.env, [
    insert(c.env, "orders", { id, ref, created_at: c.now, updated_at: c.now, customer_id, vehicle_id: i.vehicle_id, vehicle_category_id: cat, source: i.source ?? "manual", campaign_id, conversation_id: i.conversation_id, ai_generated: i.ai_generated ? 1 : 0, priority: i.priority ?? 0,
      scheduled_start: i.scheduled_start, scheduled_end: i.scheduled_start ? i.scheduled_start + duration(items) * 60_000 : null, address: i.address, ...loc, location_source: loc.lat == null ? null : (i.location_source ?? "manual_pin"), location_status: loc.lat == null ? "missing" : i.location_verified ? "verified" : "unverified",
      original_location: loc.lat == null ? null : JSON.stringify({ lat: loc.lat, lng: loc.lng, source: i.location_source ?? "manual_pin", at: c.now }), ...t, vat_bp: s.vat_enabled ? s.vat_bp : 0, promotion_id: promo?.id, payment_method: i.payment_method, customer_notes: i.customer_notes, internal_notes: i.internal_notes, recurring_id: i.recurring_id, idempotency_key: key }),
    ...items.map((x) => insert(c.env, "order_items", { id: uid("itm"), order_id: id, ...x })),
    promo && st(c.env, "UPDATE promotions SET used_count=used_count+1 WHERE id=?", promo.id),
    campaign_id && insert(c.env, "campaign_attribution", { id: uid("att"), campaign_id, customer_id, order_id: id, evidence: camp ? "tracking_code" : "promo_code" }),
    insert(c.env, "order_status_history", { id: uid("osh"), order_id: id, at: c.now, from_status: null, to_status: "draft", actor_id: c.actor.id }),
    audit(c, "order.create", "order", id, { ref, source: i.source ?? "manual", total_minor: t.total_minor }),
    notice(c, { category: "booking", permission: "orders.read", params: { ref }, link, dedupe: `booking:${id}` }),
    loc.lat == null && notice(c, { category: "missing_location", severity: "warning", permission: "orders.write", params: { ref }, link, dedupe: `noloc:${id}` }),
    loc.coverage === "outside" && notice(c, { category: "out_of_coverage", severity: "warning", permission: "orders.write", params: { ref }, link, dedupe: `outcov:${id}` }),
  ]);
  return { id, ref };
}

export const getOrder = async (c: Ctx, id: string) => { const o = await one(c.env, "SELECT * FROM orders WHERE id=?", id); if (!o) throw notFound(); return o; };
const editable: OrderStatus[] = ["draft", "pending_confirmation", "confirmed", "scheduled", "assigned"];

export async function updateOrder(c: Ctx, id: string, version: number, p: Partial<OrderInput> & { rating?: number | null; rating_comment?: string | null }) {
  const o = await getOrder(c, id), set: Row = {};
  for (const k of ["customer_notes", "internal_notes", "address", "payment_method", "priority", "rating", "rating_comment"] as const) if (p[k] !== undefined) set[k] = p[k];
  const reprice = p.items !== undefined || p.discount_minor !== undefined || p.vehicle_id !== undefined || p.vehicle_category_id !== undefined, relocated = p.lat !== undefined || p.lng !== undefined;
  if ((reprice || relocated) && !editable.includes(o.status)) throw conflict("order_locked");
  if (p.vehicle_id !== undefined) {
    if (p.vehicle_id) { const v = await one(c.env, "SELECT category_id FROM vehicles WHERE id=? AND customer_id=?", p.vehicle_id, o.customer_id); if (!v) throw bad("vehicle_not_owned"); set.vehicle_category_id = v.category_id; }
    set.vehicle_id = p.vehicle_id;
  }
  if (p.vehicle_category_id !== undefined && !set.vehicle_id) set.vehicle_category_id = p.vehicle_category_id;
  if (relocated) { const l = await locate(c, p); Object.assign(set, l, { location_source: l.lat == null ? null : (p.location_source ?? "manual_pin"), location_status: l.lat == null ? "missing" : p.location_verified === false ? "unverified" : "verified" }); if (!o.original_location && l.lat != null) set.original_location = JSON.stringify({ lat: l.lat, lng: l.lng, source: set.location_source, at: c.now }); }
  else if (p.location_verified && o.lat != null) set.location_status = "verified";
  let stmts: D1PreparedStatement[] = [];
  if (reprice || relocated) {
    if (o.subscription_id && reprice) throw conflict("subscription_applied");
    const cur = await all(c.env, "SELECT * FROM order_items WHERE order_id=?", id);
    // Existing lines keep the price they were sold at; only a changed selection or vehicle is priced again.
    const items = p.items !== undefined || p.vehicle_id !== undefined || p.vehicle_category_id !== undefined ? await priceItems(c, p.items ?? cur.map((x) => ({ service_id: x.service_id, qty: x.qty })), set.vehicle_category_id ?? o.vehicle_category_id, dayOf(o.scheduled_start ?? c.now)) : cur;
    const s = await getSettings(c.env);
    if (!o.subscription_id) {
      const promo = o.promotion_id ? computePromo(cur, await one(c.env, "SELECT kind,value,min_order_minor FROM promotions WHERE id=?", o.promotion_id)) : 0;
      Object.assign(set, await totals(c, items, set.zone_id !== undefined ? set.zone_id : o.zone_id, p.discount_minor ?? Math.max(0, o.discount_minor - promo), o.promotion_id, o.vat_bp, s.prices_include_vat));
    }
    if (items !== cur) {
      stmts = [st(c.env, "DELETE FROM order_items WHERE order_id=?", id), ...items.map((x) => insert(c.env, "order_items", { id: uid("itm"), order_id: id, ...x }))];
      if (o.scheduled_start) { set.scheduled_end = o.scheduled_start + duration(items) * 60_000; if (o.status === "assigned" && set.scheduled_end !== o.scheduled_end) stmts.push(...(await slotStatements(c, id, o.scheduled_start, set.scheduled_end, o.employee_id, o.team_id))); }
    }
  }
  if (!Object.keys(set).length) return;
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=?", id, version)], [...stmts, update(c.env, "orders", id, { ...set, version: version + 1, updated_at: c.now }), audit(c, "order.update", "order", id, set)]);
}
const computePromo = (items: Row[], p: Row | null) => { const sub = items.reduce((s, x) => s + x.total_minor, 0); return !p || sub < p.min_order_minor ? 0 : Math.min(sub, p.kind === "percent" ? Math.round((sub * p.value) / 10000) : p.value); };

export async function transition(c: Ctx, id: string, to: OrderStatus, o: { reason?: string; override?: boolean; version?: number; field?: boolean } = {}) {
  const cur = await getOrder(c, id), from = cur.status as OrderStatus;
  if (from === to) return cur; // a repeated tap from a weak connection is not an error
  const forced = !canTransition(from, to);
  if (forced && !(o.override && can(c, "orders.override") && overrideStatuses(from).includes(to))) throw conflict("invalid_transition", { from, to });
  if (forced && !o.reason?.trim()) throw bad("reason_required");
  if (to === "assigned" && !cur.employee_id && !cur.team_id) throw bad("assignee_required");
  const set: Row = { status: to, version: cur.version + 1, updated_at: c.now }, extra: (D1PreparedStatement | null | false)[] = [];
  const ts = STATUS_TIMESTAMP[to]; if (ts) set[ts] = c.now;
  if (to === "confirmed") {
    const n = await one(c.env, "SELECT COUNT(*) n FROM order_items WHERE order_id=?", id);
    if (!n!.n) throw bad("order_incomplete", { missing: ["service"] });
    if (cur.zone_id) {
      const z = await one(c.env, "SELECT min_order_minor FROM zones WHERE id=?", cur.zone_id);
      if (z && cur.subtotal_minor < z.min_order_minor && !can(c, "orders.override")) throw bad("below_zone_minimum", { min_minor: z.min_order_minor });
      const na = await one(c.env, "SELECT 1 x FROM zone_services zs JOIN order_items i ON i.service_id=zs.service_id WHERE i.order_id=? AND zs.zone_id=? AND zs.available=0", id, cur.zone_id);
      if (na) throw bad("service_unavailable_in_zone");
    }
    set.confirmed_by = c.actor.id;
  }
  if (to === "scheduled" && !cur.scheduled_start) throw bad("schedule_required");
  if (to === "scheduled" && from === "assigned") { Object.assign(set, { employee_id: null, team_id: null, accepted_at: null }); extra.push(st(c.env, "DELETE FROM resource_slots WHERE order_id=?", id)); }
  if (to === "cancelled") {
    if (!o.reason?.trim()) throw bad("reason_required");
    set.cancel_reason = o.reason;
    extra.push(st(c.env, "DELETE FROM resource_slots WHERE order_id=?", id), ...(await releaseCredit(c, cur)), cur.promotion_id && st(c.env, "UPDATE promotions SET used_count=max(0,used_count-1) WHERE id=?", cur.promotion_id),
      notice(c, { category: "cancelled", severity: "warning", permission: "orders.read", params: { ref: cur.ref }, link: `/orders/${id}` }));
  }
  if (to === "completed") { extra.push(st(c.env, "DELETE FROM resource_slots WHERE order_id=?", id), ...(await completionRewards(c, cur))); if (cur.paid_minor - cur.refunded_minor < cur.total_minor) extra.push(notice(c, { category: "outstanding", permission: "finance.read", params: { ref: cur.ref }, link: `/orders/${id}`, dedupe: `due:${id}` })); }
  if (from === "cancelled") Object.assign(set, { cancelled_at: null, cancel_reason: null, employee_id: null, team_id: null, scheduled_start: null, scheduled_end: null });
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND status=? AND version=?", id, from, o.version ?? cur.version)], [
    update(c.env, "orders", id, set), insert(c.env, "order_status_history", { id: uid("osh"), order_id: id, at: c.now, from_status: from, to_status: to, actor_id: c.actor.id, reason: o.reason, override: forced ? 1 : 0 }),
    ...extra, audit(c, forced ? "order.override" : "order.status", "order", id, { ref: cur.ref, from, to, reason: o.reason ? "[given]" : undefined }),
  ]);
  return { ...cur, ...set };
}

/* ── Calendar ── */
export async function scheduleProblems(c: Ctx, o: Row, start: number, end: number, who: { employee_id?: string | null; team_id?: string | null }): Promise<string[]> {
  const s = await getSettings(c.env), d = dayOf(start), p: string[] = [], z = o.zone_id ? await one(c.env, "SELECT * FROM zones WHERE id=?", o.zone_id) : null;
  if (await one(c.env, "SELECT 1 x FROM closures WHERE date_from<=?1 AND date_to>=?1 AND (zone_id IS NULL OR zone_id=?2)", d, o.zone_id)) p.push("closed_day");
  const open = z?.open_time ?? s.open_time, close = z?.close_time ?? s.close_time;
  if (timeOf(start) < open || timeOf(end) > close || dayOf(end) !== d) p.push("outside_hours");
  const load = async (col: "zone_id" | "team_id", v: string) => (await one(c.env, `SELECT COUNT(*) n FROM orders WHERE ${col}=? AND id<>? AND status NOT IN ('cancelled','draft') AND scheduled_start>=? AND scheduled_start<?`, v, o.id ?? "", dayStart(d), dayStart(d) + DAY))!.n as number;
  if (z?.daily_capacity != null && (await load("zone_id", z.id)) >= z.daily_capacity) p.push("zone_capacity_full");
  if (who.team_id) { const t = await one(c.env, "SELECT * FROM teams WHERE id=?", who.team_id); if (!t?.active || !t.available) p.push("team_unavailable"); else if ((await load("team_id", t.id)) >= t.daily_capacity) p.push("team_capacity_full"); }
  if (who.employee_id) {
    const e = await one(c.env, "SELECT * FROM employees WHERE id=?", who.employee_id);
    if (!e || e.status !== "active" || !e.available || (await one(c.env, "SELECT 1 x FROM employee_availability WHERE employee_id=?1 AND date_from<=?2 AND date_to>=?2", who.employee_id, d))) p.push("employee_unavailable");
    const sch = await all(c.env, "SELECT * FROM employee_schedules WHERE employee_id=?", who.employee_id), today = sch.find((x) => x.weekday === weekday(d));
    if (sch.length && (!today || timeOf(start) < today.start_time || timeOf(end) > today.end_time)) p.push("outside_shift");
  }
  return p;
}
/** Booking a team also books its members, so one person can never be promised twice. */
async function slotStatements(c: Ctx, orderId: string, start: number, end: number, employee: string | null, team: string | null) {
  const buffer = (await getSettings(c.env)).travel_buffer_min * 60_000, slots = JSON.stringify(slotsFor(start, end + buffer));
  const members = team ? await all<{ employee_id: string }>(c.env, "SELECT employee_id FROM team_members WHERE team_id=?", team) : [];
  const who = [...new Set([...(employee ? ["e:" + employee] : []), ...(team ? ["t:" + team] : []), ...members.map((m) => "e:" + m.employee_id)])];
  return [st(c.env, "DELETE FROM resource_slots WHERE order_id=?", orderId), ...who.map((r) => st(c.env, "INSERT INTO resource_slots (resource,slot,order_id) SELECT ?,value,? FROM json_each(?)", r, orderId, slots))];
}
const enforce = (c: Ctx, problems: string[], force?: boolean) => { if (problems.length && !(force && can(c, "orders.override"))) throw conflict("schedule_problem", { problems }); };

export async function schedule(c: Ctx, id: string, start: number, o: { version?: number; force?: boolean; reason?: string } = {}) {
  const cur = await getOrder(c, id);
  if (!editable.includes(cur.status)) throw conflict("order_locked");
  if (start < c.now - 15 * 60_000) throw bad("schedule_in_past");
  const items = await all(c.env, "SELECT duration_min FROM order_items WHERE order_id=?", id), end = start + duration(items) * 60_000;
  const problems = await scheduleProblems(c, cur, start, end, cur.status === "assigned" ? { employee_id: cur.employee_id, team_id: cur.team_id } : {});
  enforce(c, problems, o.force);
  const to = cur.status === "confirmed" ? "scheduled" : cur.status;
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=?", id, o.version ?? cur.version)], [
    update(c.env, "orders", id, { scheduled_start: start, scheduled_end: end, status: to, version: cur.version + 1, updated_at: c.now }),
    ...(cur.status === "assigned" ? await slotStatements(c, id, start, end, cur.employee_id, cur.team_id) : []),
    (to !== cur.status || cur.scheduled_start) && insert(c.env, "order_status_history", { id: uid("osh"), order_id: id, at: c.now, from_status: cur.status, to_status: to, actor_id: c.actor.id, reason: cur.scheduled_start ? "rescheduled" : null, override: problems.length ? 1 : 0 }),
    audit(c, "order.schedule", "order", id, { ref: cur.ref, start, problems }),
  ]);
}
export async function assign(c: Ctx, id: string, who: { employee_id?: string | null; team_id?: string | null }, o: { version?: number; force?: boolean; source?: string } = {}) {
  const cur = await getOrder(c, id);
  if (!["confirmed", "scheduled", "assigned"].includes(cur.status)) throw conflict("order_not_assignable", { status: cur.status });
  if (!cur.scheduled_start || !cur.scheduled_end) throw bad("schedule_required");
  if (!who.employee_id && !who.team_id) throw bad("assignee_required");
  const problems = await scheduleProblems(c, cur, cur.scheduled_start, cur.scheduled_end, who);
  enforce(c, problems, o.force);
  const h = (f: string, t: string) => insert(c.env, "order_status_history", { id: uid("osh"), order_id: id, at: c.now, from_status: f, to_status: t, actor_id: c.actor.id, override: problems.length ? 1 : 0 });
  const users = await all<{ id: string }>(c.env, "SELECT id FROM users WHERE active=1 AND (employee_id=?1 OR employee_id IN (SELECT employee_id FROM team_members WHERE team_id=?2))", who.employee_id ?? null, who.team_id ?? null);
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=?", id, o.version ?? cur.version)], [
    update(c.env, "orders", id, { employee_id: who.employee_id, team_id: who.team_id, status: "assigned", accepted_at: null, version: cur.version + 1, updated_at: c.now }),
    ...(await slotStatements(c, id, cur.scheduled_start, cur.scheduled_end, who.employee_id ?? null, who.team_id ?? null)),
    insert(c.env, "order_assignments", { id: uid("asg"), order_id: id, at: c.now, employee_id: who.employee_id, team_id: who.team_id, actor_id: c.actor.id, source: o.source ?? "manual" }),
    cur.status === "confirmed" && h("confirmed", "scheduled"), cur.status !== "assigned" && h("scheduled", "assigned"),
    ...users.map((u) => notice(c, { category: "assignment", user_id: u.id, params: { ref: cur.ref }, link: `/team/orders/${id}` })),
    audit(c, "order.assign", "order", id, { ref: cur.ref, ...who, problems }),
  ]);
}

/* ── Reading ── */
export interface OrderFilter { status?: string; from?: string; to?: string; zone?: string; district?: string; employee?: string; team?: string; service?: string; payment?: string; location?: string; coverage?: string; customer?: string; q?: string; source?: string }
export function orderWhere(f: OrderFilter): { where: string; args: Param[] } {
  const w = ["1=1"], a: Param[] = [], add = (sql: string, ...v: Param[]) => { w.push(sql); a.push(...v); };
  if (f.status) add("o.status IN (SELECT value FROM json_each(?))", JSON.stringify(f.status.split(",")));
  if (f.from) add("COALESCE(o.scheduled_start,o.created_at)>=?", dayStart(f.from)); if (f.to) add("COALESCE(o.scheduled_start,o.created_at)<?", dayStart(f.to) + DAY);
  for (const [k, col] of [["zone", "zone_id"], ["district", "district_id"], ["employee", "employee_id"], ["team", "team_id"], ["payment", "payment_status"], ["location", "location_status"], ["coverage", "coverage"], ["customer", "customer_id"], ["source", "source"]] as const) if (f[k]) add(f[k] === "none" ? `o.${col} IS NULL` : `o.${col}=?`, ...(f[k] === "none" ? [] : [f[k]!]));
  if (f.service) add("EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.service_id=?)", f.service);
  if (f.q) { const l = `%${f.q.replace(/[\\%_]/g, (m) => "\\" + m)}%`, ph = normalizePhone(f.q); add(`(o.ref LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR o.address LIKE ? ESCAPE '\\' OR c.phone=? OR (length(?)>=4 AND c.phone LIKE ? ESCAPE '\\'))`, l, l, l, ph, f.q, l); }
  return { where: w.join(" AND "), args: a };
}
export const ORDER_COLS = `o.id,o.ref,o.status,o.payment_status,o.customer_id,c.name customer_name,c.phone customer_phone,o.created_at,o.scheduled_start,o.scheduled_end,o.address,o.lat,o.lng,o.location_status,o.coverage,o.zone_id,z.name_en zone_en,z.name_ar zone_ar,o.district_id,d.name_en district_en,d.name_ar district_ar,
  o.employee_id,e.name employee_name,o.team_id,t.name team_name,o.total_minor,o.paid_minor-o.refunded_minor net_paid_minor,o.source,o.ai_generated,o.priority,o.conversation_id,o.version,v.make,v.model,
  (SELECT group_concat(i.name_en,' + ') FROM order_items i WHERE i.order_id=o.id) services_en,(SELECT group_concat(i.name_ar,' + ') FROM order_items i WHERE i.order_id=o.id) services_ar`;
export const ORDER_FROM = "FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN zones z ON z.id=o.zone_id LEFT JOIN districts d ON d.id=o.district_id LEFT JOIN employees e ON e.id=o.employee_id LEFT JOIN teams t ON t.id=o.team_id LEFT JOIN vehicles v ON v.id=o.vehicle_id";
export async function listOrders(c: Ctx, f: OrderFilter & { limit: number; offset: number; sort?: string; dir?: string }) {
  const { where, args } = orderWhere(f), sorts: Record<string, string> = { ref: "o.ref", created_at: "o.created_at", scheduled_start: "o.scheduled_start", total_minor: "o.total_minor", customer_name: "c.name", status: "o.status" };
  // A text search reads every order anyway; "+" keeps it from doing so through the date index, which is slower.
  const order = `${sorts[f.sort ?? ""] ?? `${f.q ? "+" : ""}COALESCE(o.scheduled_start,o.created_at)`} ${f.dir === "asc" ? "ASC" : "DESC"}, o.id`;
  const [rows, n] = await Promise.all([all(c.env, `SELECT ${ORDER_COLS} ${ORDER_FROM} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, f.limit, f.offset), one<{ n: number }>(c.env, `SELECT COUNT(*) n FROM orders o JOIN customers c ON c.id=o.customer_id WHERE ${where}`, ...args)]);
  return { rows, total: n?.n ?? 0 };
}
export async function orderDetail(c: Ctx, id: string) {
  // two reads, because D1 allows at most 100 columns in one result
  const [own, joined] = await Promise.all([one(c.env, "SELECT * FROM orders WHERE id=?", id), one(c.env, `SELECT ${ORDER_COLS},c.language customer_language,v.color,v.plate,vc.name_en category_en,vc.name_ar category_ar ${ORDER_FROM} LEFT JOIN vehicle_categories vc ON vc.id=o.vehicle_category_id WHERE o.id=?`, id)]);
  if (!own || !joined) throw notFound(); const o = { ...own, ...joined } as Row;
  const [items, history, notes, media, payments, invoices, assignments, incidents] = await Promise.all([
    all(c.env, "SELECT * FROM order_items WHERE order_id=?", id),
    all(c.env, "SELECT h.*,u.name actor FROM order_status_history h LEFT JOIN users u ON u.id=h.actor_id WHERE h.order_id=? ORDER BY h.at,h.rowid", id),
    all(c.env, "SELECT n.*,u.name author FROM order_notes n LEFT JOIN users u ON u.id=n.author_id WHERE n.order_id=? ORDER BY n.created_at", id),
    all(c.env, "SELECT id,kind,mime,created_at FROM media_assets WHERE order_id=? AND kind IN ('before','after') AND deleted_at IS NULL ORDER BY created_at", id),
    can(c, "finance.read") ? all(c.env, "SELECT id,amount_minor,refunded_minor,method,received_at,reference FROM payments WHERE order_id=? ORDER BY received_at", id) : [],
    can(c, "finance.read") ? all(c.env, "SELECT id,number,kind,language,created_at,total_minor FROM invoices WHERE order_id=? ORDER BY created_at", id) : [],
    all(c.env, "SELECT a.at,a.source,e.name employee,t.name team,u.name actor FROM order_assignments a LEFT JOIN employees e ON e.id=a.employee_id LEFT JOIN teams t ON t.id=a.team_id LEFT JOIN users u ON u.id=a.actor_id WHERE a.order_id=? ORDER BY a.at", id),
    all(c.env, "SELECT * FROM incidents WHERE order_id=?", id),
  ]);
  return { ...o, items, history, notes, media, payments, invoices, assignments, incidents, next: nextStatuses(o.status), overrides: can(c, "orders.override") ? overrideStatuses(o.status) : [] };
}
