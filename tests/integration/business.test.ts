import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addDays, dayOf } from "@easyswift/shared/time";
import { writeXlsx } from "@easyswift/shared/xlsx";
import { nightly } from "../../apps/worker/src/services/jobs";
import { client, complete, count, ctxFor, ok, order, raw, rows, signIn, slot, SQUARE, sys, world, type World } from "./helpers";

/** The rules the owner decided on 24 Dec 2026, tested against the defaults the migrations install. The boundary here is a made-up square. */
let w: World, sedan2: string, suv2: string;
const INSIDE = { lat: 24.22, lng: 55.75 }, OUTSIDE = { lat: 24.06, lng: 55.2 }, FAR = { lat: 24.45, lng: 54.4 }; // the last one is in Abu Dhabi city
const boundary = (geometry: object | null) => w.owner.patch("/geo/zones/zone_al_amrah", { geometry, approved: geometry ? 1 : 0 });
const car = async (x: object = {}) => ok(await w.owner.post("/records/vehicles", { customer_id: w.customer, make: "Nissan", category_id: w.sedan, ...x })).id as string;
const visit = (cars: (string | null)[], o: object = {}) => order(w, { vehicle_id: undefined, items: undefined, vehicles: cars.map((v) => ({ vehicle_id: v, items: [{ service_id: w.service, qty: 1 }] })), ...INSIDE, scheduled_start: slot(14), ...o });
const to = (id: string, s: string, o: object = {}) => w.owner.post(`/orders/${id}/status`, { to: s, ...o }), get = async (id: string) => ok(await w.owner.get(`/orders/${id}`));
const book = async (id: string, start: number) => { ok(await to(id, "confirmed")); ok(await w.owner.post(`/orders/${id}/schedule`, { start })); ok(await w.owner.post(`/orders/${id}/assign`, { team_id: w.team })); };
beforeAll(async () => {
  w = await world(); ok(await w.owner.put("/settings", { open_time: "12:00", close_time: "00:00", vat_enabled: true, prices_include_vat: true, vat_bp: 500 }));
  ok(await w.owner.post("/geo/zones", { code: "TWIDE", name_en: "Corridor test", name_ar: "ممر تجريبي", geometry: SQUARE(55.1, 24.02, 55.59, 24.36), active: 1 })); sedan2 = await car(); suv2 = await car({ category_id: w.suv });
});
beforeEach(async () => { ok(await boundary(SQUARE(55.6, 24.1, 55.9, 24.35))); });

describe("minimum cars per visit", () => {
  it("lets one car be booked inside the approved boundary", async () => { const id = await visit([w.vehicle]); ok(await to(id, "confirmed")); expect(await get(id)).toMatchObject({ area_status: "inside", required_vehicles: 1, status: "confirmed" }); });
  it("blocks one and two cars outside it, on the server, and accepts three", async () => {
    for (const cars of [[w.vehicle], [w.vehicle, sedan2]]) { const id = await visit(cars, OUTSIDE), r = await to(id, "confirmed"); expect([r.status, r.body.error]).toEqual([409, "below_minimum_vehicles"]); expect(r.body.detail).toMatchObject({ required: 3, cars: cars.length }); expect(r.body.detail.explanation_ar).toContain("سيارات"); expect((await get(id)).status).toBe("draft"); }
    const id = await visit([w.vehicle, sedan2, suv2], OUTSIDE); ok(await to(id, "confirmed")); expect(await get(id)).toMatchObject({ area_status: "outside", required_vehicles: 3, vehicle_count: 3 });
  });
  it("never guesses an area: without an approved boundary a small visit waits for a manager", async () => {
    ok(await boundary(null)); const id = await visit([w.vehicle]); expect((await get(id)).area_status).toBe("review"); expect((await to(id, "confirmed")).body.error).toBe("area_review_required");
    const d = await signIn("dispatcher"); expect((await d.post(`/orders/${id}/area`, { value: "inside", reason: "looks close" })).status).toBe(403);
    ok(await w.owner.post(`/orders/${id}/area`, { value: "inside", reason: "Checked on the map by the owner" })); ok(await to(id, "confirmed")); expect(await count("SELECT COUNT(*) n FROM order_rule_decisions WHERE order_id=? AND kind='review'", id)).toBe(1);
    const none = await visit([w.vehicle], { lat: null, lng: null }); expect((await to(none, "confirmed")).body.error).toBe("area_review_required");
  });
  it("sends a place beyond coverage to a manager even with three cars", async () => { const id = await visit([w.vehicle, sedan2, suv2], FAR); expect((await get(id)).area_status).toBe("out_of_coverage"); expect((await to(id, "confirmed")).body.error).toBe("area_review_required"); });
  it("allows an exception only from a permitted person, with a reason that can never be removed", async () => {
    const id = await visit([w.vehicle], OUTSIDE), d = await signIn("dispatcher"); expect((await d.post(`/orders/${id}/exception`, { reason: "regular customer" })).status).toBe(403); expect((await w.owner.post(`/orders/${id}/exception`, { reason: "" })).status).toBe(422);
    ok(await w.owner.post(`/orders/${id}/exception`, { reason: "Regular customer, on the way" })); ok(await to(id, "confirmed")); expect((await get(id)).rule_exception).toBe(1);
    await expect(rows("DELETE FROM order_rule_decisions WHERE order_id=?", id)).rejects.toThrow(/append_only/); expect(await count("SELECT COUNT(*) n FROM audit_logs WHERE entity_id=? AND action='order.area_exception'", id)).toBe(1);
  });
  it("keeps the rule a booking was confirmed under when the rule changes, and does not let it shrink", async () => {
    const id = await visit([w.vehicle, sedan2, suv2], OUTSIDE); ok(await to(id, "confirmed")); ok(await w.owner.patch("/records/geo_rules/rule_al_amrah", { min_outside: 4 })); expect(await get(id)).toMatchObject({ status: "confirmed", required_vehicles: 3 });
    const o = await get(id), keep = o.vehicles.slice(0, 2).map((v: { id: string }) => ({ id: v.id })); expect((await w.owner.patch(`/orders/${id}`, { version: o.version, vehicles: keep })).body.error).toBe("below_minimum_vehicles");
    expect((await to(await visit([w.vehicle, sedan2, suv2], OUTSIDE), "confirmed")).body.error).toBe("below_minimum_vehicles"); ok(await w.owner.patch("/records/geo_rules/rule_al_amrah", { min_outside: 3 }));
  });
});

describe("cars, time and money", () => {
  it("gives every car its own type, price and time: three cars take 120 minutes at 40 each", async () => {
    const std = ok(await w.owner.post("/records/services", { name_en: "Standard", name_ar: "قياسي", duration_min: 0, material_cost_minor: 0 })).id; ok(await w.owner.post("/records/service_prices", { service_id: std, price_minor: 10500, effective_from: "2020-01-01" })); ok(await w.owner.post("/records/service_prices", { service_id: std, vehicle_category_id: w.suv, price_minor: 21000, effective_from: "2020-01-01" }));
    const id = await order(w, { items: undefined, vehicle_id: undefined, vehicles: [w.vehicle, sedan2, suv2].map((v) => ({ vehicle_id: v, items: [{ service_id: std, qty: 1 }] })), scheduled_start: slot(13, 6) }), o = await get(id);
    expect(o.vehicles.map((v: { duration_min: number; subtotal_minor: number }) => [v.duration_min, v.subtotal_minor])).toEqual([[40, 21000], [40, 10500], [40, 21000]]); expect((o.scheduled_end - o.scheduled_start) / 60_000).toBe(120);
    expect(o).toMatchObject({ subtotal_minor: 52500, total_minor: 52500, tax_minor: 2500 }); // 525 paid = 500 + 25 VAT
    expect((await w.owner.post("/orders", { customer_id: w.customer, vehicles: [{ vehicle_id: sedan2, items: [] }, { vehicle_id: sedan2, items: [] }] })).body.error).toBe("vehicle_twice");
  });
  it("splits an inclusive price exactly: 105 is 100 and 5", async () => { const s = ok(await w.owner.post("/records/services", { name_en: "Exact", name_ar: "دقيق", duration_min: 0, material_cost_minor: 0 })).id; ok(await w.owner.post("/records/service_prices", { service_id: s, price_minor: 10500, effective_from: "2020-01-01" })); const o = await get(await order(w, { items: [{ service_id: s, qty: 1 }], scheduled_start: slot(13, 7) })); expect(o).toMatchObject({ total_minor: 10500, tax_minor: 500 }); });
  it("ends a day at midnight and refuses work after it", async () => {
    const id = await visit([w.vehicle], { scheduled_start: slot(23, 8) }); ok(await to(id, "confirmed")); expect((await w.owner.post(`/orders/${id}/schedule`, { start: slot(23, 8, 30) })).body.detail.problems).toContain("outside_hours"); ok(await w.owner.post(`/orders/${id}/schedule`, { start: slot(23, 8, 15) })); expect((await w.owner.post(`/orders/${id}/schedule`, { start: slot(11, 8) })).body.detail.problems).toContain("outside_hours");
    ok(await w.owner.post("/records/work_breaks", { name: "Dinner", start_time: "18:00", end_time: "18:30" })); expect((await w.owner.post(`/orders/${id}/schedule`, { start: slot(18, 8) })).body.detail.problems).toContain("during_break"); await rows("DELETE FROM work_breaks");
  });
  it("counts cars, not bookings, against the day's capacity", async () => {
    ok(await w.owner.patch(`/records/teams/${w.team}`, { daily_capacity: 3 })); const a = await visit([w.vehicle, sedan2], { scheduled_start: slot(13, 9) }), b = await visit([w.vehicle, sedan2], { scheduled_start: slot(18, 9) }); await book(a, slot(13, 9)); ok(await to(b, "confirmed")); ok(await w.owner.post(`/orders/${b}/schedule`, { start: slot(18, 9) }));
    expect((await w.owner.post(`/orders/${b}/assign`, { team_id: w.team })).body.detail.problems).toContain("team_capacity_full"); const cap = ok(await w.owner.get(`/capacity?day=${dayOf(slot(13, 9))}`)); expect(cap.teams.find((t: { id: string }) => t.id === w.team)).toMatchObject({ cars: 2, theoretical: 18, realistic: 3 }); expect(cap.unassigned).toBe(2); ok(await w.owner.patch(`/records/teams/${w.team}`, { daily_capacity: 18 }));
  });
  it("stops two teams from taking the same service vehicle at once", async () => {
    const van = ok(await w.owner.post("/records/fleet_vehicles", { name_en: "Van", name_ar: "فان", status: "active" })).id, t2 = ok(await w.owner.post("/records/teams", { name: "Second", daily_capacity: 9, fleet_vehicle_id: van })).id; ok(await w.owner.patch(`/records/teams/${w.team}`, { fleet_vehicle_id: van }));
    const a = await visit([w.vehicle], { scheduled_start: slot(15, 10) }), b = await visit([sedan2], { scheduled_start: slot(15, 10) }); await book(a, slot(15, 10)); ok(await to(b, "confirmed")); ok(await w.owner.post(`/orders/${b}/schedule`, { start: slot(15, 10) })); expect((await w.owner.post(`/orders/${b}/assign`, { team_id: t2 })).status).toBe(409);
    ok(await w.owner.patch(`/records/fleet_vehicles/${van}`, { status: "maintenance" })); expect((await w.owner.post(`/orders/${b}/assign`, { team_id: t2 })).body.detail.problems).toContain("fleet_vehicle_unavailable"); ok(await w.owner.patch(`/records/fleet_vehicles/${van}`, { status: "active" }));
    const perf = ok(await w.owner.get("/fleet/performance?preset=last30")).rows; expect(perf.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining(["fleet_1", van]));
  });
  it("walks each car through the visit and takes a missing one off the bill", async () => {
    const id = await visit([w.vehicle, sedan2, suv2], { ...OUTSIDE, scheduled_start: slot(14, 11) }); await book(id, slot(14, 11)); for (const s of ["on_the_way", "arrived", "washing"]) ok(await to(id, s)); const v = (await get(id)).vehicles, step = (c: string, s: string) => w.owner.post(`/orders/${id}/vehicles/${c}`, { to: s });
    expect((await step(v[1].id, "washing")).body.error).toBe("vehicle_in_progress"); ok(await step(v[0].id, "done")); ok(await step(v[0].id, "done")); ok(await step(v[1].id, "done")); expect((await to(id, "quality_check")).body.error).toBe("vehicles_unfinished"); const before = (await get(id)).total_minor;
    const d = await signIn("dispatcher"); expect((await d.post(`/orders/${id}/vehicles/${v[2].id}/skip`, { reason: "Car not there" })).body.error).toBe("below_minimum_vehicles"); ok(await w.owner.post(`/orders/${id}/vehicles/${v[2].id}/skip`, { reason: "Car not there" })); const o = await get(id); expect(o).toMatchObject({ vehicle_count: 2, total_minor: before - v[2].subtotal_minor, rule_exception: 1 });
    ok(await to(id, "quality_check")); ok(await to(id, "completed")); const k = ok(await w.owner.get(`/analytics/overview?preset=custom&from=${dayOf(Date.now())}&to=${dayOf(slot(14, 11))}`)).current; expect(k.cars_washed).toBeGreaterThanOrEqual(2); expect(k.vat_minor).toBeGreaterThan(0);
  });
});

describe("travel fee", () => {
  it("is never automatic, needs its own permission, a reason and a chosen VAT treatment, and is kept in a history", async () => {
    const id = await visit([w.vehicle], { scheduled_start: slot(16, 12) }), put = (c: typeof w.owner, amount_minor: number, reason = "Long distance") => c.put(`/orders/${id}/travel-fee`, { amount_minor, reason }); expect(await get(id)).toMatchObject({ travel_fee_minor: 0, travel_fee_set: 0 });
    expect((await put(w.owner, 2100)).body.error).toBe("travel_vat_unset"); ok(await w.owner.put("/settings", { travel_fee_vat: "included" })); expect((await put(await signIn("dispatcher"), 2100)).status).toBe(403); expect((await put(w.owner, 2100, "")).status).toBe(422);
    const before = await get(id); ok(await put(w.owner, 2100)); const o = await get(id); expect(o.total_minor - before.total_minor).toBe(2100); expect(o.tax_minor - before.tax_minor).toBe(100); expect(o.travel_fee_set).toBe(1); ok(await put(await signIn("operations_manager"), 0, "Waived")); expect((await get(id)).total_minor).toBe(before.total_minor);
    expect((await get(id)).travel_fees).toHaveLength(2); await expect(rows("UPDATE travel_fee_decisions SET to_minor=1 WHERE order_id=?", id)).rejects.toThrow(/append_only/); const tip = ok(await w.owner.get(`/orders/${id}/travel-fee`)); expect(tip.suggested_minor).toBeNull(); expect(tip.missing).toContain("fuel"); expect((await get(id)).travel_fee_minor).toBe(0);
  });
});

describe("subscriptions", () => {
  let plan: string; const sell = async (vehicle: string) => ok(await w.owner.post("/subscriptions", { customer_id: w.customer, plan_id: plan, vehicle_ids: [vehicle] })).id as string, sub = async (id: string) => ok(await w.owner.get(`/subscriptions/${id}`)), hold = (o: string, s: string, order_vehicle_id?: string) => w.owner.post(`/orders/${o}/credit`, { subscription_id: s, order_vehicle_id });
  beforeAll(async () => { plan = ok(await w.owner.post("/records/subscription_plans", { name_en: "Four", name_ar: "أربع", credits: 4, price_minor: 21000, valid_days: 30, max_vehicles: 1 })).id; });
  it("waits, reserves, starts with the first completed wash and counts down only then", async () => {
    const id = await sell(w.vehicle); expect(await sub(id)).toMatchObject({ status: "pending", expires_on: "", credits_used: 0 }); const a = await visit([w.vehicle], { scheduled_start: slot(12, 13) }); ok(await hold(a, id)); expect(await sub(id)).toMatchObject({ status: "pending", credits_reserved: 1, credits_used: 0 }); expect((await get(a)).total_minor).toBe(0); expect((await hold(a, id)).body.error).toBe("credit_already_used");
    expect((await hold(await visit([sedan2]), id)).body.error).toBe("subscription_wrong_vehicle"); await book(a, slot(12, 13)); await complete(w, a); const t = dayOf(Date.now()); expect(await sub(id)).toMatchObject({ status: "active", starts_on: t, expires_on: addDays(t, 29), credits_used: 1, credits_reserved: 0, activated_by_order_id: a });
    const late = await visit([w.vehicle], { scheduled_start: slot(12, 35) }); expect((await hold(late, id)).body.error).toBe("subscription_expired_by_then"); const b = await visit([w.vehicle], { scheduled_start: slot(12, 14) }); ok(await hold(b, id)); expect((await w.owner.post(`/subscriptions/${id}/cancel`, { reason: "asked to stop" })).body.error).toBe("subscription_has_bookings");
    ok(await to(b, "cancelled", { reason: "Customer travelled" })); expect(await sub(id)).toMatchObject({ credits_used: 1, credits_reserved: 0 }); expect(await count("SELECT COUNT(*) n FROM subscription_usage WHERE subscription_id=?", id)).toBe(1);
  });
  it("covers only its own car in a visit with several, and does not lift the three-car rule", async () => {
    const id = await sell(suv2), one = await visit([suv2], { ...OUTSIDE, scheduled_start: slot(12, 15) }); ok(await hold(one, id)); expect((await to(one, "confirmed")).body.error).toBe("below_minimum_vehicles"); ok(await to(one, "cancelled", { reason: "Too few cars" })); const o = await visit([w.vehicle, sedan2, suv2], { ...OUTSIDE, scheduled_start: slot(12, 16) }), full = (await get(o)).total_minor; ok(await hold(o, id)); const x = await get(o); expect(x.total_minor).toBe(full - 7000); expect(x.vehicles.filter((v: { subscription_id: string | null }) => v.subscription_id)).toHaveLength(1);
    ok(await w.owner.del(`/orders/${o}/credit/${x.vehicles[2].id}`)); expect((await get(o)).total_minor).toBe(full);
  });
  it("never lets simultaneous bookings take more washes than were sold", async () => {
    const id = await sell(sedan2), list = await Promise.all(Array.from({ length: 6 }, (_, k) => visit([sedan2], { scheduled_start: slot(12, 17 + k) }))), r = await Promise.all(list.map((o) => hold(o, id))); expect(r.filter((x) => x.status === 200).length).toBeLessThanOrEqual(4); for (const o of list) await hold(o, id); expect(await sub(id)).toMatchObject({ credits_reserved: 4, credits_used: 0 }); await expect(rows("UPDATE subscriptions SET credits_used=credits_used+1 WHERE id=?", id)).rejects.toThrow(/no_credits_left/);
  });
  it("ends after its days without carrying washes over", async () => { const id = await sell(w.vehicle), a = await visit([w.vehicle], { scheduled_start: slot(20, 13) }); ok(await hold(a, id)); await book(a, slot(20, 13)); await complete(w, a); await nightly(sys(Date.now() + 31 * 86400_000)); w.owner = await signIn("owner"); // a month later the old session has ended
    expect((await sub(id)).status).toBe("expired"); const n = ok(await w.owner.post(`/subscriptions/${id}/renew`)).id; expect(await sub(n)).toMatchObject({ status: "pending", credits_total: 4, credits_used: 0 }); });
});

describe("old records from Excel", () => {
  it("reads a workbook with Arabic titles, twice, without a duplicate", async () => {
    const file = writeXlsx([{ name: "العملاء", rows: [["قائمة العملاء"], ["الاسم", "رقم الجوال"], ["عميل تجريبي", "0501239001"], ["عميل آخر", "0501239002"]] }]), up = async () => { const r = await raw("/api/imports/read", { method: "POST", headers: { cookie: w.owner.cookie, "x-requested-with": "easyswift", origin: "http://localhost:8787" }, body: file as BodyInit }); return r.json() as Promise<{ sheets: { name: string; csv: string; head: string[]; mapping: Record<string, Record<string, string>> }[] }>; };
    const s = (await up()).sheets[0]!; expect(s.name).toBe("العملاء"); expect(s.head).toEqual(["الاسم", "رقم الجوال"]); expect(s.mapping.customers).toEqual({ name: "الاسم", phone: "رقم الجوال" }); const body = { kind: "customers", csv: s.csv, mapping: s.mapping.customers }; expect(ok(await w.owner.post("/imports/preview", body))).toMatchObject({ total: 2, valid: 2 }); expect(ok(await w.owner.post("/imports", body)).inserted).toBe(2); expect(ok(await w.owner.post("/imports", body))).toMatchObject({ inserted: 0, skipped: 2 });
    expect((await raw("/api/imports/read", { method: "POST", headers: { cookie: w.owner.cookie, "x-requested-with": "easyswift", origin: "http://localhost:8787" }, body: "not a workbook" })).status).toBe(422); expect((await client().post("/imports/read")).status).toBe(401);
  });
  it("brings in a running subscription with the washes already used", async () => {
    await rows("UPDATE vehicles SET plate='A 777' WHERE id=?", w.vehicle); const phone = (await rows("SELECT phone FROM customers WHERE id=?", w.customer))[0]!.phone, csv = `external_ref,customer_phone,vehicle,plan,starts_on,used,paid\nOLDSUB-1,${phone},A 777,Four,${dayOf(Date.now() - 5 * 86400_000)},2,210`; expect(ok(await w.owner.post("/imports", { kind: "subscriptions", csv }))).toMatchObject({ inserted: 1, failed: 0 }); expect(ok(await w.owner.post("/imports", { kind: "subscriptions", csv })).inserted).toBe(0);
    const before = await rows("SELECT id FROM subscriptions WHERE import_key IS NOT NULL");
    const denied = csv.replace("used,paid", "used,paid,method").replace("OLDSUB-1", "OLDSUB-2") + ",card";
    ok(await w.owner.put("/settings", { payment_methods: ["cash"] }));
    expect(ok(await w.owner.post("/imports", { kind: "subscriptions", csv: denied }))).toMatchObject({ inserted: 0, failed: 1, errors: [{ errors: ["payment_method_disabled"] }] });
    expect(await rows("SELECT id FROM subscriptions WHERE import_key IS NOT NULL")).toEqual(before);
    ok(await w.owner.put("/settings", { payment_methods: ["cash", "card", "bank_transfer"] }));
    expect((await rows("SELECT status,credits_used,opening_used,credits_total FROM subscriptions WHERE import_key IS NOT NULL"))[0]).toEqual({ status: "active", credits_used: 2, opening_used: 2, credits_total: 4 }); expect(ok(await w.owner.get("/finance/integrity")).subscriptions).toEqual([]);
  });
});
it("shows a person without the right role none of the new controls' data", async () => { const e = await signIn("employee", w.employee); for (const p of ["/capacity?day=2026-12-24", "/fleet/performance", "/records/geo_rules", "/records/fleet_vehicles"]) expect((await e.get(p)).status).toBe(403); expect((await ctxFor(w.owner)).actor.permissions.size).toBeGreaterThan(10); });
