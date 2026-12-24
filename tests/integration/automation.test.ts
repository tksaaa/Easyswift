import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sign } from "../../apps/worker/src/adapters/whatsapp";
import { liveStream } from "../../apps/worker/src/routes/ops";
import { processWebhook } from "../../apps/worker/src/services/whatsapp";
import { DAY } from "@easyswift/shared/time";
import { count, E, ok, raw, rows, signIn, slot, SQUARE, sys, world, type Client, type World } from "./helpers";

/* The acceptance scenarios of the WhatsApp-first directive. Every message here is synthetic and enters through the signed webhook. */
const NOON = slot(12); let w: World;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON }); w = await world();
  await E.DB.prepare("UPDATE teams SET active=0 WHERE id<>?").bind(w.team).run();
  ok(await w.owner.patch(`/records/teams/${w.team}`, { daily_capacity: 100 })); ok(await w.owner.put("/settings", { vat_enabled: true, vat_bp: 500, prices_include_vat: true, whatsapp_phone: "+971500000000" }));
  ok(await w.owner.post("/geo/zones", { code: "CORR", name_en: "Corridor", name_ar: "الممر", geometry: SQUARE(55.05, 23.95, 55.59, 24.4), active: 1 })); // a made-up square, not the real corridor
  ok(await w.owner.put("/flags/subscriptions", { enabled: true }));
});
/** One team works in this suite, so each test starts with an empty timetable. */
beforeEach(async () => { await E.DB.prepare("DELETE FROM resource_slots").run(); await E.DB.prepare("UPDATE orders SET status='cancelled' WHERE status NOT IN ('completed','cancelled')").run(); vi.setSystemTime(NOON); });
afterAll(async () => { vi.useRealTimers(); await new Promise((r) => setTimeout(r, 1500)); }); // the local queue delivers in its own time; let it finish before the runtime stops
const INSIDE = { latitude: 24.22, longitude: 55.75 }, OUTSIDE = { latitude: 24.06, longitude: 55.2 };
/** Documents are written by the real local queue a moment later. */
const documents = async (order: string, n: number) => { for (let i = 0; i < 60; i++) { if ((await count("SELECT COUNT(*) n FROM invoices WHERE order_id=?", order)) >= n && !(await count("SELECT COUNT(*) n FROM background_jobs WHERE kind='documents' AND status='pending'"))) break; await new Promise((r) => setTimeout(r, 100)); } return (await rows("SELECT kind FROM invoices WHERE order_id=? ORDER BY kind", order)).map((x) => x.kind); };
const phone = () => "97150" + String(1000000 + Math.floor(Math.random() * 8999999));
const text = (body: string) => ({ type: "text", text: { body } }), pin = (location: object) => ({ type: "location", location });
type Msg = Record<string, unknown>;
const envelope = (field: string, value: object) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ field, value: { metadata: { phone_number_id: "100" }, ...value } }] }] });
async function deliverRaw(body: object) { const s = JSON.stringify(body), r = await raw("/api/webhooks/whatsapp", { method: "POST", body: s, headers: { "x-hub-signature-256": await sign("test-app-secret", s) } }); expect(r.status).toBe(200); await r.text(); for (const e of await rows("SELECT id FROM webhook_events WHERE status IN ('pending','failed') ORDER BY received_at,rowid")) await processWebhook(E, e.id); }
const stamp = () => { vi.setSystemTime(Date.now() + 60_000); return String(Math.floor(Date.now() / 1000)); };
const inbound = (p: string, m: object): object => envelope("messages", { contacts: [{ wa_id: p, profile: { name: "Synthetic Person" } }], messages: [{ id: "wamid." + crypto.randomUUID(), from: p, timestamp: stamp(), ...m }] });
const outbound = (p: string, m: object): object => envelope("smb_message_echoes", { message_echoes: [{ id: "wamid." + crypto.randomUUID(), from: "971500000000", to: p, timestamp: stamp(), ...m }] });
const customer = (p: string, m: Msg | string) => deliverRaw(inbound(p, typeof m === "string" ? text(m) : m)), staff = (p: string, body: string) => deliverRaw(outbound(p, text(body)));
const orders = (p: string) => rows("SELECT o.* FROM orders o JOIN customers c ON c.id=o.customer_id WHERE c.phone=? ORDER BY o.created_at,o.rowid", "+" + p);
const only = async (p: string) => { const o = await orders(p); expect(o).toHaveLength(1); return o[0]!; };
const board = async (q = "") => ok(await w.owner.get("/ops/board" + q)), card = async (id: string, c: Client = w.owner) => (ok(await c.get("/ops/board")).rows as Msg[]).find((x) => x.id === id) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- response shape
const kinds = async (order: string) => (await rows("SELECT kind FROM order_exceptions WHERE order_id=? AND status='open' ORDER BY kind", order)).map((x) => x.kind);
/** A confirmed visit inside Al Amrah, agreed in the conversation. */
async function agreed(ask = "السلام عليكم، ابي غسيل خارجي وداخلي لسيارتين صالون") { const p = phone(); await customer(p, ask); await customer(p, pin(INSIDE)); await staff(p, "بنكون عندك بعد ساعتين"); await customer(p, "تمام"); return p; }

describe("conversation to booking", () => {
  it("A: two cars and a location become one open booking without any manual entry", async () => {
    const p = phone(); await customer(p, "السلام عليكم، ابي غسيل خارجي وداخلي لسيارتين صالون"); await customer(p, pin(INSIDE));
    const o = await only(p), c = await card(o.id);
    expect(o).toMatchObject({ vehicle_count: 2, status: "draft", lat: 24.22, total_minor: 9000 }); expect(c).toMatchObject({ stage: "open", customer_phone: "+" + p, lat: 24.22, lng: 55.75 }); expect(c.cars).toEqual([expect.objectContaining({ n: 2 })]);
    expect(await count("SELECT COUNT(*) n FROM customers WHERE phone=?", "+" + p)).toBe(1);
  });
  it("A: a customer without a profile name is shown by phone, never by an invented name", async () => {
    const p = phone(); await deliverRaw(envelope("messages", { messages: [{ id: "wamid." + crypto.randomUUID(), from: p, timestamp: stamp(), ...text("ابي غسيل خارجي للسيارة صالون") }] })); expect((await card((await only(p)).id)).customer_name).toBeNull();
  });
  it("B: an arrival time from staff waits for the customer, then schedules the visit", async () => {
    const p = phone(); await customer(p, "ابي غسيل خارجي وداخلي لسيارتين صالون"); await customer(p, pin(INSIDE)); await staff(p, "بنكون عندك بعد ساعتين"); const sent = Math.floor(Date.now() / 1000) * 1000;
    let o = await only(p); expect(o).toMatchObject({ eta_at: sent + 2 * 3600_000, eta_by: "staff", eta_status: "proposed", status: "draft" }); expect((await card(o.id)).issues).toContain("unconfirmed_time");
    await customer(p, "تمام"); o = await only(p);
    expect(o).toMatchObject({ eta_status: "confirmed", eta_confirmed_by: "customer", scheduled_start: sent + 2 * 3600_000, status: "assigned", team_id: w.team });
    const e = await rows("SELECT * FROM automation_events WHERE order_id=? AND action='eta'", o.id); expect(e).toHaveLength(1); expect(e[0]).toMatchObject({ basis: "estimated", result: "applied" }); expect((await rows("SELECT body FROM messages WHERE id=?", e[0]!.message_id))[0]!.body).toContain("ساعتين");
  });
  it("B: a later, different time never moves an agreed appointment by itself", async () => {
    const p = await agreed(), before = await only(p); await staff(p, "بنكون عندك بعد 5 ساعات"); const o = await only(p);
    expect(o.scheduled_start).toBe(before.scheduled_start); expect(await kinds(o.id)).toEqual(["eta_change"]);
    const x = (await rows("SELECT id FROM order_exceptions WHERE order_id=?", o.id))[0]!; ok(await w.owner.post(`/ops/exceptions/${x.id}`, { action: "accept" })); expect((await only(p)).scheduled_start).toBeGreaterThan(before.scheduled_start + 2 * 3600_000); expect(await kinds(o.id)).toEqual([]);
  });
  it("J: without a location the booking is visible, flagged and has no marker until one arrives", async () => {
    const p = phone(); await customer(p, "ابي غسيل خارجي لسيارة صالون"); const o = await only(p); let c = await card(o.id); expect(c).toMatchObject({ stage: "open", lat: null, lng: null }); expect(c.issues).toContain("missing_location");
    await customer(p, pin(INSIDE)); c = await card(o.id); expect(c.lat).toBe(24.22); expect(c.issues).not.toContain("missing_location");
  });
  it("L: one car outside Al Amrah is stopped by the minimum until someone authorised allows it", async () => {
    const p = phone(); await customer(p, "ابي غسيل خارجي لسيارة صالون"); await customer(p, pin(OUTSIDE)); await staff(p, "بنكون عندك بعد ساعتين"); await customer(p, "تمام"); const o = await only(p);
    expect(o.status).toBe("draft"); expect(await card(o.id)).toMatchObject({ area_status: "outside", required_vehicles: 3 }); expect((await card(o.id)).issues).toContain("below_minimum");
    const limited = await signIn("customer_support"); expect((await limited.post(`/orders/${o.id}/exception`, { reason: "VIP visit" })).status).toBe(403);
    ok(await w.owner.post(`/orders/${o.id}/exception`, { reason: "Agreed with the owner" })); expect(ok(await w.owner.post(`/ops/orders/${o.id}/confirm`, {})).blocked).toBeUndefined(); expect((await only(p)).status).toBe("assigned");
  });
});

describe("washing and money", () => {
  it("C and D: started, finished and paid move the booking, record the money once and issue the documents", async () => {
    const p = await agreed(), before = (await board()).summary.revenue_minor; await staff(p, "بدأنا الغسيل"); let o = await only(p); expect(o.status).toBe("washing"); expect(o.started_at).toBeTruthy(); expect((await card(o.id)).stage).toBe("washing");
    await staff(p, "خلصنا الغسيل واستلمنا 90 كاش"); o = await only(p); expect(o).toMatchObject({ status: "completed", paid_minor: 9000, payment_status: "paid" }); expect((await card(o.id)).stage).toBe("completed");
    expect(await rows("SELECT amount_minor,method FROM payments WHERE order_id=?", o.id)).toEqual([{ amount_minor: 9000, method: "cash" }]); expect((await board()).summary.revenue_minor - before).toBe(9000);
    expect(await documents(o.id, 2)).toEqual(["invoice", "receipt"]); expect(o.tax_minor).toBe(429); // 5% inside 90, not on top
  });
  it("D: washed but unpaid stays in Washing with the payment pending", async () => {
    const p = await agreed(); await staff(p, "بدأنا الغسيل"); await staff(p, "خلصنا الغسيل"); const o = await only(p); expect(o.status).toBe("quality_check"); expect(await card(o.id)).toMatchObject({ stage: "washing", washed: true, due_minor: 9000 }); expect(await count("SELECT COUNT(*) n FROM invoices WHERE order_id=?", o.id)).toBe(0);
    const key = crypto.randomUUID(); expect(ok(await w.owner.post(`/ops/orders/${o.id}/payment`, { method: "bank_transfer" }, key)).status).toBe("completed"); ok(await w.owner.post(`/ops/orders/${o.id}/payment`, { method: "bank_transfer" }, key)); expect((await w.owner.post(`/ops/orders/${o.id}/payment`, { method: "cash" })).body.error).toBe("already_paid"); expect(await count("SELECT COUNT(*) n FROM payments WHERE order_id=?", o.id)).toBe(1);
  });
  it("D: an amount that differs from the quote is a question, not a payment", async () => {
    const p = await agreed(); await staff(p, "بدأنا الغسيل"); await staff(p, "خلصنا الغسيل واستلمنا 50 كاش"); const o = await only(p); expect(o.paid_minor).toBe(0); expect(o.status).toBe("quality_check"); expect(await kinds(o.id)).toEqual(["amount_mismatch"]);
    ok(await w.owner.post(`/ops/orders/${o.id}/payment`, { amount_minor: 5000, method: "cash" })); expect(await card(o.id)).toMatchObject({ stage: "washing", payment_status: "partial", due_minor: 4000 }); expect(ok(await w.owner.post(`/ops/orders/${o.id}/payment`, { method: "cash" })).status).toBe("completed"); expect(await kinds(o.id)).toEqual([]);
  });
  it("E: the same event delivered again changes nothing", async () => {
    const p = phone(), first = inbound(p, text("ابي غسيل خارجي وداخلي لسيارتين صالون")); await deliverRaw(first); await deliverRaw(first); await customer(p, pin(INSIDE)); await staff(p, "بنكون عندك بعد ساعتين"); await customer(p, "تمام"); await staff(p, "بدأنا الغسيل");
    const done = outbound(p, text("خلصنا الغسيل واستلمنا 90 كاش")); await deliverRaw(done); await deliverRaw(done);
    const id = ((done as { entry: { changes: { value: { message_echoes: { id: string }[] } }[] }[] }).entry[0]!.changes[0]!.value.message_echoes[0]!).id; await E.DB.prepare("UPDATE webhook_events SET status='pending' WHERE event_key=?").bind("echo:" + id).run(); await customer(phone(), "hi"); // processed again from the start, as after a crash
    const o = await only(p); expect(await count("SELECT COUNT(*) n FROM payments WHERE order_id=?", o.id)).toBe(1); expect(await documents(o.id, 2)).toEqual(["invoice", "receipt"]); expect(await count("SELECT COUNT(*) n FROM customers WHERE phone=?", "+" + p)).toBe(1); expect(await kinds(o.id)).toEqual([]);
  });
  it("K: a promise or a claim from the customer is never a payment", async () => {
    const p = await agreed(); await staff(p, "بدأنا الغسيل"); await staff(p, "خلصنا الغسيل"); await customer(p, "بدفع لك بعدين"); let o = await only(p); expect(o.paid_minor).toBe(0); expect(await kinds(o.id)).toEqual([]);
    await customer(p, "حولت المبلغ"); o = await only(p); expect(o).toMatchObject({ paid_minor: 0, status: "quality_check" }); expect(await kinds(o.id)).toEqual(["payment_claim"]); expect(await count("SELECT COUNT(*) n FROM payments WHERE order_id=?", o.id)).toBe(0); expect(await count("SELECT COUNT(*) n FROM invoices WHERE order_id=?", o.id)).toBe(0);
  });
  it("the crew finishes a visit with three taps, and only on its own orders", async () => {
    const p = await agreed(), o = await only(p), mine = await signIn("employee", w.employee), other = await signIn("employee", w.employee2);
    expect((await other.post(`/team/orders/${o.id}/start`)).status).toBeGreaterThanOrEqual(403); expect(ok(await mine.post(`/team/orders/${o.id}/start`)).status).toBe("washing"); expect(ok(await mine.post(`/team/orders/${o.id}/finish`)).status).toBe("quality_check"); ok(await mine.post(`/team/orders/${o.id}/payment`, { amount_minor: 9000, method: "cash" })); expect((await only(p)).status).toBe("completed");
  });
  it("dragging a booking to Completed cannot skip the payment", async () => {
    const o = await only(await agreed()); expect(ok(await w.owner.post(`/ops/orders/${o.id}/finish`)).status).toBe("quality_check"); expect((await card(o.id)).stage).toBe("washing"); expect((await w.owner.post(`/ops/orders/${o.id}/payment`, { method: "cash", amount_minor: 90001 })).body.error).toBe("overpayment");
  });
  it("one booking of several is never guessed, and a withdrawn message is raised", async () => {
    const p = await agreed(); await customer(p, "ابي حجز ثاني غسيل خارجي لسيارة صالون باجر الساعة 5 العصر"); const list = await orders(p); expect(list).toHaveLength(2);
    const eta = outbound(p, text("بنكون عندك بعد ساعة")); await deliverRaw(eta); const e = await rows("SELECT order_id FROM automation_events WHERE action='eta' AND result='applied' AND order_id=?", list[1]!.id); expect(e).toHaveLength(1); // the agreed visit is untouched
    const id = (eta as { entry: { changes: { value: { message_echoes: { id: string }[] } }[] }[] }).entry[0]!.changes[0]!.value.message_echoes[0]!.id; await deliverRaw(outbound(p, { type: "revoke", revoke: { original_message_id: id } })); expect(await kinds(list[1]!.id)).toContain("message_withdrawn");
  });
});

describe("website orders", () => {
  const basket = (b: object) => w.owner.post("/public/basket", { language: "ar", ...b }), full = { service_id: "svc_full", category_id: "vcat_sedan", qty: 1, addons: [{ service_id: "svc_tyres", qty: 1 }] };
  it("F: prices come from the catalogue and the message holds the whole request", async () => {
    const r = ok(await basket({ lines: [{ ...full, price: 1 }] })); expect(r.total_minor).toBe(5500); expect(r.ref).toMatch(/^ES-[A-Z0-9]{5}$/); expect(r.url).toContain("https://wa.me/971500000000?text=");
    for (const s of [r.ref, "صالون", "عدد السيارات: 1", "55 درهم", "شامل ضريبة", "التنقل", "أقرب موعد"]) expect(r.message).toContain(s);
    expect((await basket({ lines: [{ ...full, service_id: "svc_tyres" }] })).body.error).toBe("service_not_found"); expect((await basket({ lines: [{ ...full, addons: [{ service_id: "svc_tyres", qty: 2 }] }] })).status).toBe(422); expect((await basket({ lines: [] })).status).toBe(422);
  });
  it("I: a basket that is never sent creates nothing", async () => {
    const before = await count("SELECT (SELECT COUNT(*) FROM orders)+(SELECT COUNT(*) FROM customers)+(SELECT COUNT(*) FROM payments) n"); ok(await basket({ lines: [full] })); expect(await count("SELECT (SELECT COUNT(*) FROM orders)+(SELECT COUNT(*) FROM customers)+(SELECT COUNT(*) FROM payments) n")).toBe(before);
  });
  it("G and H: three different cars arrive as one booking, once, for the person who sent it", async () => {
    const r = ok(await basket({ lines: [full, { service_id: "svc_exterior", category_id: "vcat_suv", qty: 1, addons: [] }, { service_id: "svc_gold", category_id: "vcat_suv", qty: 1, addons: [{ service_id: "svc_engine", qty: 1 }] }] })); expect(r.total_minor).toBe(5500 + 3500 + 24500);
    const p = phone(); await customer(p, r.message); await customer(p, r.message); const o = await only(p); expect(o).toMatchObject({ vehicle_count: 3, source: "website", intent_ref: r.ref, total_minor: 33500 });
    expect((await rows("SELECT v.position,i.service_id FROM order_vehicles v JOIN order_items i ON i.order_vehicle_id=v.id WHERE v.order_id=? ORDER BY v.position,i.kind='addon'", o.id)).map((x) => `${x.position}:${x.service_id}`)).toEqual(["1:svc_full", "1:svc_tyres", "2:svc_exterior", "3:svc_gold", "3:svc_engine"]);
    expect((await card(o.id)).issues).toContain("missing_location"); expect(await kinds(o.id)).toEqual([]);
    const thief = phone(); await customer(thief, r.message); expect(await orders(thief)).toHaveLength(0); expect(await count("SELECT COUNT(*) n FROM order_exceptions WHERE kind='reference_reused'")).toBe(1);
  });
  it("H: an edited message, a changed price and an unknown reference are flagged", async () => {
    const r = ok(await basket({ lines: [full] })), p = phone(); await customer(p, r.message.replace("55 درهم", "20 درهم")); const o = await only(p); expect(o.total_minor).toBe(5500); expect(await kinds(o.id)).toEqual(["message_edited"]);
    const q = phone(); await customer(q, "السلام عليكم رقم الطلب: ES-ZZZZZ"); expect(await count("SELECT COUNT(*) n FROM order_exceptions x JOIN conversations v ON v.id=x.conversation_id WHERE x.kind='reference_unknown' AND v.phone=?", "+" + q)).toBe(1);
  });
  it("keeps first-wash extras separate from the subscription and charges only the chosen quantity", async () => {
    const plan = { plan_id: "plan_month_suv", qty: 1 };
    const add = (qty: number, service_id = "svc_engine") => basket({ plans: [{ ...plan, addons: [{ service_id, qty }] }] });
    expect((await add(2)).status).toBe(422);
    expect((await add(1, "svc_full")).body.error).toBe("service_not_found");
    const r = ok(await add(1));
    expect(r.total_minor).toBe(19500);
    expect(r.message).toContain("تنظيف المحرك × 1");
    const p = phone(); await customer(p, r.message); await customer(p, pin(INSIDE));
    const o = await only(p);
    expect(await kinds(o.id)).not.toContain("price_changed");
    ok(await w.owner.post(`/ops/orders/${o.id}/plans`));
    expect(await card(o.id)).toMatchObject({ subscription: "covered", total_minor: 1500, plan_due_minor: 18000 });
  });
  it("N: a plan bought on the website is opened, paid once and used once", async () => {
    const r = ok(await basket({ plans: [{ plan_id: "plan_month_sedan", qty: 1 }] })); expect(r.total_minor).toBe(15000); const p = phone(); await customer(p, r.message); await customer(p, pin(INSIDE)); const o = await only(p); expect((await card(o.id)).subscription).toBe("requested");
    ok(await w.owner.post(`/ops/orders/${o.id}/plans`)); expect((await w.owner.post(`/ops/orders/${o.id}/plans`)).body.error).toBe("nothing_to_do"); expect(await card(o.id)).toMatchObject({ subscription: "covered", total_minor: 0, plan_due_minor: 15000 });
    await staff(p, "بنكون عندك بعد ساعتين"); await customer(p, "تمام"); await staff(p, "بدأنا الغسيل"); await staff(p, "خلصنا الغسيل"); expect(await card(o.id)).toMatchObject({ stage: "washing", washed: true });
    expect(ok(await w.owner.post(`/ops/orders/${o.id}/payment`, { method: "cash" })).status).toBe("completed"); expect(await rows("SELECT amount_minor,order_id FROM payments WHERE subscription_id IS NOT NULL AND customer_id=?", o.customer_id)).toEqual([{ amount_minor: 15000, order_id: null }]);
    const s = async () => (await rows("SELECT credits_used,credits_reserved,status FROM subscriptions WHERE customer_id=?", o.customer_id))[0]; expect(await s()).toEqual({ credits_used: 1, credits_reserved: 0, status: "active" }); await staff(p, "خلصنا الغسيل"); ok(await w.owner.post(`/ops/orders/${o.id}/finish`)); expect(await s()).toEqual({ credits_used: 1, credits_reserved: 0, status: "active" }); expect((await card(o.id)).stage).toBe("completed");
  });
});

describe("live updates, history and contacts", () => {
  it("M: two open sessions are both told about a new event", async () => {
    const second = await signIn("operations_manager"), dec = new TextDecoder();
    const session = (await rows("SELECT id FROM sessions WHERE user_id=?", w.owner.userId))[0]!.id as string, open = () => liveStream(sys(), session, 40, 200).getReader(); // the same stream the endpoint returns; the browser test covers it over HTTP
    const next = async (x: ReadableStreamDefaultReader<Uint8Array>) => { for (;;) { const m = /data: (.+)/.exec(dec.decode((await x.read()).value)); if (m) return (JSON.parse(m[1]!) as { revision: number }).revision; } };
    const a = open(), b = open(), from = [await next(a), await next(b)]; const p = phone(); await customer(p, "ابي غسيل خارجي لسيارة صالون");
    const to = [await next(a), await next(b)]; expect(to[0]).toBeGreaterThan(from[0]!); expect(to[1]).toBeGreaterThan(from[1]!); await a.cancel(); await b.cancel(); await new Promise((r) => setTimeout(r, 100)); const id = (await only(p)).id; for (const c of [w.owner, second]) expect(await card(id, c)).toMatchObject({ stage: "open" });
    const no = await raw("/api/live"); expect(no.status).toBe(401); await no.text();
  });
  it("old chats are stored for reading and create nothing; the address book adds nobody", async () => {
    const p = phone(), at = String(Math.floor((Date.now() - 40 * DAY) / 1000)); await deliverRaw(envelope("history", { history: [{ metadata: { phase: 0, chunk_order: 1, progress: 100 }, threads: [{ id: p, messages: [{ id: "h1" + p, from: p, timestamp: at, ...text("ابي غسيل خارجي لسيارتين") }, { id: "h2" + p, from: "971500000000", timestamp: at, ...text("استلمنا 90 كاش") }] }] }] }));
    expect(await orders(p)).toHaveLength(0); expect((await rows("SELECT direction FROM messages m JOIN conversations v ON v.id=m.conversation_id WHERE v.phone=? ORDER BY m.provider_id", "+" + p)).map((x) => x.direction)).toEqual(["in", "out"]);
    const stranger = phone(), contact = (n: string, full_name: string) => envelope("smb_app_state_sync", { state_sync: [{ type: "contact", action: "add", contact: { full_name, phone_number: n }, metadata: { timestamp: at } }] }); await deliverRaw(contact(stranger, "Private Contact")); await deliverRaw(contact(p, "Synthetic Saved"));
    expect(await count("SELECT COUNT(*) n FROM customers WHERE phone=?", "+" + stranger)).toBe(0); expect((await rows("SELECT name FROM customers WHERE phone=?", "+" + p))[0]!.name).toBe("Synthetic Saved");
  });
  it("evidence is append-only, the engine sends nothing and the crew cannot open the board", async () => {
    await agreed();
    await expect(E.DB.prepare("UPDATE automation_events SET result='x'").run()).rejects.toThrow(/append_only/); expect(await count("SELECT COUNT(*) n FROM messages WHERE direction='out' AND (idempotency_key IS NOT NULL OR status='queued')")).toBe(0);
    const crew = await signIn("employee", w.employee); expect((await crew.get("/ops/board")).status).toBe(403); expect((await crew.get("/ops/exceptions")).status).toBe(403);
  });
});
