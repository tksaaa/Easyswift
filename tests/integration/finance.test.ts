import { beforeAll, describe, expect, it } from "vitest";
import { recordPayment, subscriptionPayment } from "../../apps/worker/src/services/finance";
import { assigned, complete, count, ctxFor, E, ok, order, rows, signIn, slot, world, type World } from "./helpers";
let w: World; beforeAll(async () => { w = await world(); });
const today = () => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
const confirmed = async (h: number, d = 1) => { const id = await order(w, { scheduled_start: slot(h, d) }); ok(await w.owner.post(`/orders/${id}/status`, { to: "confirmed" })); return id; };

describe("payments", () => {
  it("validates manual receipts before storing order payments or preparing subscription imports", async () => {
    const c = await ctxFor(w.owner), sub = { id: "test-sub", customer_id: "test-customer" };
    for (const amount of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, 100]) {
      const i = { amount_minor: amount, method: amount === 100 ? "online" : "cash" };
      const code = amount === 100 ? "payment_method_disabled" : "validation";
      await expect(recordPayment(c, { ...i, order_id: "test-order" }, crypto.randomUUID())).rejects.toMatchObject({ code });
      expect(() => subscriptionPayment(c, sub, i, "test-id", c.now, "test-key")).toThrow(expect.objectContaining({ code }));
    }
  });
  it("records a payment once however often it is submitted, and keeps payment status separate", async () => {
    const id = await confirmed(9), key = crypto.randomUUID(), b = { order_id: id, amount_minor: 3000, method: "cash" };
    const r = await Promise.all([1, 2, 3].map(() => w.owner.post("/payments", b, key))); expect(r.some((x) => x.status === 200)).toBe(true);
    expect((await w.owner.post("/payments", b, key)).body.duplicate).toBe(true);
    expect(await count("SELECT COUNT(*) n FROM payments WHERE order_id=?", id)).toBe(1);
    expect(ok(await w.owner.get(`/orders/${id}`))).toMatchObject({ status: "confirmed", payment_status: "partial", paid_minor: 3000 });
    expect((await w.owner.post("/payments", { ...b, amount_minor: 4000 }, key)).body.error).toBe("idempotency_mismatch");
  });
  it("refuses overpayment, over-refund and payment on drafts, leaving nothing behind", async () => {
    const id = await confirmed(10);
    expect((await w.owner.post("/payments", { order_id: id, amount_minor: 7001, method: "cash" })).body.error).toBe("overpayment");
    expect(await count("SELECT COUNT(*) n FROM payments WHERE order_id=?", id)).toBe(0); expect(await count("SELECT COUNT(*) n FROM batch_guards")).toBe(0);
    const pay = ok(await w.owner.post("/payments", { order_id: id, amount_minor: 7000, method: "card" })).id; expect(ok(await w.owner.get(`/orders/${id}`)).payment_status).toBe("paid");
    expect((await w.owner.post(`/payments/${pay}/refund`, { amount_minor: 7001, reason: "too much" })).body.error).toBe("refund_exceeds_payment");
    ok(await w.owner.post(`/payments/${pay}/refund`, { amount_minor: 2000, reason: "Late arrival" }));
    const race = await Promise.all([1, 2].map(() => w.owner.post(`/payments/${pay}/refund`, { amount_minor: 4000, reason: "race test" }))); expect(race.filter((x) => x.status === 200)).toHaveLength(1);
    ok(await w.owner.post(`/payments/${pay}/refund`, { amount_minor: 1000, reason: "Rest" }));
    expect(ok(await w.owner.get(`/orders/${id}`))).toMatchObject({ payment_status: "refunded", refunded_minor: 7000 });
    expect((await w.owner.post("/payments", { order_id: await order(w), amount_minor: 100, method: "cash" })).body.error).toBe("order_not_payable");
  });
  it("closes a day once and rejects later changes to it", async () => {
    const id = await confirmed(11), d = today(), e = ok(await w.owner.get(`/reconciliation/${d}`)).rows.find((r: { method: string }) => r.method === "bank_transfer");
    ok(await w.owner.post("/payments", { order_id: id, amount_minor: 1500, method: "bank_transfer" })); const close = (x: object) => w.owner.post(`/reconciliation/${d}`, { method: "bank_transfer", ...x });
    expect((await close({ counted_minor: e.expected + 1400 })).body.error).toBe("reason_required");
    expect(ok(await close({ counted_minor: e.expected + 1400, note: "1 AED bank fee" })).difference_minor).toBe(-100);
    const ref = ok(await w.owner.get(`/orders/${id}`)).ref;
    const imported = ok(await w.owner.post("/imports", { kind: "payments", csv: `order_ref,amount,method,date\n${ref},1,bank_transfer,${d}` }));
    expect(imported).toMatchObject({ inserted: 0, failed: 1, errors: [{ errors: ["day_closed"] }] });
    expect(ok(await w.owner.get(`/orders/${id}`)).paid_minor).toBe(1500);
    expect((await w.owner.post("/payments", { order_id: id, amount_minor: 100, method: "bank_transfer" })).body.error).toBe("day_closed"); expect((await close({ counted_minor: 0, note: "x" })).body.error).toBe("day_closed");
  });
});
it("voids expenses instead of deleting them and keeps the ledger equal to its sources", async () => {
  const e = ok(await w.owner.post("/expenses", { category_id: "exc_fuel", amount_minor: 12000, spent_on: today(), zone_id: w.zone })).id; ok(await w.owner.post("/expenses", { category_id: "exc_marketing", amount_minor: 5000, spent_on: today() }));
  ok(await w.owner.post(`/expenses/${e}/void`, { reason: "Entered twice" })); expect((await w.owner.post(`/expenses/${e}/void`, { reason: "again" })).body.error).toBe("already_voided");
  const i = ok(await w.owner.get("/finance/integrity")); expect(i.orders).toEqual([]); expect(i.ledger.ledger_minor).toBe(i.ledger.source_minor);
  await expect(rows("UPDATE financial_transactions SET amount_minor=0")).rejects.toThrow(/append_only/);
});
it("counts revenue on completion, without VAT, and matches the per-service and per-zone totals", async () => {
  ok(await w.owner.put("/settings", { vat_enabled: true, vat_bp: 500, prices_include_vat: false })); const id = await assigned(w, { scheduled_start: slot(12) }); ok(await w.owner.put("/settings", { vat_enabled: false }));
  expect(ok(await w.owner.get(`/orders/${id}`))).toMatchObject({ tax_minor: 350, total_minor: 7350 });
  const q = `?preset=custom&from=${today()}&to=${new Date(slot(12) + 4 * 3600_000).toISOString().slice(0, 10)}`, over = async () => ok(await w.owner.get("/analytics/overview" + q)).current;
  const before = await over(); await complete(w, id); const after = await over();
  expect(after.revenue_minor - before.revenue_minor).toBe(7000); expect(after.completed - before.completed).toBe(1); expect(after.net_profit_minor).toBe(after.revenue_minor - after.expenses_minor);
  const sum = (x: { revenue_minor: number }[]) => x.reduce((s, y) => s + y.revenue_minor, 0);
  expect([sum(ok(await w.owner.get("/analytics/breakdowns" + q)).services), sum(ok(await w.owner.get("/analytics/areas" + q + "&by=zone")).rows), sum(ok(await w.owner.get("/analytics/trends" + q)).rows)]).toEqual([after.revenue_minor, after.revenue_minor, after.revenue_minor]);
  const payment = ok(await w.owner.post("/payments", { order_id: id, amount_minor: 7350, method: "cash" }));
  ok(await w.owner.post(`/payments/${payment.id}/refund`, { amount_minor: 137, reason: "Adjustment" }));
  const adjusted = await over();
  expect(adjusted.net_profit_minor).toBe(after.net_profit_minor - 137);
  for (const bucket of ["day", "week", "month"]) {
    const series = ok(await w.owner.get("/analytics/trends" + q + "&bucket=" + bucket)).rows;
    expect(series.reduce((n: number, x: { profit_minor: number }) => n + x.profit_minor, 0)).toBe(adjusted.net_profit_minor);
  }
});
it("issues invoice and receipt PDFs in both languages and keeps the file private", async () => {
  const id = await assigned(w, { scheduled_start: slot(15) }); expect((await w.owner.post("/invoices", { order_id: id, kind: "receipt" })).body.error).toBe("receipt_needs_payment");
  ok(await w.owner.post("/payments", { order_id: id, amount_minor: 7000, method: "cash" }));
  const a = ok(await w.owner.post("/invoices", { order_id: id, language: "ar" })), b = ok(await w.owner.post("/invoices", { order_id: id, kind: "receipt", language: "en" })); expect(a.number).toMatch(/^INV-\d{4}-\d{5}$/); expect(b.number).toMatch(/^RCT-/);
  const media = (await rows("SELECT media_id FROM invoices WHERE id=?", a.id))[0]!, f = await w.owner.get(`/files/${media.media_id}`);
  expect(f.headers.get("content-type")).toBe("application/pdf"); expect(f.headers.get("cache-control")).toContain("no-store"); expect(f.text.slice(0, 5)).toBe("%PDF-");
  expect((await (await signIn("dispatcher")).get(`/files/${media.media_id}`)).status).toBe(404); expect((await E.MEDIA.list()).objects.length).toBeGreaterThanOrEqual(2);
});
it("makes several documents at the same moment without one waiting on another", async () => {
  const ids: string[] = []; for (const h of [16, 18]) ids.push(await assigned(w, { scheduled_start: slot(h, 2) }));
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => w.owner.post("/invoices", { order_id: ids[i % 2], language: i % 3 ? "ar" : "en" })));
  expect(all.map((r) => r.status)).toEqual(Array(8).fill(200)); expect(new Set(all.map((r) => r.body.number)).size).toBe(8);
});
it("hides money from people without finance access", async () => {
  const d = await signIn("dispatcher"), k = ok(await d.get("/analytics/overview")).current; expect(Object.keys(k).filter((x) => x.endsWith("_minor"))).toEqual([]);
  for (const p of ["/payments", "/expenses", "/ledger", "/invoices", "/finance/integrity"]) expect((await d.get(p)).status).toBe(403);
  expect((await d.get("/analytics/heatmap?metric=revenue")).body.error).toBe("forbidden");
});

it("allocates the final fils exactly across equally priced services", async () => {
  const extra = ok(await w.owner.post("/records/services", { name_en: "Extra test", name_ar: "إضافة تجريبية", kind: "addon", duration_min: 0, material_cost_minor: 0 })).id;
  ok(await w.owner.post("/records/service_prices", { service_id: extra, price_minor: 7000, effective_from: "2020-01-01" }));
  const id = await assigned(w, { scheduled_start: slot(18, 5), items: [w.service, extra].map((service_id) => ({ service_id, qty: 1 })), discount_minor: 1 });
  await complete(w, id);
  const q = "?preset=today", total = ok(await w.owner.get("/analytics/overview" + q)).current.revenue_minor;
  expect(ok(await w.owner.get(`/orders/${id}`)).total_minor).toBe(13999);
  const lines = ok(await w.owner.get("/analytics/breakdowns" + q)).services;
  expect(lines.reduce((n: number, line: { revenue_minor: number }) => n + line.revenue_minor, 0)).toBe(total);
});
