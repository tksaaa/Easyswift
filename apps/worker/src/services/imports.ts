import { parseAed, parseCsv } from "@easyswift/shared/insight";
import { paymentStatus } from "@easyswift/shared/orders";
import { normalizePhone } from "@easyswift/shared/phone";
import { validCoords } from "@easyswift/shared/geo";
import { at, dayOf, isDay } from "@easyswift/shared/time";
import { IMPORTS, type ImportKind } from "@easyswift/shared/imports";
import { all, ApiError, audit, bad, batch, conflict, insert, nextNumber, notFound, one, run, sha256, st, uid, update, type Ctx, type Row } from "../lib";
import { locate } from "./geo";
import { recordExpense } from "./finance";

interface Checked { line: number; data: Row; errors: string[]; duplicate: boolean }
const lower = (s: string) => s.trim().toLowerCase();
async function refs(c: Ctx) {
  const load = async (sql: string) => new Map((await all(c.env, sql)).flatMap((r) => [[lower(r.a ?? ""), r.id], [lower(r.b ?? ""), r.id]] as [string, string][]));
  const [customers, services, cats, exp] = await Promise.all([all(c.env, "SELECT id,phone FROM customers WHERE phone IS NOT NULL"), load("SELECT id,name_en a,name_ar b FROM services"), load("SELECT id,name_en a,name_ar b FROM vehicle_categories"), load("SELECT id,name_en a,name_ar b FROM expense_categories")]);
  return { customers: new Map(customers.map((r) => [r.phone as string, r.id as string])), services, cats, exp };
}
/** Same function for preview and commit, so what was previewed is exactly what gets written. */
export async function check(c: Ctx, kind: ImportKind, csv: string, mapping: Record<string, string>): Promise<Checked[]> {
  let rows: string[][]; try { rows = parseCsv(csv); } catch { throw bad("csv_invalid"); }
  if (rows.length < 2) throw bad("csv_empty"); if (rows.length > 2001) throw bad("csv_too_long", { max: 2000 });
  const head = rows[0]!.map((h) => h.trim()), def = IMPORTS[kind], idx = Object.fromEntries(def.map((f) => [f.key, head.indexOf(mapping[f.key] ?? f.key)]));
  const missing = def.filter((f) => f.required && idx[f.key]! < 0).map((f) => f.key); if (missing.length) throw bad("csv_columns_missing", { missing });
  const r = await refs(c), seen = new Set<string>(), out: Checked[] = [];
  for (const [n, cells] of rows.slice(1).entries()) {
    const d: Row = {}, errors: string[] = [];
    for (const f of def) {
      const raw = (idx[f.key]! < 0 ? "" : (cells[idx[f.key]!] ?? "")).trim(); if (!raw) { if (f.required) errors.push(`${f.key}:required`); d[f.key] = null; continue; }
      if (raw.length > 1000) { errors.push(`${f.key}:too_long`); continue; }
      const put = (v: unknown) => { if (v == null || v === undefined) errors.push(`${f.key}:invalid`); else d[f.key] = v; };
      switch (f.type) { case "phone": put(normalizePhone(raw)); break; case "aed": put(parseAed(raw)); break; case "date": put(isDay(raw) ? raw : null); break; case "time": put(/^([01]\d|2[0-3]):[0-5]\d$/.test(raw) ? raw : null); break; case "int": put(/^\d{1,6}$/.test(raw) ? Number(raw) : null); break; case "real": put(/^-?\d{1,3}(\.\d+)?$/.test(raw) ? Number(raw) : null); break;
        case "customer": { const p = normalizePhone(raw); d.phone_ref = p; put(p && r.customers.get(p)); break; } case "service": put(r.services.get(lower(raw))); break; case "category": put(r.cats.get(lower(raw))); break; case "expense": put(r.exp.get(lower(raw))); break;
        case "status": put({ completed: "completed", مكتمل: "completed", cancelled: "cancelled", ملغي: "cancelled", confirmed: "confirmed", مؤكد: "confirmed" }[lower(raw)]); break; case "method": put({ cash: "cash", نقد: "cash", نقدا: "cash", card: "card", بطاقة: "card", transfer: "bank_transfer", bank_transfer: "bank_transfer", تحويل: "bank_transfer" }[lower(raw)]); break; default: put(raw); }
    }
    if (d.lat != null && !validCoords(d.lat, d.lng)) errors.push("lat:invalid");
    if ((kind === "orders" && d.status === "completed" && d.date > dayOf(c.now)) || (["payments", "expenses"].includes(kind) && d.date > dayOf(c.now))) errors.push("date:future");
    const key = kind === "customers" ? `c:${d.phone}` : `imp:${kind}:${(await sha256(JSON.stringify([kind, d.external_ref ?? def.map((f) => d[f.key] ?? null)]))).slice(0, 32)}`; d._key = key;
    let duplicate = seen.has(key); seen.add(key);
    if (!duplicate && !errors.length) duplicate = kind === "customers" ? r.customers.has(d.phone) : await exists(c, kind, d, key);
    out.push({ line: n + 2, data: d, errors, duplicate });
  }
  return out;
}
async function exists(c: Ctx, kind: ImportKind, d: Row, key: string) {
  switch (kind) {
    case "orders": return !!(await one(c.env, "SELECT 1 x FROM orders WHERE idempotency_key=?", key)); case "payments": return !!(await one(c.env, "SELECT 1 x FROM payments WHERE idempotency_key=?", key)); case "expenses": return !!(await one(c.env, "SELECT 1 x FROM expenses WHERE idempotency_key=?", key));
    case "vehicles": return !!(await one(c.env, "SELECT 1 x FROM vehicles WHERE customer_id=? AND make=? AND COALESCE(model,'')=? AND COALESCE(plate,'')=?", d.customer_phone, d.make, d.model ?? "", d.plate ?? "")); case "addresses": return !!(await one(c.env, "SELECT 1 x FROM customer_locations WHERE customer_id=? AND label=?", d.customer_phone, d.label));
    case "services": return !!(await one(c.env, "SELECT 1 x FROM services WHERE name_en=? COLLATE NOCASE", d.name_en)); case "employees": return !!(await one(c.env, "SELECT 1 x FROM employees WHERE name=? AND COALESCE(phone,'')=?", d.name, d.phone ?? "")); default: return false;
  }
}
async function write(c: Ctx, kind: ImportKind, d: Row): Promise<string> {
  const e = c.env;
  switch (kind) {
    case "customers": { const id = uid("cus"); await batch(e, [insert(e, "customers", { id, name: d.name, phone: d.phone, language: d.language === "en" ? "en" : "ar", source: d.source ?? "import", notes: d.notes })]); return id; }
    case "vehicles": { const id = uid("veh"); await batch(e, [insert(e, "vehicles", { id, customer_id: d.customer_phone, make: d.make, model: d.model, category_id: d.category, color: d.color, plate: d.plate })]); return id; }
    case "addresses": { const id = uid("loc"); await batch(e, [insert(e, "customer_locations", { id, customer_id: d.customer_phone, label: d.label, address: d.address, lat: d.lat, lng: d.lng, source: "import", original: d.lat == null ? null : JSON.stringify({ lat: d.lat, lng: d.lng }) })]); return id; }
    case "services": { const id = uid("svc"); await batch(e, [insert(e, "services", { id, name_en: d.name_en, name_ar: d.name_ar, duration_min: d.duration_min ?? 60 }), d.price != null && insert(e, "service_prices", { id: uid("prc"), service_id: id, price_minor: d.price, effective_from: dayOf(c.now) })]); return id; }
    case "employees": { const id = uid("emp"); await batch(e, [insert(e, "employees", { id, name: d.name, phone: d.phone, job_title: d.job_title, hired_on: d.hired_on })]); return id; }
    case "expenses": return (await recordExpense(c, { category_id: d.category, amount_minor: d.amount, spent_on: d.date, description: d.description, method: d.method ?? "cash" }, d._key)).id;
    case "payments": {
      const o = await one(e, "SELECT * FROM orders WHERE ref=? OR idempotency_key=?", d.order_ref, `imp:orders:${(await sha256(JSON.stringify(["orders", d.order_ref]))).slice(0, 32)}`); if (!o) throw bad("order_not_found"); if (o.status === "cancelled") throw conflict("order_not_payable");
      const id = uid("pay"), paid = o.paid_minor + d.amount;
      await batch(e, [insert(e, "payments", { id, created_at: c.now, order_id: o.id, customer_id: o.customer_id, amount_minor: d.amount, method: d.method, received_at: at(d.date, "12:00"), reference: d.reference, idempotency_key: d._key, recorded_by: c.actor.id }), update(e, "orders", o.id, { paid_minor: paid, payment_status: paymentStatus(o.total_minor, paid, o.refunded_minor) }), insert(e, "financial_transactions", { id: uid("ftx"), at: c.now, kind: "payment", source_id: id, order_id: o.id, amount_minor: d.amount, method: d.method, actor_id: c.actor.id, note: "import" })]); return id;
    }
    case "orders": {
      const id = uid("ord"), start = at(d.date, d.time ?? "12:00"), s = (await one(e, "SELECT * FROM services WHERE id=?", d.service))!, loc = await locate(c, d), end = start + (s.duration_min || 60) * 60_000, status = d.status as string;
      await batch(e, [insert(e, "orders", { id, ref: "ES-" + String(await nextNumber(e, "order")).padStart(6, "0"), created_at: Math.min(c.now, start), customer_id: d.customer_phone, status, source: "import", scheduled_start: start, scheduled_end: end, address: d.address, ...loc, location_source: loc.lat == null ? null : "import", location_status: loc.lat == null ? "missing" : "unverified", subtotal_minor: d.total, total_minor: d.total, completed_at: status === "completed" ? end : null, cancelled_at: status === "cancelled" ? start : null, cancel_reason: status === "cancelled" ? "import" : null, customer_notes: d.notes, idempotency_key: d._key }),
        insert(e, "order_items", { id: uid("itm"), order_id: id, service_id: s.id, kind: s.kind, name_en: s.name_en, name_ar: s.name_ar, qty: 1, unit_minor: d.total, total_minor: d.total, duration_min: s.duration_min, taxable: 0 }), insert(e, "order_status_history", { id: uid("osh"), order_id: id, at: c.now, from_status: null, to_status: status, actor_id: c.actor.id, reason: "import" })]); return id;
    }
  }
}
export async function runImport(c: Ctx, kind: ImportKind, csv: string, mapping: Record<string, string>, filename: string | null) {
  const rows = await check(c, kind, csv, mapping), created: string[] = [], errors: { line: number; errors: string[] }[] = rows.filter((r) => r.errors.length).map((r) => ({ line: r.line, errors: r.errors }));
  for (const r of rows) if (!r.errors.length && !r.duplicate) try { created.push(await write(c, kind, r.data)); } catch (e) { if (!(e instanceof ApiError)) throw e; errors.push({ line: r.line, errors: [e.code] }); }
  const id = uid("imp"), sum = { total: rows.length, inserted: created.length, skipped: rows.filter((r) => r.duplicate && !r.errors.length).length, failed: errors.length };
  await batch(c.env, [insert(c.env, "imports", { id, created_at: c.now, kind, filename, status: errors.length ? "partial" : "done", ...sum, errors: JSON.stringify(errors.slice(0, 200)), created_ids: JSON.stringify(created), actor_id: c.actor.id }), audit(c, "import.run", "import", id, { kind, ...sum })]);
  return { id, ...sum, errors: errors.slice(0, 200) };
}
/** Undo removes what nothing depends on yet. Orders are cancelled and expenses voided instead; payments need a refund. */
export async function rollbackImport(c: Ctx, id: string) {
  const i = await one(c.env, "SELECT * FROM imports WHERE id=?", id); if (!i) throw notFound(); if (i.rolled_back_at) throw conflict("already_rolled_back"); if (i.kind === "payments") throw conflict("payments_need_refund");
  const ids = JSON.parse(i.created_ids) as string[], table = { customers: "customers", vehicles: "vehicles", addresses: "customer_locations", services: "services", employees: "employees" }[i.kind as string]; let undone = 0; const kept: string[] = [];
  for (const x of ids) try {
    if (table) await batch(c.env, [i.kind === "services" && st(c.env, "DELETE FROM service_prices WHERE service_id=?", x), st(c.env, `DELETE FROM ${table} WHERE id=?`, x)]);
    else if (i.kind === "orders") { const o = await one(c.env, "SELECT status,paid_minor FROM orders WHERE id=?", x); if (!o || o.paid_minor) throw conflict("in_use_or_missing"); if (o.status !== "cancelled") await batch(c.env, [update(c.env, "orders", x, { status: "cancelled", cancelled_at: c.now, cancel_reason: "import rollback", completed_at: null }), insert(c.env, "order_status_history", { id: uid("osh"), order_id: x, at: c.now, from_status: o.status, to_status: "cancelled", actor_id: c.actor.id, reason: "import rollback", override: 1 })]); }
    else { const { voidExpense } = await import("./finance"); await voidExpense(c, x, "import rollback"); }
    undone++;
  } catch (e) { if (!(e instanceof ApiError)) throw e; kept.push(x); }
  await run(c.env, "UPDATE imports SET rolled_back_at=?, status='rolled_back' WHERE id=?", c.now, id); await audit(c, "import.rollback", "import", id, { undone, kept: kept.length }).run();
  return { undone, kept: kept.length };
}
