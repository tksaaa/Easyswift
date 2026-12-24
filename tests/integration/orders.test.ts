import { beforeAll, describe, expect, it } from "vitest";
import { assigned, client, complete, count, ok, order, rows, signIn, slot, world, type World } from "./helpers";

let w: World;
beforeAll(async () => { w = await world(); });

describe("order lifecycle", () => {
  it("prices by vehicle type, never adds a travel fee by itself and starts as a draft", async () => {
    const o = ok(await w.owner.get(`/orders/${await order(w)}`));
    expect(o).toMatchObject({ status: "draft", payment_status: "unpaid", subtotal_minor: 7000, travel_fee_minor: 0, travel_fee_set: 0, total_minor: 7000, coverage: "inside", zone_id: w.zone, location_status: "unverified" });
    expect(o.ref).toMatch(/^ES-\d{6}$/); expect(o.items).toHaveLength(1); expect(o.services_en).toBe(o.items[0].name_en); expect(o.history).toHaveLength(1);
  });
  it("runs the whole lifecycle and keeps an append-only history", async () => {
    const id = await assigned(w, { scheduled_start: slot(8) }); await complete(w, id);
    const o = ok(await w.owner.get(`/orders/${id}`));
    expect(o.status).toBe("completed"); expect(o.history.map((h: { to_status: string }) => h.to_status)).toEqual(["draft", "confirmed", "scheduled", "assigned", "on_the_way", "arrived", "washing", "quality_check", "completed"]);
    for (const k of ["departed_at", "arrived_at", "started_at", "washed_at", "completed_at"]) expect(o[k]).toBeGreaterThan(0);
    await expect(rows("UPDATE order_status_history SET to_status='draft' WHERE order_id=?", id)).rejects.toThrow(/append_only/); await expect(rows("DELETE FROM order_status_history WHERE order_id=?", id)).rejects.toThrow(/append_only/);
    expect(await count("SELECT COUNT(*) n FROM resource_slots WHERE order_id=?", id)).toBe(0);
  });
  it("refuses skipped steps, changes to finished orders and stale edits", async () => {
    const id = await order(w), v = ok(await w.owner.get(`/orders/${id}`)).version;
    expect((await w.owner.post(`/orders/${id}/status`, { to: "completed" })).body.error).toBe("invalid_transition");
    ok(await w.owner.patch(`/orders/${id}`, { version: v, customer_notes: "first" })); const stale = await w.owner.patch(`/orders/${id}`, { version: v, customer_notes: "second" });
    expect([stale.status, stale.body.error]).toEqual([409, "stale_record"]); expect(ok(await w.owner.get(`/orders/${id}`)).customer_notes).toBe("first");
    const done = await assigned(w, { scheduled_start: slot(12) }); await complete(w, done);
    expect((await w.owner.post(`/orders/${done}/status`, { to: "cancelled", reason: "x" })).status).toBe(409); expect((await w.owner.patch(`/orders/${done}`, { version: ok(await w.owner.get(`/orders/${done}`)).version, discount_minor: 100 })).body.error).toBe("order_locked");
  });
  it("cancelling needs a reason, frees the calendar and can be reopened only with an audited override", async () => {
    const id = await assigned(w, { scheduled_start: slot(14) });
    expect((await w.owner.post(`/orders/${id}/status`, { to: "cancelled" })).body.error).toBe("reason_required"); ok(await w.owner.post(`/orders/${id}/status`, { to: "cancelled", reason: "Customer travelled" })); expect(await count("SELECT COUNT(*) n FROM resource_slots WHERE order_id=?", id)).toBe(0);
    const support = await signIn("customer_support"); expect((await support.post(`/orders/${id}/status`, { to: "draft", override: true, reason: "x" })).status).toBe(409);
    ok(await w.owner.post(`/orders/${id}/status`, { to: "draft", override: true, reason: "Customer called back" })); const o = ok(await w.owner.get(`/orders/${id}`));
    expect(o).toMatchObject({ status: "draft", scheduled_start: null, team_id: null }); expect(o.history.at(-1)).toMatchObject({ override: 1, reason: "Customer called back" });
  });
  it("creates one order for a repeated submission and flags a second booking at the same time", async () => {
    const key = crypto.randomUUID(), b = { customer_id: w.customer, vehicle_id: w.vehicle, items: [{ service_id: w.service, qty: 1 }], scheduled_start: slot(9, 3) };
    const [a, z] = await Promise.all([w.owner.post("/orders", b, key), w.owner.post("/orders", b, key)]); const c = await w.owner.post("/orders", b, key);
    expect(new Set([a, z, c].filter((r) => r.status === 200).map((r) => r.body.id)).size).toBe(1); expect(await count("SELECT COUNT(*) n FROM orders WHERE idempotency_key=?", key)).toBe(1);
    expect((await w.owner.post("/orders", b)).body.error).toBe("duplicate_order");
  });
  it("charges the published prices by car type", async () => {
    const quote = async (cat: string | null, ...ids: string[]) => w.owner.post("/orders/quote", { vehicle_category_id: cat, items: ids.map((service_id) => ({ service_id, qty: 1 })) }), total = async (cat: string, ...ids: string[]) => JSON.stringify(ok(await quote(cat, ...ids)));
    expect(await total("vcat_sedan", "svc_full", "svc_engine", "svc_tyres")).toContain("7000"); expect(await total("vcat_suv", "svc_gold", "svc_underbody")).toContain("25000"); const r = await quote(null, "svc_exterior"); expect(r.status).toBeGreaterThanOrEqual(400); expect(r.text).toContain("price_missing");
  });
  it("keeps the price an order was sold at when the catalogue changes", async () => {
    const id = await order(w); ok(await w.owner.post("/records/service_prices", { service_id: w.service, vehicle_category_id: w.suv, price_minor: 9900, effective_from: "2021-01-01" }));
    const o = ok(await w.owner.get(`/orders/${id}`)); expect(o.items[0].unit_minor).toBe(7000); ok(await w.owner.patch(`/orders/${id}`, { version: o.version, discount_minor: 500 }));
    expect(ok(await w.owner.get(`/orders/${id}`))).toMatchObject({ subtotal_minor: 7000, discount_minor: 500, total_minor: 6500 }); expect(ok(await w.owner.get(`/orders/${await order(w)}`)).subtotal_minor).toBe(9900);
  });
});

describe("scheduling", () => {
  it("never double-books a person, even through a team or at the same instant", async () => {
    const at = slot(16, 2); await assigned(w, { scheduled_start: at }); const mk = async () => { const id = await order(w, { scheduled_start: at + 15 * 60_000 }); ok(await w.owner.post(`/orders/${id}/status`, { to: "confirmed" })); return id; };
    const viaPerson = await w.owner.post(`/orders/${await mk()}/assign`, { employee_id: w.employee }); expect([viaPerson.status, viaPerson.body.error]).toEqual([409, "booking_conflict"]);
    const [a, b] = [await mk(), await mk()], r = await Promise.all([a, b].map((id) => w.owner.post(`/orders/${id}/assign`, { employee_id: w.employee2 }))); expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
  });
  it("blocks closed days, late hours, leave and full teams unless overridden with permission", async () => {
    const day = new Date(slot(12, 5) + 4 * 3600_000).toISOString().slice(0, 10); ok(await w.owner.post("/records/closures", { name: "Holiday", date_from: day, date_to: day }));
    const id = await order(w, { scheduled_start: null }); ok(await w.owner.post(`/orders/${id}/status`, { to: "confirmed" }));
    expect((await w.owner.post(`/orders/${id}/schedule`, { start: slot(12, 5) })).body.detail.problems).toContain("closed_day"); expect((await w.owner.post(`/orders/${id}/schedule`, { start: slot(23, 1) })).body.detail.problems).toContain("outside_hours");
    const support = await signIn("customer_support"); expect((await support.post(`/orders/${id}/schedule`, { start: slot(12, 5), force: true })).status).toBe(409); ok(await w.owner.post(`/orders/${id}/schedule`, { start: slot(12, 5), force: true }));
    const off = new Date(slot(12, 6) + 4 * 3600_000).toISOString().slice(0, 10); ok(await w.owner.post("/records/employee_availability", { employee_id: w.employee2, date_from: off, date_to: off }));
    const o2 = await order(w, { scheduled_start: slot(12, 6) }); ok(await w.owner.post(`/orders/${o2}/status`, { to: "confirmed" })); expect((await w.owner.post(`/orders/${o2}/assign`, { employee_id: w.employee2 })).body.detail.problems).toContain("employee_unavailable");
    expect((await w.owner.post(`/orders/${o2}/schedule`, { start: Date.now() - 86400_000 })).body.error).toBe("schedule_in_past");
  });
  it("moves the calendar when an assigned order is rescheduled", async () => {
    const id = await assigned(w, { scheduled_start: slot(18, 7) }); ok(await w.owner.post(`/orders/${id}/schedule`, { start: slot(19, 7) })); const s = await rows("SELECT MIN(slot) a FROM resource_slots WHERE order_id=?", id);
    expect(s[0]!.a).toBe(slot(19, 7) / 900_000); await assigned(w, { scheduled_start: slot(17, 7, 30) });
  });
  it("suggests a nearby crew with room and applies it only after confirmation", async () => {
    const at = slot(10, 9), day = new Date(at + 4 * 3600_000).toISOString().slice(0, 10), a = await order(w, { scheduled_start: at }), b = await order(w, { scheduled_start: at + 2 * 3600_000, lat: 24.23, lng: 55.76 });
    for (const id of [a, b]) { ok(await w.owner.post(`/orders/${id}/status`, { to: "confirmed" })); ok(await w.owner.post(`/orders/${id}/schedule`, { start: id === a ? at : at + 2 * 3600_000 })); }
    const r = ok(await w.owner.get(`/dispatch?day=${day}`)); expect(r.orders).toHaveLength(2); expect(r.orders[0].options[0]).toMatchObject({ kind: "team", id: w.team }); expect(r.batches[0].ids).toEqual([a, b]); expect(ok(await w.owner.get(`/orders/${a}`)).status).toBe("scheduled");
    const res = ok(await w.owner.post("/dispatch/assign", { source: "batch", items: [a, b].map((order_id) => ({ order_id, team_id: w.team })) })).results; expect(res.map((x: { ok: boolean }) => x.ok)).toEqual([true, true]);
    const o = ok(await w.owner.get(`/orders/${b}`)); expect(o.travel_distance_m).toBeGreaterThan(500); expect(o.travel_estimated).toBe(1);
    const c = ok(await w.owner.get(`/routes/compare?day=${day}&team_id=${w.team}`)); expect(c.options[0].approximate).toBe(true); const plan = ok(await w.owner.post("/routes", { day, team_id: w.team, order_ids: [a, b] })).id; expect(ok(await w.owner.get(`/routes?day=${day}`)).rows.find((p: { id: string }) => p.id === plan).stops).toHaveLength(2);
  });
});

it("requires a session for every order endpoint", async () => { for (const p of ["/orders", "/orders/x", "/orders/export.csv", "/orders/map"]) expect((await client().get(p)).status).toBe(401); });
it("filters, searches, pages and exports", async () => {
  const all = ok(await w.owner.get("/orders?limit=2&sort=created_at&dir=desc")); expect(all.rows).toHaveLength(2); expect(all.total).toBeGreaterThan(5); expect(ok(await w.owner.get(`/orders?q=${all.rows[0].ref}`)).total).toBe(1);
  expect(ok(await w.owner.get("/orders?status=completed")).rows.every((o: { status: string }) => o.status === "completed")).toBe(true); expect(ok(await w.owner.get("/orders?q=%25")).total).toBe(0);
  expect((await w.owner.get("/orders/export.csv")).text.split("\r\n")[0]).toContain("ref,status"); const points = ok(await w.owner.get("/orders/map")).rows;
  expect(points.length).toBeGreaterThan(3);
  const first = ok(await w.owner.get("/orders/map?map_limit=2")), second = ok(await w.owner.get("/orders/map?map_limit=2&map_offset=2"));
  expect(first.more).toBe(true);
  expect([...first.rows, ...second.rows]).toEqual(points.slice(0, 4));
  expect((await w.owner.get("/orders/map?map_offset=-1")).status).toBe(422);
   expect(ok(await w.owner.get("/orders/counts")).completed).toBeGreaterThan(0);
});
