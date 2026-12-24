import { parseAed, parseCsv } from "@easyswift/shared/insight";
import { normalizePhone } from "@easyswift/shared/phone";
import { validCoords } from "@easyswift/shared/geo";
import { addDays, at, dayOf } from "@easyswift/shared/time";
import { IMPORTS, parseDay, type ImportKind } from "@easyswift/shared/imports";
import { all, ApiError, audit, bad, batch, conflict, guard, guarded, insert, nextNumber, notFound, one, sha256, st, uid, update, type Ctx, type Row } from "../lib";
import { locate } from "./geo";
import { openDay, recordExpense, recordPayment, subscriptionPayment } from "./finance";
import { getSettings } from "./settings";

interface Checked { line: number; data: Row; errors: string[]; duplicate: boolean }
const lower = (s: string) => s.trim().toLowerCase();
async function refs(c: Ctx) {
  const load = async (sql: string) => new Map((await all(c.env, sql)).flatMap((r) => [[lower(r.a ?? ""), r.id], [lower(r.b ?? ""), r.id]] as [string, string][]));
  const [customers, services, cats, exp, plans, vehicles] = await Promise.all([all(c.env, "SELECT id,phone FROM customers WHERE phone IS NOT NULL"), load("SELECT id,name_en a,name_ar b FROM services"), load("SELECT id,name_en a,name_ar b FROM vehicle_categories"), load("SELECT id,name_en a,name_ar b FROM expense_categories"), load("SELECT id,name_en a,name_ar b FROM subscription_plans WHERE active=1"), all(c.env, "SELECT id,customer_id,plate,make,model FROM vehicles WHERE active=1")]);
  const cars = new Map<string, string | null>(), squash = (s: string) => lower(s).replace(/[\s-]+/g, ""); for (const v of vehicles) for (const k of [v.plate, [v.make, v.model].filter(Boolean).join(" "), v.make]) if (k) { const key = v.customer_id + "|" + squash(k); cars.set(key, cars.has(key) && cars.get(key) !== v.id ? null : v.id); } // null: more than one car answers to it
  return { customers: new Map(customers.map((r) => [r.phone as string, r.id as string])), services, cats, exp, plans, car: (customer: string, text: string) => cars.get(customer + "|" + squash(text)) ?? null };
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
      switch (f.type) { case "phone": put(normalizePhone(raw)); break; case "aed": put(parseAed(raw)); break; case "date": put(parseDay(raw)); break; case "time": put(/^([01]\d|2[0-3]):[0-5]\d$/.test(raw) ? raw : null); break; case "int": put(/^\d{1,6}$/.test(raw) ? Number(raw) : null); break; case "real": put(/^-?\d{1,3}(\.\d+)?$/.test(raw) ? Number(raw) : null); break;
        case "customer": { const p = normalizePhone(raw); d.phone_ref = p; put(p && r.customers.get(p)); break; } case "service": put(r.services.get(lower(raw))); break; case "category": put(r.cats.get(lower(raw))); break; case "expense": put(r.exp.get(lower(raw))); break;
        case "plan": put(r.plans.get(lower(raw))); break; case "vehicle": put(d.customer_phone ? r.car(d.customer_phone, raw) : null); break;
        case "status": put({ completed: "completed", مكتمل: "completed", مكتملة: "completed", "تم": "completed", done: "completed", canceled: "cancelled", ملغية: "cancelled", cancelled: "cancelled", ملغي: "cancelled", confirmed: "confirmed", مؤكد: "confirmed" }[lower(raw)]); break; case "method": put({ cash: "cash", نقد: "cash", نقدا: "cash", card: "card", بطاقة: "card", transfer: "bank_transfer", bank_transfer: "bank_transfer", تحويل: "bank_transfer" }[lower(raw)]); break; default: put(raw); }
    }
    if ((d.lat != null || d.lng != null) && (d.lat == null || d.lng == null || !validCoords(d.lat, d.lng))) errors.push("lat:invalid");
    if (kind === "subscriptions" && d.starts_on && d.starts_on > dayOf(c.now)) errors.push("starts_on:future");
    if ((kind === "orders" && d.status === "completed" && d.date > dayOf(c.now)) || (["payments", "expenses"].includes(kind) && d.date > dayOf(c.now))) errors.push("date:future");
    const key = kind === "customers" ? `c:${d.phone}` : `imp:${kind}:${(await sha256(JSON.stringify([kind, d.external_ref ?? def.map((f) => d[f.key] ?? null)]))).slice(0, 32)}`; d._key = key;
    const duplicate = seen.has(key); seen.add(key);
    out.push({ line: n + 2, data: d, errors, duplicate });
  }
  const known = await existing(c, kind, out.filter((x) => !x.errors.length && !x.duplicate).map((x) => x.data));
  for (const x of out) if (!x.errors.length && !x.duplicate) x.duplicate = kind === "customers" ? r.customers.has(x.data.phone) : known.has(same(kind, x.data));
  return out;
}
const same = (kind: ImportKind, d: Row) => (kind === "vehicles" ? [d.customer_phone, d.make, d.model ?? "", d.plate ?? ""] : kind === "addresses" ? [d.customer_phone, d.label] : kind === "services" ? [lower(d.name_en ?? "")] : kind === "employees" ? [d.name, d.phone ?? ""] : [d._key]).join("\u0001");
/** One query for the whole file: a query per row would run into the per-request database limit. */
async function existing(c: Ctx, kind: ImportKind, rows: Row[]): Promise<Set<string>> {
  if (kind === "customers" || !rows.length) return new Set();
  const list = (k: string) => JSON.stringify([...new Set(rows.map((x) => x[k]))]), IN = "IN (SELECT value FROM json_each(?))";
  const found = await (kind === "vehicles" ? all(c.env, `SELECT customer_id customer_phone,make,model,plate FROM vehicles WHERE customer_id ${IN}`, list("customer_phone")) : kind === "addresses" ? all(c.env, `SELECT customer_id customer_phone,label FROM customer_locations WHERE customer_id ${IN}`, list("customer_phone")) : kind === "services" ? all(c.env, "SELECT name_en FROM services") : kind === "employees" ? all(c.env, "SELECT name,phone FROM employees") : all(c.env, kind === "subscriptions" ? `SELECT import_key _key FROM subscriptions WHERE import_key ${IN}` : `SELECT idempotency_key _key FROM ${kind} WHERE idempotency_key ${IN}`, list("_key")));
  return new Set(found.map((x) => same(kind, x)));
}
async function write(c: Ctx, kind: ImportKind, d: Row): Promise<string> {
  const e = c.env;
  switch (kind) {
    case "customers": { const id = uid("cus"); await batch(e, [insert(e, "customers", { id, name: d.name, phone: d.phone, language: d.language === "en" ? "en" : "ar", source: d.source ?? "import", notes: d.notes })]); return id; }
    case "vehicles": { const id = uid("veh"); await batch(e, [insert(e, "vehicles", { id, customer_id: d.customer_phone, make: d.make, model: d.model, category_id: d.category, color: d.color, plate: d.plate })]); return id; }
    case "addresses": { const id = uid("loc"); await batch(e, [insert(e, "customer_locations", { id, customer_id: d.customer_phone, label: d.label, address: d.address, lat: d.lat, lng: d.lng, source: "import", original: d.lat == null ? null : JSON.stringify({ lat: d.lat, lng: d.lng }) })]); return id; }
    case "services": { const id = uid("svc"); await batch(e, [insert(e, "services", { id, name_en: d.name_en, name_ar: d.name_ar, duration_min: d.duration_min ?? 0 }), d.price != null && insert(e, "service_prices", { id: uid("prc"), service_id: id, price_minor: d.price, effective_from: dayOf(c.now) })]); return id; }
    case "employees": { const id = uid("emp"); await batch(e, [insert(e, "employees", { id, name: d.name, phone: d.phone, job_title: d.job_title, hired_on: d.hired_on })]); return id; }
    case "subscriptions": {
      const p = (await one(e, "SELECT * FROM subscription_plans WHERE id=?", d.plan))!, used = Math.min(p.credits, d.used ?? 0), ends = d.starts_on ? addDays(d.starts_on, p.valid_days - 1) : "", id = uid("sub"), s = await getSettings(e); if ((d.used ?? 0) > p.credits) throw bad("no_credits_left"); if (!d.starts_on && used) throw bad("subscription_start_missing"); if ((d.paid ?? 0) > p.price_minor) throw bad("overpayment");
      const status = !d.starts_on ? "pending" : used >= p.credits ? "redeemed" : ends < dayOf(c.now) ? "expired" : "active";
      const method = d.method ?? "cash", when = d.starts_on ? Math.min(c.now, at(d.starts_on, "12:00")) : c.now;
      const checks = [];
      if (d.paid) {
        if (!s.payment_methods.includes(method)) throw bad("payment_method_disabled");
        await openDay(c, dayOf(when), method);
        checks.push(guard(e, "SELECT 1 WHERE NOT EXISTS (SELECT 1 FROM reconciliations WHERE day=? AND method=?)", dayOf(when), method));
      }
      const payment = d.paid ? subscriptionPayment(c, { id, customer_id: d.customer_phone },
        { amount_minor: d.paid, method, note: "import" }, uid("pay"), when, d._key) : [];
      await guarded(e, checks, [insert(e, "subscriptions", { id, created_at: when, customer_id: d.customer_phone, plan_id: p.id, status, starts_on: d.starts_on ?? "", expires_on: ends, activated_at: d.starts_on ? when : null, valid_days: p.valid_days, credits_total: p.credits, credits_used: used, opening_used: used, price_minor: p.price_minor, vat_bp: s.vat_enabled ? s.vat_bp : 0, import_key: d._key }), insert(e, "subscription_vehicles", { subscription_id: id, vehicle_id: d.vehicle }), audit(c, "subscription.import", "subscription", id), ...payment]);
      return id;
    }
    case "expenses": return (await recordExpense(c, { category_id: d.category, amount_minor: d.amount, spent_on: d.date, description: d.description, method: d.method ?? "cash" }, d._key)).id;
    case "payments": {
      const o = await one(e, "SELECT * FROM orders WHERE ref=? OR idempotency_key=?", d.order_ref, `imp:orders:${(await sha256(JSON.stringify(["orders", d.order_ref]))).slice(0, 32)}`); if (!o) throw bad("order_not_found"); if (o.status === "cancelled") throw conflict("order_not_payable");
      // An imported payment must obey the same close-of-day and concurrency
      // rules as a payment at the desk. The spreadsheet has a day, no time.
      const payment = await recordPayment(c, {
        order_id: o.id, amount_minor: d.amount, method: d.method, reference: d.reference,
        received_at: Math.min(c.now, at(d.date, "12:00")), note: "import",
      }, d._key);
      return payment.id;
    }
    case "orders": {
      const id = uid("ord"), start = at(d.date, d.time ?? "12:00"), s = (await one(e, "SELECT * FROM services WHERE id=?", d.service))!, loc = await locate(c, d), standard = (await getSettings(e)).standard_wash_min as number, end = start + (s.duration_min || standard) * 60_000, status = d.status as string;
      await batch(e, [insert(e, "orders", { id, ref: "ES-" + String(await nextNumber(e, "order")).padStart(6, "0"), created_at: Math.min(c.now, start), customer_id: d.customer_phone, status, source: "import", scheduled_start: start, scheduled_end: end, address: d.address, ...loc, location_source: loc.lat == null ? null : "import", location_status: loc.lat == null ? "missing" : "unverified", subtotal_minor: d.total, total_minor: d.total, completed_at: status === "completed" ? end : null, cancelled_at: status === "cancelled" ? start : null, cancel_reason: status === "cancelled" ? "import" : null, customer_notes: d.notes, idempotency_key: d._key }),
        insert(e, "order_vehicles", { id: "ov_" + id, created_at: c.now, order_id: id, duration_min: s.duration_min || standard, subtotal_minor: d.total, status: status === "completed" ? "done" : "pending", finished_at: status === "completed" ? end : null }),
        insert(e, "order_items", { id: uid("itm"), order_id: id, order_vehicle_id: "ov_" + id, service_id: s.id, kind: s.kind, name_en: s.name_en, name_ar: s.name_ar, qty: 1, unit_minor: d.total, total_minor: d.total, duration_min: s.duration_min, taxable: 0 }), insert(e, "order_status_history", { id: uid("osh"), order_id: id, at: c.now, from_status: null, to_status: status, actor_id: c.actor.id, reason: "import" })]); return id;
    }
  }
}
/** Rows written per request. Each row needs several queries, and one request may run at most 1,000. */
export const CHUNK = 50;
export interface Part { offset?: number; import_id?: string | null }
/** Writes one part of the file and says where to continue. Repeating a part is safe: rows already written count as duplicates. */
export async function runImport(c: Ctx, kind: ImportKind, csv: string, mapping: Record<string, string>, filename: string | null, part: Part = {}) {
  const every = await check(c, kind, csv, mapping), from = part.offset ?? 0, rows = every.slice(from, from + CHUNK), created: string[] = [], errors: { line: number; errors: string[] }[] = rows.filter((r) => r.errors.length).map((r) => ({ line: r.line, errors: r.errors }));
  const was = part.import_id ? await one(c.env, "SELECT * FROM imports WHERE id=? AND kind=? AND actor_id=? AND rolled_back_at IS NULL", part.import_id, kind, c.actor.id) : null; if (part.import_id && !was) throw notFound();
  for (const r of rows) if (!r.errors.length && !r.duplicate) try { created.push(await write(c, kind, r.data)); } catch (e) { if (!(e instanceof ApiError)) throw e; errors.push({ line: r.line, errors: [e.code] }); }
  const old = was ?? { inserted: 0, skipped: 0, failed: 0, errors: "[]", created_ids: "[]" }, problems = [...JSON.parse(old.errors), ...errors].slice(0, 200), next = from + CHUNK < every.length ? from + CHUNK : null;
  const sum = { total: every.length, inserted: old.inserted + created.length, skipped: old.skipped + rows.filter((r) => r.duplicate && !r.errors.length).length, failed: old.failed + errors.length }, status = sum.failed || next != null ? "partial" : "done", id = (was?.id as string | undefined) ?? uid("imp");
  const values = { status, ...sum, errors: JSON.stringify(problems), created_ids: JSON.stringify([...JSON.parse(old.created_ids), ...created]) };
  await batch(c.env, [was ? update(c.env, "imports", id, values) : insert(c.env, "imports", { id, created_at: c.now, kind, filename, ...values, actor_id: c.actor.id }), next == null && audit(c, "import.run", "import", id, { kind, ...sum })]);
  return { id, ...sum, errors: problems, next };
}
/** Undo removes what nothing depends on yet. Orders are cancelled and expenses voided instead; payments need a refund. */
export async function rollbackImport(c: Ctx, id: string) {
  const i = await one(c.env, "SELECT * FROM imports WHERE id=?", id); if (!i) throw notFound(); if (i.rolled_back_at) throw conflict("already_rolled_back"); if (["payments", "subscriptions"].includes(i.kind)) throw conflict("payments_need_refund");
  const every = JSON.parse(i.created_ids) as string[], ids = every.slice(0, CHUNK * 2), rest = every.slice(CHUNK * 2), table = { customers: "customers", vehicles: "vehicles", addresses: "customer_locations", services: "services", employees: "employees" }[i.kind as string]; let undone = 0; const kept: string[] = [];
  for (const x of ids) try {
    if (table) await batch(c.env, [i.kind === "services" && st(c.env, "DELETE FROM service_prices WHERE service_id=?", x), st(c.env, `DELETE FROM ${table} WHERE id=?`, x)]);
    else if (i.kind === "orders") { const o = await one(c.env, "SELECT status,paid_minor FROM orders WHERE id=?", x); if (!o || o.paid_minor) throw conflict("in_use_or_missing"); if (o.status !== "cancelled") await batch(c.env, [update(c.env, "orders", x, { status: "cancelled", cancelled_at: c.now, cancel_reason: "import rollback", completed_at: null }), insert(c.env, "order_status_history", { id: uid("osh"), order_id: x, at: c.now, from_status: o.status, to_status: "cancelled", actor_id: c.actor.id, reason: "import rollback", override: 1 })]); }
    else { const { voidExpense } = await import("./finance"); await voidExpense(c, x, "import rollback"); }
    undone++;
  } catch (e) { if (!(e instanceof ApiError)) throw e; kept.push(x); }
  await batch(c.env, [st(c.env, "UPDATE imports SET created_ids=?1,rolled_back_at=?2,status=CASE WHEN ?2 IS NULL THEN status ELSE 'rolled_back' END WHERE id=?3", JSON.stringify(rest), rest.length ? null : c.now, id), audit(c, "import.rollback", "import", id, { undone, kept: kept.length, remaining: rest.length })]);
  return { undone, kept: kept.length, remaining: rest.length };
}
