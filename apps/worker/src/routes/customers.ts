import { z } from "zod";
import { SEGMENTS, segmentsOf, type Segment } from "@easyswift/shared/insight";
import { normalizePhone } from "@easyswift/shared/phone";
import { id, pageQ, router } from "../http";
import { all, audit, bad, batch, can, insert, like, notFound, one, uid, update, type Row } from "../lib";
import { customerFacts, customersInSegment } from "../services/analytics";
import { duplicates, eraseCustomer, exportCustomer, mergeCustomers } from "../services/privacy";
import { getSettings } from "../services/settings";
import { setConsent } from "../services/whatsapp";
import { ORDER_COLS, ORDER_FROM } from "../services/orders";

export const customers = router();
const r = customers, text = (n: number) => z.string().trim().max(n);
const fields = z.object({ name: text(200).min(1), phone: text(30).transform((v, c) => { const p = normalizePhone(v); if (!p) c.addIssue({ code: "custom", message: "phone" }); return p!; }), language: z.enum(["ar", "en"]).default("ar"), vip: z.boolean().default(false), source: text(60).nullable().optional(), notes: text(4000).nullable().optional(), status: z.enum(["active", "blocked"]).default("active"), comm_pref: z.enum(["whatsapp", "phone", "none"]).default("whatsapp") });
const row = (b: Partial<z.output<typeof fields>>): Row => ({ ...b, ...(b.vip !== undefined ? { vip: b.vip ? 1 : 0 } : {}) });

r.get("/customers", { perm: "customers.read", summary: "Customer directory", query: pageQ.extend({ segment: z.enum(SEGMENTS).optional(), status: text(20).optional(), zone: id.optional(), district: id.optional(), service: id.optional(), min_orders: z.coerce.number().int().optional() }) }, async (c, { query: f }) => {
  const w = ["c.status NOT IN ('merged','erased')"], a: (string | number)[] = [];
  if (f.q) { const l = like(f.q); w.push("(c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\' OR c.phone=? OR EXISTS (SELECT 1 FROM vehicles v WHERE v.customer_id=c.id AND v.plate LIKE ? ESCAPE '\\'))"); a.push(l, l, normalizePhone(f.q) ?? "-", l); }
  if (f.status) { w.push("c.status=?"); a.push(f.status); }
  if (f.segment) { w.push("c.id IN (SELECT value FROM json_each(?))"); a.push(JSON.stringify((await customersInSegment(c, f.segment)).map((x) => x.id))); }
  for (const k of ["zone", "district"] as const) if (f[k]) { w.push(`EXISTS (SELECT 1 FROM orders o WHERE o.customer_id=c.id AND o.${k}_id=?)`); a.push(f[k]); }
  if (f.service) { w.push("EXISTS (SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.customer_id=c.id AND i.service_id=?)"); a.push(f.service); }
  if (f.min_orders) { w.push("(SELECT COUNT(*) FROM orders o WHERE o.customer_id=c.id AND o.status='completed')>=?"); a.push(f.min_orders); }
  const where = w.join(" AND ");
  const rows = await all(c.env, `SELECT c.id,c.name,c.phone,c.language,c.status,c.vip,c.created_at,(SELECT COUNT(*) FROM orders o WHERE o.customer_id=c.id AND o.status='completed') completed,(SELECT COALESCE(SUM(total_minor),0) FROM orders o WHERE o.customer_id=c.id AND o.status='completed') spent_minor,(SELECT MAX(completed_at) FROM orders o WHERE o.customer_id=c.id) last_completed_at FROM customers c WHERE ${where} ORDER BY COALESCE(last_completed_at,c.created_at) DESC,c.id LIMIT ? OFFSET ?`, ...a, f.limit, f.offset);
  return { rows, total: (await one(c.env, `SELECT COUNT(*) n FROM customers c WHERE ${where}`, ...a))!.n };
});
r.get("/customers/segments", { perm: "customers.read", summary: "How many customers fall in each segment" }, async (c) => { const rules = (await getSettings(c.env)).segment_rules, n: Record<string, number> = Object.fromEntries(SEGMENTS.map((s) => [s, 0])); for (const f of await customerFacts(c)) for (const s of segmentsOf(f, c.now, rules)) n[s]!++; return { counts: n, rules }; });
r.get("/customers/duplicates", { perm: "customers.merge", summary: "Possible duplicate customers for review" }, async (c) => ({ rows: await duplicates(c) }));
r.post("/customers/merge", { perm: "customers.merge", summary: "Merge one customer into another", body: z.object({ keep_id: id, drop_id: id }) }, (c, { body }) => mergeCustomers(c, body.keep_id, body.drop_id));
r.post("/customers", { perm: "customers.write", summary: "Add a customer", body: fields }, async (c, { body }) => { const cid = uid("cus"); await batch(c.env, [insert(c.env, "customers", { id: cid, ...row(body) }), audit(c, "customer.create", "customer", cid)]); return { id: cid }; });
r.get("/customers/:id", { perm: "customers.read", summary: "Full customer profile" }, async (c, { param }) => {
  const x = param("id"), cu = await one(c.env, "SELECT * FROM customers WHERE id=?", x); if (!cu) throw notFound();
  const money = can(c, "finance.read") || can(c, "orders.read");
  const [vehicles, locations, orders, notes, consent, conv, subs, loyalty, stats, services, times, facts] = await Promise.all([
    all(c.env, "SELECT v.*,k.name_en category_en,k.name_ar category_ar FROM vehicles v LEFT JOIN vehicle_categories k ON k.id=v.category_id WHERE v.customer_id=? ORDER BY v.active DESC,v.created_at", x), all(c.env, "SELECT * FROM customer_locations WHERE customer_id=? ORDER BY created_at DESC", x), all(c.env, `SELECT ${ORDER_COLS} ${ORDER_FROM} WHERE o.customer_id=? ORDER BY COALESCE(o.scheduled_start,o.created_at) DESC LIMIT 50`, x),
    all(c.env, "SELECT n.*,u.name author FROM customer_notes n LEFT JOIN users u ON u.id=n.author_id WHERE n.customer_id=? ORDER BY n.created_at DESC", x), all(c.env, "SELECT * FROM consent_records WHERE customer_id=? ORDER BY at DESC LIMIT 20", x), can(c, "whatsapp.read") ? all(c.env, "SELECT id,last_message_at,last_preview FROM conversations WHERE customer_id=?", x) : [],
    all(c.env, "SELECT s.*,p.name_en,p.name_ar FROM subscriptions s JOIN subscription_plans p ON p.id=s.plan_id WHERE s.customer_id=? ORDER BY s.created_at DESC", x), one(c.env, "SELECT * FROM loyalty_accounts WHERE customer_id=?", x),
    one(c.env, "SELECT COUNT(CASE WHEN status='completed' THEN 1 END) completed,COALESCE(SUM(CASE WHEN status='completed' THEN total_minor END),0) spent_minor,AVG(CASE WHEN status='completed' THEN total_minor END) average_minor,MIN(completed_at) first_at,MAX(completed_at) last_at,COALESCE(SUM(CASE WHEN status NOT IN ('draft','pending_confirmation','cancelled') THEN total_minor-paid_minor+refunded_minor END),0) outstanding_minor FROM orders WHERE customer_id=?", x),
    all(c.env, "SELECT i.name_en,i.name_ar,COUNT(*) n FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.customer_id=? AND o.status='completed' GROUP BY i.service_id ORDER BY n DESC LIMIT 3", x), all(c.env, "SELECT CAST(strftime('%H',scheduled_start/1000+14400,'unixepoch') AS INT) hour,COUNT(*) n FROM orders WHERE customer_id=? AND status='completed' AND scheduled_start IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 2", x), customerFacts(c)]);
  const f = facts.find((y) => y.id === x), rules = (await getSettings(c.env)).segment_rules;
  return { ...cu, about: cu.notes, vehicles, locations, orders, notes, consent, conversations: conv, subscriptions: subs, loyalty, stats: money ? stats : { completed: stats!.completed }, top_services: services, usual_hours: times.map((t) => t.hour), segments: f ? segmentsOf(f, c.now, rules) : [] as Segment[] };
});
r.patch("/customers/:id", { perm: "customers.write", summary: "Edit a customer", body: fields.partial() }, async (c, { param, body }) => { const cu = await one(c.env, "SELECT status FROM customers WHERE id=?", param("id")); if (!cu) throw notFound(); if (["merged", "erased"].includes(cu.status)) throw bad("customer_not_active"); const b = Object.fromEntries(Object.entries(row(body)).filter(([, v]) => v !== undefined)); if (Object.keys(b).length) await batch(c.env, [update(c.env, "customers", param("id"), { ...b, updated_at: c.now }), audit(c, "customer.update", "customer", param("id"), b)]); });
r.post("/customers/:id/notes", { perm: "customers.write", summary: "Add a note", body: z.object({ body: text(4000).min(1) }) }, async (c, { param, body }) => { await insert(c.env, "customer_notes", { id: uid("cnt"), created_at: c.now, customer_id: param("id"), author_id: c.actor.id, body: body.body }).run(); });
r.put("/customers/:id/consent", { perm: "customers.write", summary: "Record a consent or opt-out decision", body: z.object({ marketing: z.boolean().optional(), opted_out: z.boolean().optional(), source: z.enum(["verbal", "whatsapp", "written"]).default("verbal") }) }, async (c, { param, body }) => { if (!(await one(c.env, "SELECT 1 x FROM customers WHERE id=? AND status='active'", param("id")))) throw notFound(); await setConsent(c, param("id"), body, "staff:" + body.source); });
r.get("/customers/:id/export", { perm: "data.export", summary: "Everything held about a customer, as JSON" }, async (c, { param }) => new Response(JSON.stringify(await exportCustomer(c, param("id")), null, 2), { headers: { "content-type": "application/json", "content-disposition": 'attachment; filename="customer-export.json"' } }));
r.post("/customers/:id/erase", { perm: "data.erase", summary: "Erase personal data and keep anonymous financial records", body: z.object({ confirm: z.literal("ERASE") }) }, (c, { param }) => eraseCustomer(c, param("id")));
