import { DAY, dayOf, dayStart } from "@easyswift/shared/time";
import { all, audit, bad, batch, conflict, guard, guarded, insert, nextNumber, notFound, one, st, uid, type Ctx, type Row } from "../lib";
import { invoicePdf } from "./pdf";
import { getSettings } from "./settings";

const PAID_STATUS = "CASE WHEN refunded_minor>0 AND paid_minor-refunded_minor=0 THEN 'refunded' WHEN paid_minor-refunded_minor>=total_minor AND (total_minor>0 OR paid_minor>0) THEN 'paid' WHEN paid_minor-refunded_minor>0 THEN 'partial' ELSE 'unpaid' END";
export const syncStatus = (c: Ctx, id: string) => st(c.env, `UPDATE orders SET payment_status=${PAID_STATUS}, updated_at=? WHERE id=?`, c.now, id);

/** The provider seam. "manual" records money staff already received; online capture stays off until a provider is contracted. */
export interface PaymentProvider { name: string; capture(i: { amount_minor: number; reference: string }): Promise<{ ok: true; provider_ref: string } | { ok: false; code: string }> }
export const devProvider: PaymentProvider = { name: "dev", capture: async (i) => (i.amount_minor % 100 === 13 ? { ok: false, code: "declined" } : { ok: true, provider_ref: "dev_" + i.reference }) };

export interface PaymentInput { order_id?: string; subscription_id?: string; amount_minor: number; method: string; received_at?: number; reference?: string | null; note?: string | null }
// Manual receipts only. Adding an online provider to settings must not enable manual capture.
function requireManualReceipt(i: PaymentInput) {
  if (!["cash", "card", "bank_transfer"].includes(i.method)) throw bad("payment_method_disabled");
  if (!Number.isSafeInteger(i.amount_minor) || i.amount_minor <= 0) throw bad("validation");
}
export async function recordPayment(c: Ctx, i: PaymentInput, key: string): Promise<{ id: string; duplicate?: boolean }> {
  requireManualReceipt(i);
  const prior = await one(c.env, "SELECT id,order_id,subscription_id,amount_minor,method FROM payments WHERE idempotency_key=?", key);
  if (prior) { if (prior.amount_minor !== i.amount_minor || prior.method !== i.method || (prior.order_id ?? undefined) !== i.order_id || (prior.subscription_id ?? undefined) !== i.subscription_id) throw conflict("idempotency_mismatch"); return { id: prior.id, duplicate: true }; }
  if (!!i.order_id === !!i.subscription_id) throw bad("payment_target");
  const s = await getSettings(c.env); if (!s.payment_methods.includes(i.method)) throw bad("payment_method_disabled");
  const when = i.received_at ?? c.now; if (when > c.now + 60_000) throw bad("payment_in_future");
  await openDay(c, dayOf(when), i.method);
  const id = uid("pay"), closed = guard(c.env, "SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM reconciliations WHERE day=? AND method=?)", dayOf(when), i.method);
  if (i.order_id) {
    const o = await one(c.env, "SELECT * FROM orders WHERE id=?", i.order_id); if (!o) throw notFound();
    if (["draft", "pending_confirmation", "cancelled"].includes(o.status)) throw conflict("order_not_payable");
    await guarded(c.env, [closed, guard(c.env, "SELECT 1 FROM orders WHERE id=? AND status NOT IN ('draft','pending_confirmation','cancelled')", o.id)], [insert(c.env, "payments", { id, created_at: c.now, order_id: o.id, customer_id: o.customer_id, amount_minor: i.amount_minor, method: i.method, received_at: when, reference: i.reference, note: i.note, idempotency_key: key, recorded_by: c.actor.id }),
      st(c.env, "UPDATE orders SET paid_minor=paid_minor+?, payment_method=? WHERE id=?", i.amount_minor, i.method, o.id), syncStatus(c, o.id), ledger(c, "payment", id, o.id, i.amount_minor, i.method), audit(c, "payment.record", "order", o.id, { ref: o.ref, amount_minor: i.amount_minor, method: i.method })]);
  } else {
    const sub = await one(c.env, "SELECT * FROM subscriptions WHERE id=?", i.subscription_id!); if (!sub) throw notFound(); if (sub.status === "cancelled") throw conflict("subscription_cancelled");
    await guarded(c.env, [closed, guard(c.env, "SELECT 1 FROM subscriptions WHERE id=? AND status<>'cancelled'", sub.id)],
      subscriptionPayment(c, sub, i, id, when, key));
  }
  return { id };
}
/** The import path places these writes in the same batch as the new subscription. */
export function subscriptionPayment(c: Ctx, sub: { id: string; customer_id: string } | Row, i: PaymentInput, id: string, when: number, key: string) {
  requireManualReceipt(i);
  return [
    insert(c.env, "payments", { id, created_at: c.now, subscription_id: sub.id, customer_id: sub.customer_id,
      amount_minor: i.amount_minor, method: i.method, received_at: when, reference: i.reference, note: i.note,
      idempotency_key: key, recorded_by: c.actor.id }),
    st(c.env, "UPDATE subscriptions SET paid_minor=paid_minor+?, updated_at=? WHERE id=?", i.amount_minor, c.now, sub.id),
    ledger(c, "payment", id, null, i.amount_minor, i.method),
    audit(c, "payment.record", "subscription", sub.id, { amount_minor: i.amount_minor, method: i.method }),
  ];
}
const ledger = (c: Ctx, kind: string, source_id: string, order_id: string | null, amount_minor: number, method: string | null, note?: string) => insert(c.env, "financial_transactions", { id: uid("ftx"), at: c.now, kind, source_id, order_id, amount_minor, method, actor_id: c.actor.id, note });
export const openDay = async (c: Ctx, day: string, method: string) => { if (await one(c.env, "SELECT 1 x FROM reconciliations WHERE day=? AND method=?", day, method)) throw conflict("day_closed"); };

export async function refund(c: Ctx, paymentId: string, amount: number, reason: string, key: string): Promise<{ id: string; duplicate?: boolean }> {
  const prior = await one(c.env, "SELECT id,payment_id,amount_minor FROM refunds WHERE idempotency_key=?", key);
  if (prior) { if (prior.payment_id !== paymentId || prior.amount_minor !== amount) throw conflict("idempotency_mismatch"); return { id: prior.id, duplicate: true }; }
  const p = await one(c.env, "SELECT * FROM payments WHERE id=?", paymentId); if (!p) throw notFound();
  if (amount > p.amount_minor - p.refunded_minor) throw bad("refund_exceeds_payment", { max_minor: p.amount_minor - p.refunded_minor });
  await openDay(c, dayOf(c.now), p.method);
  const id = uid("rfd");
  await guarded(c.env, [guard(c.env, "SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM reconciliations WHERE day=? AND method=?)", dayOf(c.now), p.method)], [insert(c.env, "refunds", { id, created_at: c.now, payment_id: p.id, order_id: p.order_id, amount_minor: amount, method: p.method, reason, idempotency_key: key, recorded_by: c.actor.id }),
    st(c.env, "UPDATE payments SET refunded_minor=refunded_minor+? WHERE id=?", amount, p.id),
    p.order_id && st(c.env, "UPDATE orders SET refunded_minor=refunded_minor+? WHERE id=?", amount, p.order_id), p.order_id && syncStatus(c, p.order_id),
    p.subscription_id && st(c.env, "UPDATE subscriptions SET paid_minor=paid_minor-? WHERE id=?", amount, p.subscription_id),
    ledger(c, "refund", id, p.order_id, -amount, p.method), audit(c, "payment.refund", "payment", p.id, { amount_minor: amount })]);
  return { id };
}

export async function recordExpense(c: Ctx, i: Row, key: string): Promise<{ id: string; duplicate?: boolean }> {
  const prior = await one(c.env, "SELECT id,amount_minor,category_id,spent_on FROM expenses WHERE idempotency_key=?", key); if (prior) { if (prior.amount_minor !== i.amount_minor || prior.category_id !== i.category_id || prior.spent_on !== i.spent_on) throw conflict("idempotency_mismatch"); return { id: prior.id, duplicate: true }; }
  const id = uid("exp"); let zone = i.zone_id ?? null, district = i.district_id ?? null;
  if (i.order_id) { const o = await one(c.env, "SELECT zone_id,district_id FROM orders WHERE id=?", i.order_id); if (!o) throw notFound(); zone ??= o.zone_id; district ??= o.district_id; }
  await batch(c.env, [insert(c.env, "expenses", { id, ...i, zone_id: zone, district_id: district, recorded_by: c.actor.id, idempotency_key: key }), ledger(c, "expense", id, i.order_id ?? null, -i.amount_minor, i.method), audit(c, "expense.record", "expense", id, { amount_minor: i.amount_minor, category: i.category_id })]);
  return { id };
}
/** Expenses are corrected by voiding and re-entering; the ledger keeps both sides. */
export async function voidExpense(c: Ctx, id: string, reason: string) {
  const e = await one(c.env, "SELECT * FROM expenses WHERE id=?", id); if (!e) throw notFound(); if (e.voided_at) throw conflict("already_voided");
  await guarded(c.env, [guard(c.env, "SELECT 1 FROM expenses WHERE id=? AND voided_at IS NULL", id)], [st(c.env, "UPDATE expenses SET voided_at=?, void_reason=?, updated_at=? WHERE id=?", c.now, reason, c.now, id), ledger(c, "expense_void", id, e.order_id, e.amount_minor, e.method, reason), audit(c, "expense.void", "expense", id, { amount_minor: e.amount_minor })]);
}

/* ── Daily reconciliation ── */
export async function expected(c: Ctx, day: string) {
  const a = dayStart(day), b = a + DAY;
  return all<{ method: string; received: number; refunded: number; expected: number; counted_minor: number | null; difference_minor: number | null; note: string | null; closed_at: number | null }>(c.env, `
    WITH m(method) AS (VALUES ('cash'),('card'),('bank_transfer')),
    p AS (SELECT method,SUM(amount_minor) v FROM payments WHERE received_at>=?1 AND received_at<?2 GROUP BY method), r AS (SELECT method,SUM(amount_minor) v FROM refunds WHERE created_at>=?1 AND created_at<?2 GROUP BY method)
    SELECT m.method, COALESCE(p.v,0) received, COALESCE(r.v,0) refunded, COALESCE(p.v,0)-COALESCE(r.v,0) expected, x.counted_minor, x.difference_minor, x.note, x.created_at closed_at
    FROM m LEFT JOIN p USING(method) LEFT JOIN r USING(method) LEFT JOIN reconciliations x ON x.day=?3 AND x.method=m.method`, a, b, day);
}
export async function reconcile(c: Ctx, day: string, method: string, counted: number, note: string | null) {
  if (day > dayOf(c.now)) throw bad("payment_in_future");
  const e = (await expected(c, day)).find((x) => x.method === method); if (!e) throw bad("payment_method_disabled"); if (e.closed_at) throw conflict("day_closed");
  const diff = counted - e.expected; if (diff !== 0 && !note?.trim()) throw bad("reason_required");
  const id = uid("rec"), a = dayStart(day), b = a + DAY;
  // the guard repeats the sum, so a payment landing mid-close aborts the close instead of being missed
  await guarded(c.env, [guard(c.env, "SELECT 1 WHERE (SELECT COALESCE(SUM(amount_minor),0) FROM payments WHERE method=?1 AND received_at>=?2 AND received_at<?3)-(SELECT COALESCE(SUM(amount_minor),0) FROM refunds WHERE method=?1 AND created_at>=?2 AND created_at<?3)=?4", method, a, b, e.expected)], [
    insert(c.env, "reconciliations", { id, day, method, expected_minor: e.expected, counted_minor: counted, difference_minor: diff, note, closed_by: c.actor.id }), st(c.env, "UPDATE payments SET reconciliation_id=? WHERE method=? AND received_at>=? AND received_at<?", id, method, a, b), audit(c, "finance.reconcile", "reconciliation", id, { day, method, difference_minor: diff })]);
  return { id, difference_minor: diff };
}
/** Cross-checks the stored totals against the ledger. Any row returned here is a bug, not a rounding issue. */
export async function integrityCheck(c: Ctx) {
  return {
    orders: await all(c.env, `SELECT o.id,o.ref,o.paid_minor,o.refunded_minor FROM orders o WHERE o.paid_minor<>(SELECT COALESCE(SUM(amount_minor),0) FROM payments p WHERE p.order_id=o.id) OR o.refunded_minor<>(SELECT COALESCE(SUM(amount_minor),0) FROM refunds r WHERE r.order_id=o.id) LIMIT 50`),
    ledger: await one(c.env, `SELECT (SELECT COALESCE(SUM(amount_minor),0) FROM financial_transactions) ledger_minor,(SELECT COALESCE(SUM(amount_minor),0) FROM payments)-(SELECT COALESCE(SUM(amount_minor),0) FROM refunds)-(SELECT COALESCE(SUM(amount_minor),0) FROM expenses WHERE voided_at IS NULL) source_minor`),
    subscriptions: await all(c.env, `SELECT s.id FROM subscriptions s WHERE s.credits_used<>s.opening_used-(SELECT COALESCE(SUM(delta),0) FROM subscription_usage u WHERE u.subscription_id=s.id) LIMIT 50`),
    loyalty: await all(c.env, `SELECT a.customer_id FROM loyalty_accounts a WHERE a.balance<>(SELECT COALESCE(SUM(points),0) FROM loyalty_transactions t WHERE t.customer_id=a.customer_id) LIMIT 50`),
  };
}

/* ── Invoices ── */
export async function issueInvoice(c: Ctx, i: { order_id: string; kind: "invoice" | "receipt"; language: "ar" | "en"; payment_id?: string; /** set by the system so one event issues one document */ auto_key?: string }) {
  const o = await one(c.env, "SELECT o.*,c.name customer_name,c.phone customer_phone,v.make,v.model FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN vehicles v ON v.id=o.vehicle_id WHERE o.id=?", i.order_id); if (!o) throw notFound();
  if (["draft", "pending_confirmation", "cancelled"].includes(o.status)) throw conflict("order_not_payable");
  const pays = await all(c.env, "SELECT id,amount_minor,refunded_minor,method,received_at FROM payments WHERE order_id=? ORDER BY received_at", o.id), pay = i.payment_id ? pays.find((p) => p.id === i.payment_id) : pays.at(-1);
  if (i.kind === "receipt" && !pay) throw bad("receipt_needs_payment");
  const s = await getSettings(c.env), items = await all(c.env, "SELECT i.name_en,i.name_ar,i.qty,i.unit_minor,i.total_minor,trim(COALESCE(v.make,'')||' '||COALESCE(v.model,'')||' '||COALESCE(v.plate,x.label,'')) car FROM order_items i LEFT JOIN order_vehicles x ON x.id=i.order_vehicle_id LEFT JOIN vehicles v ON v.id=x.vehicle_id WHERE i.order_id=? ORDER BY x.position,i.rowid", o.id), year = dayOf(c.now).slice(0, 4);
  const number = `${i.kind === "invoice" ? "INV" : "RCT"}-${year}-${String(await nextNumber(c.env, `${i.kind}:${year}`)).padStart(5, "0")}`;
  const snapshot = { number, kind: i.kind, language: i.language, issued_at: c.now, order_ref: o.ref, cars: o.vehicle_count, covered_minor: (await one(c.env, "SELECT COALESCE(SUM(covered_minor),0) n FROM order_vehicles WHERE order_id=?", o.id))!.n, net_minor: o.total_minor - o.tax_minor, travel_vat: o.travel_vat, inclusive: s.prices_include_vat, service_at: o.completed_at ?? o.scheduled_start, status: o.payment_status, items,
    business: { name: i.language === "ar" ? s.business_name_ar : s.business_name_en, legal_name: s.legal_name, address: s.business_address, phone: s.whatsapp_phone, email: s.contact_email, trn: s.vat_enabled ? s.trn : "", license: s.trade_license },
    customer: { name: o.customer_name, phone: o.customer_phone, vehicle: [o.make, o.model].filter(Boolean).join(" ") }, subtotal_minor: o.subtotal_minor, travel_fee_minor: o.travel_fee_minor, discount_minor: o.discount_minor, tax_minor: o.tax_minor, vat_bp: o.vat_bp, total_minor: o.total_minor, paid_minor: o.paid_minor - o.refunded_minor, payment: i.kind === "receipt" ? pay : null };
  const pdf = await invoicePdf(snapshot, c.env), id = uid("inv"), media = uid("med"), key = `invoices/${year}/${id}.pdf`;
  await c.env.MEDIA.put(key, pdf, { httpMetadata: { contentType: "application/pdf" } });
  await batch(c.env, [insert(c.env, "media_assets", { id: media, r2_key: key, mime: "application/pdf", size: pdf.byteLength, kind: "invoice", order_id: o.id, uploaded_by: c.actor.id }),
    insert(c.env, "invoices", { id, created_at: c.now, number, kind: i.kind, order_id: o.id, payment_id: i.kind === "receipt" ? pay!.id : null, customer_id: o.customer_id, language: i.language, snapshot: JSON.stringify(snapshot), total_minor: o.total_minor, media_id: media, issued_by: c.actor.id, auto_key: i.auto_key }),
    ...items.map((x) => insert(c.env, "invoice_items", { id: uid("ini"), invoice_id: id, name_en: x.name_en, name_ar: x.name_ar, qty: x.qty, unit_minor: x.unit_minor, total_minor: x.total_minor })), audit(c, "invoice.issue", "order", o.id, { number })]);
  return { id, number, media_id: media };
}
/** A receipt for each payment, and one invoice when the service is done and settled. The invoice names a tax number only when the owner has entered it. */
export async function issueDocuments(c: Ctx, order: string, payment?: string) {
  const o = await one(c.env, "SELECT o.status,o.total_minor,o.paid_minor,o.refunded_minor,c.language FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=?", order); if (!o) return { issued: 0 };
  const language = o.language === "en" ? "en" as const : "ar" as const, once = async (auto_key: string, i: { kind: "invoice" | "receipt"; payment_id?: string }) => { if (await one(c.env, "SELECT 1 x FROM invoices WHERE auto_key=?", auto_key)) return 0; await issueInvoice(c, { order_id: order, language, ...i, auto_key }); return 1; };
  let issued = 0; if (payment) return { issued: await once(`receipt:${payment}`, { kind: "receipt", payment_id: payment }) }; // one job, one document, so two jobs never race for a number
  if (o.status === "completed" && o.total_minor > 0 && o.paid_minor - o.refunded_minor >= o.total_minor) issued += await once(`invoice:${order}`, { kind: "invoice" });
  return { issued };
}
