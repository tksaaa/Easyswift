import { issuesOf, stageOf, isWashed, type Stage } from "@easyswift/shared/stages";
import { DAY, dayOf, dayStart } from "@easyswift/shared/time";
import { all, ApiError, audit, bad, batch, can, conflict, insert, notFound, one, st, uid, update, type Ctx, type Row } from "../lib";
import { agreeEta } from "./automation";
import { evidence, settleExceptions } from "./evidence";
import { createSubscription, reserveCredit } from "./growth";
import { getOrder, transition, updateOrder } from "./orders";
import { confirmBooking } from "./progress";
import type { CarInput } from "./visits";

export interface BoardFilter { from?: string; to?: string; stage?: Stage | "cancelled"; team?: string; employee?: string; zone?: string; district?: string; area?: string; q?: string }
const OPEN = "('draft','pending_confirmation','confirmed','scheduled','assigned','on_the_way','arrived')", WHEN = "COALESCE(o.eta_at,o.scheduled_start,o.created_at)", LIMIT = 1500;
const COLS = `o.id,o.ref,o.status,o.payment_status,o.payment_method,o.source,o.intent_ref,o.conversation_id,o.created_at,o.updated_at,o.scheduled_start,o.eta_at,o.eta_by,o.eta_status,o.eta_approx,o.eta_confidence,o.started_at,o.completed_at,o.address,o.lat,o.lng,o.location_status,o.location_source,o.vehicle_count,o.count_unclear,o.requested,
  o.area_status,o.area_reviewed,o.required_vehicles,o.rule_id,o.rule_exception,o.zone_id,o.district_id,o.employee_id,o.team_id,o.total_minor,o.tax_minor,o.travel_fee_minor,o.travel_fee_set,o.paid_minor,o.refunded_minor,o.version,CASE WHEN c.name IN (c.phone,substr(c.phone,2)) THEN NULL ELSE c.name END customer_name,c.phone customer_phone,
  z.name_en zone_en,z.name_ar zone_ar,d.name_en district_en,d.name_ar district_ar,e.name employee_name,t.name team_name`;
const FROM = "FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN zones z ON z.id=o.zone_id LEFT JOIN districts d ON d.id=o.district_id LEFT JOIN employees e ON e.id=o.employee_id LEFT JOIN teams t ON t.id=o.team_id";

/** Adds cars, services, subscription and open questions to bookings, and works out their stage. */
async function complete(c: Ctx, rows: Row[]): Promise<Row[]> {
  if (!rows.length) return [];
  const ids = JSON.stringify(rows.map((o) => o.id)), IN = "IN (SELECT value FROM json_each(?))";
  const [items, cars, ex, names] = await Promise.all([
    all(c.env, `SELECT order_id,name_en,name_ar,kind,SUM(qty) qty FROM order_items WHERE order_id ${IN} GROUP BY order_id,service_id,kind ORDER BY kind='addon'`, ids),
    all(c.env, `SELECT v.order_id,v.status,v.requested_plan_id,v.subscription_id,v.covered_minor,k.name_en,k.name_ar,CASE WHEN s.status<>'cancelled' THEN s.price_minor-s.paid_minor ELSE 0 END plan_due FROM order_vehicles v LEFT JOIN vehicle_categories k ON k.id=v.vehicle_category_id LEFT JOIN subscriptions s ON s.id=v.subscription_id WHERE v.order_id ${IN} AND v.status<>'skipped' ORDER BY v.position`, ids),
    all(c.env, `SELECT id,order_id,kind,detail,created_at FROM order_exceptions WHERE status='open' AND order_id ${IN}`, ids),
    all(c.env, "SELECT id,name_en,name_ar FROM services")]);
  const by = (list: Row[]) => { const m = new Map<string, Row[]>(); for (const x of list) m.set(x.order_id, [...(m.get(x.order_id) ?? []), x]); return (id: string) => m.get(id) ?? []; }, I = by(items), V = by(cars), X = by(ex), named = new Map(names.map((n) => [n.id, n]));
  return rows.map((r) => {
    const { requested, ...o } = r, vs = V(r.id), its = I(r.id), want = requested ? (JSON.parse(requested) as { service_id?: string; addon_ids?: string[] }) : null, plans = new Set(vs.map((v) => v.subscription_id).filter(Boolean));
    const plan_due = plans.size ? vs.filter((v, i) => v.subscription_id && vs.findIndex((y) => y.subscription_id === v.subscription_id) === i).reduce((n, v) => n + Math.max(0, v.plan_due ?? 0), 0) : 0;
    const types = new Map<string, Row>(); for (const v of vs) { const k = v.name_en ?? "?", t = types.get(k) ?? { name_en: v.name_en, name_ar: v.name_ar, n: 0 }; t.n++; types.set(k, t); }
    const asked = want?.service_id ? named.get(want.service_id) : null, extras = (want?.addon_ids ?? []).flatMap((id) => (named.get(id) ? [named.get(id)!] : []));
    return { ...o, due_minor: Math.max(0, o.total_minor - o.paid_minor + o.refunded_minor), plan_due_minor: plan_due, stage: stageOf({ status: o.status, paid_minor: o.paid_minor, total_minor: o.total_minor + plan_due }), washed: isWashed(o.status), when_at: o.eta_at ?? o.scheduled_start,
      cars: [...types.values()], services: its.filter((x) => x.kind !== "addon").map(({ name_en, name_ar, qty }) => ({ name_en, name_ar, qty })), addons: its.filter((x) => x.kind === "addon").map(({ name_en, name_ar, qty }) => ({ name_en, name_ar, qty })),
      requested: !its.length && (asked || extras.length) ? { service: asked ?? null, addons: extras } : null, subscription: plans.size ? "covered" : vs.some((v) => v.requested_plan_id) ? "requested" : null,
      issues: issuesOf({ ...(o as Parameters<typeof issuesOf>[0]), items: its.length, requested_service: !!asked }), exceptions: X(r.id).map(({ id, kind, detail, created_at }) => ({ id, kind, created_at, detail: detail ? JSON.parse(detail) : null })) };
  });
}
/** Everything the Operations page shows. Without dates: today's work, plus anything still open or unpaid from before. */
export async function board(c: Ctx, f: BoardFilter) {
  const today = dayOf(c.now), a = dayStart(today), b = a + DAY, past = !!(f.from || f.to), from = dayStart(f.from ?? f.to ?? today), to = dayStart(f.to ?? f.from ?? today) + DAY;
  if (past && (to <= from || to - from > 370 * DAY)) throw bad("invalid_range");
  const scope = past ? `COALESCE(o.scheduled_start,o.eta_at,o.created_at)>=?1 AND COALESCE(o.scheduled_start,o.eta_at,o.created_at)<?2` : `((o.status IN ${OPEN} AND ${WHEN}>=?1-14*86400000 AND ${WHEN}<?2) OR o.status IN ('washing','quality_check') OR (o.status='completed' AND ((o.completed_at>=?1 AND o.completed_at<?2) OR (o.paid_minor<o.total_minor AND o.completed_at>=?1-60*86400000))) OR (o.status='cancelled' AND o.updated_at>=?1 AND o.updated_at<?2))`;
  const [found, later, asked, money, ex, live] = await Promise.all([
    all(c.env, `SELECT ${COLS} ${FROM} WHERE ${scope} ORDER BY ${WHEN},o.id LIMIT ${LIMIT + 1}`, past ? from : a, past ? to : b),
    past ? null : one(c.env, `SELECT COUNT(*) n FROM orders o WHERE o.status IN ${OPEN} AND ${WHEN}>=?`, b),
    one(c.env, "SELECT COALESCE(SUM(vehicle_count),0) n FROM orders WHERE status<>'cancelled' AND created_at>=? AND created_at<?", a, b),
    can(c, "finance.read") ? one(c.env, "SELECT (SELECT COALESCE(SUM(amount_minor),0) FROM payments WHERE received_at>=?1 AND received_at<?2)-(SELECT COALESCE(SUM(amount_minor),0) FROM refunds WHERE created_at>=?1 AND created_at<?2) n", a, b) : null,
    one(c.env, "SELECT COUNT(*) n FROM order_exceptions WHERE status='open'"), one(c.env, "SELECT revision,changed_at FROM live_state WHERE id=1")]);
  const rows = await complete(c, found.slice(0, LIMIT)), count = (s: string) => rows.filter((o) => o.stage === s).length, q = f.q?.trim().toLowerCase(), digits = q?.replace(/\D/g, "").replace(/^(00971|0)/, "");
  const hit = (o: Row) => (f.stage ? o.stage === f.stage : o.stage !== "cancelled") && (["team", "employee", "zone", "district"] as const).every((k) => !f[k] || (f[k] === "none" ? !o[`${k}_id`] : o[`${k}_id`] === f[k])) && (!f.area || o.area_status === f.area) &&
    (!q || [o.ref, o.intent_ref, o.customer_name, o.address].some((x) => x?.toLowerCase().includes(q)) || (!!digits && digits.length >= 3 && o.customer_phone?.includes(digits)));
  const whatsapp = can(c, "whatsapp.read") ? (c.env.WHATSAPP_ADAPTER === "meta" ? "configured" : c.env.WHATSAPP_ADAPTER === "dev" ? "test" : "off") : undefined;
  return { whatsapp, rows: rows.filter(hit), more: found.length > LIMIT, later: later?.n ?? 0, revision: live?.revision ?? 0, changed_at: live?.changed_at ?? 0, day: today, summary: { open: count("open"), washing: count("washing"), completed: count("completed"), cars_today: asked!.n, revenue_minor: money ? money.n : null, exceptions: ex!.n, issues: rows.filter((o) => o.issues.length).length } };
}
/** One booking with where every automatic step came from. Message text is shown only to people who may read conversations. */
export async function booking(c: Ctx, id: string) {
  const o = (await complete(c, await all(c.env, `SELECT ${COLS} ${FROM} WHERE o.id=?`, id)))[0]; if (!o) throw notFound(); const read = can(c, "whatsapp.read");
  const [history, steps, payments, invoices] = await Promise.all([
    all(c.env, "SELECT h.at,h.from_status,h.to_status,h.reason,u.name actor FROM order_status_history h LEFT JOIN users u ON u.id=h.actor_id WHERE h.order_id=? ORDER BY h.at,h.rowid", id),
    all(c.env, `SELECT v.id,v.at,v.message_at,v.action,v.rule,v.basis,v.confidence,v.result,u.name actor,m.direction${read ? ",m.body" : ""} FROM automation_events v LEFT JOIN messages m ON m.id=v.message_id LEFT JOIN users u ON u.id=v.actor_id WHERE v.order_id=? ORDER BY v.at,v.rowid LIMIT 100`, id),
    all(c.env, "SELECT id,amount_minor,method,received_at FROM payments WHERE order_id=? ORDER BY received_at", id), all(c.env, "SELECT id,kind,number FROM invoices WHERE order_id=? AND voided_at IS NULL ORDER BY created_at", id)]);
  return { ...o, history, steps, payments: can(c, "finance.read") ? payments : [], invoices };
}
export async function openExceptions(c: Ctx) {
  const read = can(c, "whatsapp.read");
  return (await all(c.env, `SELECT x.id,x.kind,x.created_at,x.order_id,x.conversation_id,x.detail,o.ref,o.status,COALESCE(cu.phone,v.phone) phone${read ? ",m.body,m.direction" : ""} FROM order_exceptions x LEFT JOIN orders o ON o.id=x.order_id LEFT JOIN customers cu ON cu.id=o.customer_id LEFT JOIN conversations v ON v.id=x.conversation_id LEFT JOIN messages m ON m.id=x.message_id WHERE x.status='open' ORDER BY x.created_at DESC LIMIT 200`)).map((x) => ({ ...x, detail: x.detail ? JSON.parse(x.detail) : null }));
}
/** A person agrees a time. The booking goes as far as its details allow; what is missing comes back as `blocked`. */
export async function confirmTime(c: Ctx, id: string, start?: number) {
  const o = await getOrder(c, id); if (!["draft", "pending_confirmation", "confirmed", "scheduled", "assigned"].includes(o.status)) throw conflict("order_locked");
  if (!start && !o.eta_at && !o.scheduled_start) throw bad("time_required"); if (start && start < c.now - 15 * 60_000) throw bad("schedule_in_past");
  if (start) { await update(c.env, "orders", id, { eta_at: start, eta_by: "staff", eta_approx: 0, eta_confidence: 100, version: o.version + 1, updated_at: c.now }).run(); }
  const r = await agreeEta(c, {}, (await getOrder(c, id)) as Row, "staff", "one_tap"); await settleExceptions(c, id, ["eta_change", "reschedule_request", ...(r.blocked ? [] : (["time_conflict", "time_problem"] as const))]).run();
  return r;
}
/** Fills in what a conversation left open: the type, the service or the number of cars. Cars that already have a service keep it. */
export async function fixCars(c: Ctx, id: string, i: { category_id?: string; service_id?: string; count?: number }) {
  const o = await getOrder(c, id), before = await all(c.env, "SELECT * FROM order_vehicles WHERE order_id=? AND status<>'skipped' ORDER BY position", id), items = await all(c.env, "SELECT * FROM order_items WHERE order_id=?", id), want = o.requested ? (JSON.parse(o.requested) as { service_id?: string; addon_ids?: string[]; groups?: { category_id: string; count: number }[] }) : {}, n = i.count ?? before.length, kinds = (want.groups ?? []).flatMap((g) => Array.from({ length: g.count }, () => g.category_id));
  const vehicles: CarInput[] = Array.from({ length: n }, (_, k) => {
    const v = before[k], own = v ? items.filter((x) => x.order_vehicle_id === v.id) : [], main = i.service_id ?? own.find((x) => x.kind !== "addon")?.service_id ?? want.service_id ?? items.find((x) => x.kind !== "addon")?.service_id, extra = own.filter((x) => x.kind === "addon").map((x) => ({ service_id: x.service_id as string, qty: x.qty as number }));
    return { id: v?.id, vehicle_id: v?.vehicle_id, vehicle_category_id: i.category_id ?? v?.vehicle_category_id ?? kinds[k] ?? before[0]?.vehicle_category_id, label: v?.label, items: main ? [{ service_id: main, qty: 1 }, ...(extra.length || n > 1 || own.length ? extra : (want.addon_ids ?? []).map((service_id) => ({ service_id, qty: 1 })))] : [] };
  });
  const snapBefore = { vehicle_count: o.vehicle_count, total_minor: o.total_minor }; await updateOrder(c, id, o.version, { vehicles }); const now = await getOrder(c, id);
  await evidence(c, {}, { action: "details", rule: "one_tap", basis: "corrected", confidence: 100, order_id: id, extracted: { ...i }, before: snapBefore, after: { vehicle_count: now.vehicle_count, total_minor: now.total_minor }, result: "applied" }).run();
  return now.status === "draft" && now.eta_status === "confirmed" ? confirmBooking(c, id, now.eta_at) : { status: now.status };
}
/** Sells the plans asked for on the website and holds the first wash. Each plan belongs to one car, so the customer's car gets a record. */
export async function openPlans(c: Ctx, id: string) {
  const o = await getOrder(c, id), cars = await all(c.env, "SELECT * FROM order_vehicles WHERE order_id=? AND requested_plan_id IS NOT NULL AND subscription_id IS NULL AND status<>'skipped' ORDER BY position", id); if (!cars.length) throw conflict("nothing_to_do");
  for (const v of cars) {
    let car = v.vehicle_id as string | null;
    if (!car) { car = uid("veh"); await batch(c.env, [insert(c.env, "vehicles", { id: car, customer_id: o.customer_id, category_id: v.vehicle_category_id }), st(c.env, "UPDATE order_vehicles SET vehicle_id=? WHERE id=?", car, v.id), v.position === 1 && st(c.env, "UPDATE orders SET vehicle_id=? WHERE id=?", car, id)]); }
    const ready = await one(c.env, "SELECT s.id FROM subscriptions s JOIN subscription_vehicles x ON x.subscription_id=s.id WHERE x.vehicle_id=? AND s.plan_id=? AND s.status IN ('pending','active') AND s.credits_used+s.credits_reserved<s.credits_total LIMIT 1", car, v.requested_plan_id); // a repeated tap finds the plan it opened
    await reserveCredit(c, id, ready?.id ?? (await createSubscription(c, { customer_id: o.customer_id, plan_id: v.requested_plan_id, vehicle_ids: [car] })), v.id);
  }
  await settleExceptions(c, id, ["subscription_problem"]).run();
}
export async function decideException(c: Ctx, id: string, action: "accept" | "dismiss") {
  const x = await one(c.env, "SELECT * FROM order_exceptions WHERE id=?", id); if (!x) throw notFound(); if (x.status !== "open") return { status: x.status };
  let out: Row = {};
  if (action === "accept" && x.order_id) {
    if (x.kind === "eta_change") out = await confirmTime(c, x.order_id, (JSON.parse(x.detail) as { to: number }).to);
    else if (x.kind === "cancel_request") await transition(c, x.order_id, "cancelled", { reason: "customer_request" });
    else throw new ApiError(422, "open_booking_to_decide");
    if (out.blocked) return { status: "open", ...out };
  }
  const status = action === "accept" ? "resolved" : "dismissed";
  await batch(c.env, [st(c.env, "UPDATE order_exceptions SET status=?,resolved_at=?,resolved_by=? WHERE id=? AND status='open'", status, c.now, c.actor.id, id), audit(c, `exception.${action}`, "order", x.order_id, { kind: x.kind })]);
  return { ...out, status };
}
