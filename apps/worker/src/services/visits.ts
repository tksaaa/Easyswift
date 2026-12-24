import { fuelCostMinor, type Geometry } from "@easyswift/shared/geo";
import { washMinutes, visitMinutes, type TravelVat } from "@easyswift/shared/orders";
import { areaStatus, requiredCars, ruleBlock, type AreaStatus, type GeoRule } from "@easyswift/shared/rules";
import { dayOf } from "@easyswift/shared/time";
import { all, audit, bad, can, conflict, guard, guarded, insert, one, st, uid, update, ApiError, type Ctx, type Row } from "../lib";
import { syncStatus } from "./finance";
import { getOrder, orderMoney, priceItems, type ItemInput } from "./orders";
import { getSettings, type Settings } from "./settings";

/* ── Cars in a visit ── */
export interface CarInput { id?: string; vehicle_id?: string | null; vehicle_category_id?: string | null; label?: string | null; items?: ItemInput[] }
export interface Car { row: Row; items: Row[]; kept: boolean }
export const MAX_CARS = 20;
export const carsOf = (c: Ctx, order: string) => all(c.env, "SELECT * FROM order_vehicles WHERE order_id=? ORDER BY position,rowid", order);
export const activeCars = (cars: Row[]) => cars.filter((x) => x.status !== "skipped");
export const visitTime = (cars: { duration_min: number }[], s: Settings) => visitMinutes(cars.length ? cars.map((x) => x.duration_min) : [s.standard_wash_min], { prep_min: s.prep_min, parallel: s.parallel_vehicles });

/** Prices each car on its own category. A car that did not change keeps the price it was sold at. */
export async function buildCars(c: Ctx, customer: string, list: CarInput[], day: string, s: Settings, before: { row: Row; items: Row[] }[] = []): Promise<Car[]> {
  if (list.length > MAX_CARS) throw bad("too_many_vehicles", { max: MAX_CARS });
  const ids = list.map((x) => x.vehicle_id).filter(Boolean); if (new Set(ids).size !== ids.length) throw bad("vehicle_twice");
  const out: Car[] = [];
  for (const [n, x] of list.entries()) {
    const old = x.id ? before.find((b) => b.row.id === x.id) : undefined; if (x.id && !old) throw bad("vehicle_not_in_order");
    let category = x.vehicle_category_id === undefined ? (old?.row.vehicle_category_id ?? null) : x.vehicle_category_id;
    const vehicle_id = x.vehicle_id === undefined ? (old?.row.vehicle_id ?? null) : x.vehicle_id;
    if (vehicle_id) { const v = await one(c.env, "SELECT category_id FROM vehicles WHERE id=? AND customer_id=?", vehicle_id, customer); if (!v) throw bad("vehicle_not_owned"); category = v.category_id ?? category; }
    const same = !!old && old.row.vehicle_category_id === category && (x.items === undefined || sameItems(x.items, old.items));
    if (old?.row.subscription_id && (!same || vehicle_id !== old.row.vehicle_id)) throw conflict("subscription_applied");
    const items = same ? old!.items : await priceItems(c, x.items ?? old?.items.map((i) => ({ service_id: i.service_id, qty: i.qty })) ?? [], category, day);
    const id = old?.row.id ?? uid("ovh");
    out.push({ kept: !!old, items, row: { ...(old?.row ?? { id, status: "pending", covered_minor: 0, subscription_value_minor: 0, subscription_id: null }), position: n + 1, vehicle_id, vehicle_category_id: category, label: x.label === undefined ? (old?.row.label ?? null) : x.label, duration_min: washMinutes(items as { kind: string; qty: number; duration_min: number }[], s.standard_wash_min), subtotal_minor: items.reduce((a, i) => a + i.total_minor, 0) } });
  }
  return out;
}
const sameItems = (a: ItemInput[], b: Row[]) => { const k = (l: { service_id: string; qty: number }[]) => l.map((x) => `${x.service_id}:${x.qty}`).sort().join(); return k(a) === k(b as { service_id: string; qty: number }[]); };
const itemRow = (c: Ctx, order: string, car: string, x: Row) => insert(c.env, "order_items", { id: uid("itm"), order_id: order, order_vehicle_id: car, service_id: x.service_id, kind: x.kind, name_en: x.name_en, name_ar: x.name_ar, qty: x.qty, unit_minor: x.unit_minor, total_minor: x.total_minor, duration_min: x.duration_min, taxable: x.taxable, material_cost_minor: x.material_cost_minor });
export const insertCars = (c: Ctx, order: string, cars: Car[]) => cars.flatMap((x) => [insert(c.env, "order_vehicles", { created_at: c.now, order_id: order, ...x.row }), ...x.items.map((i) => itemRow(c, order, x.row.id, i))]);
export function replaceCars(c: Ctx, order: string, before: Row[], cars: Car[]) {
  const keep = new Set(cars.filter((x) => x.kept).map((x) => x.row.id)), gone = before.filter((b) => !keep.has(b.id));
  if (gone.some((b) => b.subscription_id)) throw conflict("subscription_applied");
  return [st(c.env, "DELETE FROM order_items WHERE order_id=?", order), ...gone.map((b) => st(c.env, "DELETE FROM order_vehicles WHERE id=?", b.id)),
    ...cars.flatMap((x) => { const { id, order_id: _o, created_at: _c, ...rest } = x.row; return [x.kept ? update(c.env, "order_vehicles", id, rest) : insert(c.env, "order_vehicles", { created_at: c.now, order_id: order, ...x.row }), ...x.items.map((i) => itemRow(c, order, id, i))]; })];
}

/* ── Minimum cars per visit ── */
export const ruleOn = (c: Ctx, day: string) => one<Row & GeoRule>(c.env, "SELECT * FROM geo_rules WHERE active=1 AND effective_from<=?1 AND (effective_to IS NULL OR effective_to>=?1) ORDER BY effective_from DESC,created_at DESC LIMIT 1", day);
export async function classify(c: Ctx, rule: Row | null, loc: { lat: number | null; lng: number | null; coverage: "unknown" | "inside" | "outside" }): Promise<AreaStatus> {
  if (!rule) return loc.lat == null ? "review" : loc.coverage === "outside" ? "out_of_coverage" : loc.coverage === "inside" ? "outside" : "review";
  const z = await one(c.env, "SELECT geometry,approved FROM zones WHERE id=? AND deleted_at IS NULL", rule.zone_id);
  return areaStatus(loc.lat == null ? null : { lat: loc.lat, lng: loc.lng! }, z ? { geometry: z.geometry ? (JSON.parse(z.geometry) as Geometry) : null, approved: z.approved } : null, loc.coverage);
}
export async function ruleFields(c: Ctx, day: string, loc: { lat: number | null; lng: number | null; coverage: "unknown" | "inside" | "outside" }) {
  const rule = await ruleOn(c, day), area_status = await classify(c, rule, loc);
  return { rule, fields: { rule_id: rule?.id ?? null, area_status, required_vehicles: requiredCars({ status: area_status, rule }) } };
}
/** Throws when the visit may not be confirmed. The answer carries the text staff can read to the customer. */
export function assertRule(rule: Row | null, o: { area_status: AreaStatus; area_reviewed: number; rule_exception: number; vehicle_count: number }) {
  const b = ruleBlock({ status: o.area_status, reviewed: !!o.area_reviewed, exception: !!o.rule_exception, cars: o.vehicle_count, rule: rule as GeoRule | null });
  if (b) throw conflict(b, { required: requiredCars({ status: o.area_status, rule: rule as GeoRule | null }), cars: o.vehicle_count, area: o.area_status, explanation_en: rule?.explanation_en, explanation_ar: rule?.explanation_ar });
}
const OPEN = ["draft", "pending_confirmation", "confirmed", "scheduled", "assigned"];
/** A manager states where the visit is, or allows it with fewer cars. Both need a reason and stay on record. */
export async function decideRule(c: Ctx, id: string, d: { kind: "review"; value: "inside" | "outside" | "out_of_coverage"; reason: string } | { kind: "exception"; value: "allow" | "withdraw"; reason: string }) {
  if (!can(c, "orders.override")) throw new ApiError(403, "forbidden");
  const o = await getOrder(c, id); if (!OPEN.includes(o.status)) throw conflict("order_locked");
  const rule = o.rule_id ? await one<Row & GeoRule>(c.env, "SELECT * FROM geo_rules WHERE id=?", o.rule_id) : await ruleOn(c, dayOf(o.scheduled_start ?? c.now));
  if (d.kind === "exception" && d.value === "allow" && rule && !rule.allow_exceptions) throw conflict("exceptions_disabled");
  if (d.kind === "exception" && d.value === "withdraw" && !["draft", "pending_confirmation"].includes(o.status)) throw conflict("order_locked");
  const set: Row = d.kind === "review" ? { area_status: d.value, area_reviewed: 1, rule_id: rule?.id ?? null, required_vehicles: requiredCars({ status: d.value, rule }) } : { rule_exception: d.value === "allow" ? 1 : 0 };
  if (d.kind === "review" && !["draft", "pending_confirmation"].includes(o.status)) assertRule(rule, { ...(o as Parameters<typeof assertRule>[1]), ...set });
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=?", id, o.version)], [update(c.env, "orders", id, { ...set, version: o.version + 1, updated_at: c.now }),
    insert(c.env, "order_rule_decisions", { id: uid("ord"), at: c.now, order_id: id, kind: d.kind, value: d.value, rule_id: rule?.id ?? null, vehicle_count: o.vehicle_count, required_vehicles: (set.required_vehicles as number) ?? o.required_vehicles, reason: d.reason, actor_id: c.actor.id }), audit(c, `order.area_${d.kind}`, "order", id, { ref: o.ref, value: d.value, cars: o.vehicle_count, required: o.required_vehicles })]);
}

/* ── Travel fee: a person decides, the system only suggests ── */
export async function suggestTravelFee(c: Ctx, id: string) {
  const o = await getOrder(c, id), s = await getSettings(c.env), missing: string[] = [];
  const zone = o.zone_id ? await one(c.env, "SELECT travel_fee_minor FROM zones WHERE id=?", o.zone_id) : null;
  if (o.lat == null) missing.push("location"); if (o.travel_distance_m == null) missing.push("previous_stop"); if (!s.fuel_l_per_100km || !s.fuel_price_fils) missing.push("fuel"); if (!s.labour_cost_hour_minor) missing.push("labour");
  const fuel = o.travel_distance_m != null && s.fuel_l_per_100km && s.fuel_price_fils ? fuelCostMinor(o.travel_distance_m * 2, s.fuel_l_per_100km, s.fuel_price_fils) : null;
  const time = o.travel_duration_s != null && s.labour_cost_hour_minor ? Math.round((o.travel_duration_s * 2 * s.labour_cost_hour_minor) / 3600) : null;
  const cost = fuel == null && time == null ? null : (fuel ?? 0) + (time ?? 0), past = await one(c.env, "SELECT AVG(travel_fee_minor) v,COUNT(*) n FROM orders WHERE district_id=? AND travel_fee_set=1 AND status<>'cancelled' AND id<>?", o.district_id, id);
  return { suggested_minor: cost == null ? null : Math.ceil(cost / 500) * 500, fuel_minor: fuel, time_minor: time, distance_m: o.travel_distance_m, duration_s: o.travel_duration_s, estimated: !!o.travel_estimated, zone_reference_minor: zone?.travel_fee_minor || null, district_average_minor: past?.n ? Math.round(past.v) : null, district_samples: past?.n ?? 0, missing, vat: s.travel_fee_vat };
}
export async function setTravelFee(c: Ctx, id: string, i: { amount_minor: number; reason: string; version?: number }) {
  if (!can(c, "orders.travel_fee")) throw new ApiError(403, "forbidden");
  const o = await getOrder(c, id), s = await getSettings(c.env); if (["completed", "cancelled"].includes(o.status)) throw conflict("order_locked");
  if (i.amount_minor > 0 && s.vat_enabled && s.travel_fee_vat === "unset") throw conflict("travel_vat_unset");
  const treat: TravelVat = !o.vat_bp || s.travel_fee_vat === "unset" ? "none" : s.travel_fee_vat, tip = await suggestTravelFee(c, id);
  const money = await orderMoney(c, o, { travel_fee_minor: i.amount_minor, travel_vat: treat });
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=?", id, i.version ?? o.version)], [update(c.env, "orders", id, { ...money, travel_fee_set: 1, travel_vat: treat, version: o.version + 1, updated_at: c.now }), syncStatus(c, id),,
    insert(c.env, "travel_fee_decisions", { id: uid("tfd"), at: c.now, order_id: id, from_minor: o.travel_fee_minor, to_minor: i.amount_minor, suggested_minor: tip.suggested_minor, vat_treatment: treat, reason: i.reason, actor_id: c.actor.id }), audit(c, "order.travel_fee", "order", id, { ref: o.ref, from_minor: o.travel_fee_minor, to_minor: i.amount_minor })]);
}

/* ── Progress per car ── */
export async function moveCar(c: Ctx, order: string, car: string, to: "washing" | "done") {
  const o = await getOrder(c, order), v = await one(c.env, "SELECT * FROM order_vehicles WHERE id=? AND order_id=?", car, order); if (!v) throw bad("vehicle_not_in_order");
  if (v.status === to || (v.status === "done" && to === "washing")) return; // a repeated tap
  if (o.status !== "washing" || v.status === "skipped") throw conflict("order_locked");
  if (to === "washing" && (await one<{ n: number }>(c.env, "SELECT COUNT(*) n FROM order_vehicles WHERE order_id=? AND status='washing'", order))!.n >= (await getSettings(c.env)).parallel_vehicles) throw conflict("vehicle_in_progress");
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM order_vehicles WHERE id=? AND status=?", car, v.status)], [update(c.env, "order_vehicles", car, to === "done" ? { status: "done", started_at: v.started_at ?? c.now, finished_at: c.now, done_by: c.actor.id } : { status: "washing", started_at: c.now }), audit(c, `order.vehicle_${to}`, "order", order, { ref: o.ref, position: v.position })]);
}
/** The car was not there or the customer changed their mind on site. It leaves the bill, and its reserved wash goes back. */
export async function skipCar(c: Ctx, order: string, car: string, reason: string) {
  const o = await getOrder(c, order), cars = await carsOf(c, order), v = cars.find((x) => x.id === car); if (!v) throw bad("vehicle_not_in_order"); if (v.status === "skipped") return;
  if (["completed", "cancelled"].includes(o.status) || v.status === "done") throw conflict("order_locked");
  const left = activeCars(cars).filter((x) => x.id !== car); if (!left.length) throw conflict("last_vehicle");
  const below = !!o.rule_id && !o.rule_exception && left.length < o.required_vehicles; if (below && !can(c, "orders.override")) throw conflict("below_minimum_vehicles", { required: o.required_vehicles, cars: left.length });
  const { dropHold } = await import("./growth"), money = await orderMoney(c, o, { without: car });
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM orders WHERE id=? AND version=?", order, o.version)], [...(await dropHold(c, o, v)), st(c.env, "DELETE FROM order_items WHERE order_vehicle_id=?", car), update(c.env, "order_vehicles", car, { status: "skipped", skip_reason: reason, subtotal_minor: 0, covered_minor: 0, subscription_value_minor: 0, subscription_id: null }),
    update(c.env, "orders", order, { ...money, vehicle_count: left.length, ...(below ? { rule_exception: 1 } : {}), version: o.version + 1, updated_at: c.now }), syncStatus(c, order), below && insert(c.env, "order_rule_decisions", { id: uid("ord"), at: c.now, order_id: order, kind: "exception", value: "allow", rule_id: o.rule_id, vehicle_count: left.length, required_vehicles: o.required_vehicles, reason, actor_id: c.actor.id }),
    audit(c, "order.vehicle_skip", "order", order, { ref: o.ref, position: v.position })]);
}
