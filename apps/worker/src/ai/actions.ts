import type { Permission } from "@easyswift/shared/access";
import { dayOf } from "@easyswift/shared/time";
import { SETTINGS, type SettingKey } from "@easyswift/shared/settings";
import { writeXlsx } from "@easyswift/shared/xlsx";
import { normalizePhone } from "@easyswift/shared/phone";
import { all, audit, bad, batch, can, conflict, guard, guarded, insert, one, run, uid, update, type Row } from "../lib";
import { loadActor } from "../auth";
import { getOrder, transition } from "../services/orders";
import { getSettings, saveSettings } from "../services/settings";
import { ruleOn, setTravelFee } from "../services/visits";
import { eligible } from "./campaigns";
import { register, type Check } from "./approvals";
import { saveArtifact } from "./files";
import { must } from "./core";

/* Changes to the business itself. The agent can write the proposal; only a person's approval runs it, with that person's own permissions.
   Payments, refunds and deletions are deliberately missing: there is no such action to approve. */
const aed = (m: number | null | undefined) => (m == null ? "—" : `AED ${(m / 100).toFixed(2)}`), ok = (code: string, v = true, detail?: string | number | null): Check => ({ code, ok: v, detail });
const int = (v: unknown, min: number, max: number, field: string) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw bad("validation", [{ path: field, message: `${min}-${max}` }]); return n; };
const why = (i: Row) => { const r = String(i.reason ?? "").trim().slice(0, 300); if (r.length < 3) throw bad("reason_required"); return r; };

register("spend.authorize", {
  needs: ["ai.use"], editable: ["cap_micros"],
  async prepare(c, i) { const t = await must(c.env, "SELECT id,goal,status FROM ai_tasks WHERE id=?", i.task_id), cap = int(i.cap_micros, 1, 100_000_000, "cap_micros"); return { payload: { task_id: t.id, cap_micros: cap }, preview: { title_en: "Allow this task to spend up to a limit", title_ar: "السماح لهذه المهمة بالصرف حتى حد معين", content: [{ label: "task", text: t.goal }], cost_micros: cap, cost_note: "cap", affects: [{ type: "ai_task", id: t.id, label: t.goal }], checks: [ok("task_open", !["completed", "failed", "cancelled"].includes(t.status)), ok("one_task_only")], impact_en: "The AI provider may charge up to this amount for this task only. The task stops when it is reached.", impact_ar: "قد يخصم مزود الذكاء الاصطناعي حتى هذا المبلغ لهذه المهمة فقط، وتتوقف المهمة عند بلوغه." } }; },
  async execute(c, x) { if (!(await run(c.env, "UPDATE ai_tasks SET spend_cap_micros=?,updated_at=? WHERE id=? AND status NOT IN ('completed','failed','cancelled')", x.cap_micros, Date.now(), x.task_id))) throw conflict("task_closed"); return { cap_micros: x.cap_micros }; },
});
register("order.confirm", {
  needs: ["ai.use", "orders.write"], editable: [],
  async prepare(c, i) { const o = await getOrder(c, i.order_id), cu = await one(c.env, "SELECT name FROM customers WHERE id=?", o.customer_id); return { payload: { order_id: o.id, version: o.version, total_minor: o.total_minor, start: o.scheduled_start }, preview: { title_en: `Confirm booking ${o.ref}`, title_ar: `تأكيد الحجز ${o.ref}`, content: [{ label: "customer", text: cu?.name ?? "" }, { label: "total", text: aed(o.total_minor) }, { label: "cars", text: String(o.vehicle_count) }], affects: [{ type: "order", id: o.id, label: o.ref }], checks: [ok("status_allows", ["draft", "pending_confirmation"].includes(o.status), o.status), ok("minimum_cars", o.rule_exception || o.vehicle_count >= o.required_vehicles, `${o.vehicle_count}/${o.required_vehicles}`), ok("area_known", o.area_status !== "review" || !!o.area_reviewed)], impact_en: "The booking becomes a promise to the customer.", impact_ar: "يصبح الحجز التزاماً أمام العميل." } }; },
  async execute(c, x) { await transition(c, x.order_id, "confirmed", { version: x.version }); return { order: x.order_id }; },
});
register("order.travel_fee", {
  needs: ["ai.use", "orders.travel_fee"], editable: ["amount_minor", "reason"],
  async prepare(c, i) { const o = await getOrder(c, i.order_id), amount = int(i.amount_minor, 0, 100_000, "amount_minor"), reason = why(i), s = await getSettings(c.env); return { payload: { order_id: o.id, version: o.version, from_minor: o.travel_fee_minor, amount_minor: amount, reason }, preview: { title_en: `Travel fee for ${o.ref}`, title_ar: `رسوم الانتقال للحجز ${o.ref}`, content: [{ label: "before", text: aed(o.travel_fee_minor) }, { label: "after", text: aed(amount) }, { label: "reason", text: reason }], affects: [{ type: "order", id: o.id, label: o.ref }], checks: [ok("status_allows", !["completed", "cancelled"].includes(o.status), o.status), ok("travel_vat_decided", amount === 0 || !s.vat_enabled || s.travel_fee_vat !== "unset")], impact_en: "The customer's total changes.", impact_ar: "يتغير المبلغ المطلوب من العميل." } }; },
  async execute(c, x) { await setTravelFee(c, x.order_id, { amount_minor: x.amount_minor, reason: x.reason, version: x.version }); return { order: x.order_id }; },
});
register("price.change", {
  needs: ["ai.use", "catalog.write"], editable: ["price_minor", "effective_from"],
  async prepare(c, i) {
    const s = await must(c.env, "SELECT id,name_en,name_ar FROM services WHERE id=? AND active=1", i.service_id), cat = i.vehicle_category_id ? await must(c.env, "SELECT id,name_en FROM vehicle_categories WHERE id=?", i.vehicle_category_id) : null, price = int(i.price_minor, 0, 10_000_000, "price_minor"), from = String(i.effective_from ?? dayOf(c.now)); if (!/^\d{4}-\d\d-\d\d$/.test(from)) throw bad("validation", [{ path: "effective_from", message: "date" }]);
    const cur = await one(c.env, "SELECT price_minor FROM service_prices WHERE service_id=?1 AND vehicle_category_id IS ?2 AND effective_from<=?3 AND (effective_to IS NULL OR effective_to>=?3) ORDER BY effective_from DESC,created_at DESC LIMIT 1", s.id, cat?.id ?? null, from), old = cur?.price_minor ?? null;
    return { payload: { service_id: s.id, vehicle_category_id: cat?.id ?? null, from_minor: old, price_minor: price, effective_from: from }, preview: { title_en: `New price: ${s.name_en}${cat ? ` · ${cat.name_en}` : ""}`, title_ar: `سعر جديد: ${s.name_ar}`, content: [{ label: "before", text: aed(old) }, { label: "after", text: aed(price) }, { label: "from", text: from }], affects: [{ type: "service", id: s.id, label: s.name_en }], checks: [ok("starts_today_or_later", from >= dayOf(c.now)), ok("price_differs", price !== old)], impact_en: "Applies to bookings from that day. Existing bookings keep the price they were sold at. The public price list changes too.", impact_ar: "يسري على الحجوزات من ذلك اليوم. الحجوزات السابقة تبقى بسعرها. وتتغير قائمة الأسعار في الموقع." } };
  },
  async execute(c, x) { const id = uid("ser"); await batch(c.env, [insert(c.env, "service_prices", { id, created_at: c.now, updated_at: c.now, service_id: x.service_id, vehicle_category_id: x.vehicle_category_id, price_minor: x.price_minor, effective_from: x.effective_from }), audit(c, "service_prices.create", "service_prices", id, { service_id: x.service_id, price_minor: x.price_minor, from_minor: x.from_minor })]); return { price: id }; },
});
const CUSTOMER = ["name", "phone", "language", "source"] as const;
register("customer.update", {
  needs: ["ai.use", "customers.write"], editable: ["name", "phone", "language", "source"],
  async prepare(c, i) {
    const cu = await must(c.env, "SELECT * FROM customers WHERE id=?", i.customer_id), next: Row = {}; for (const k of CUSTOMER) if (i[k] !== undefined && i[k] !== null) next[k] = String(i[k]).trim().slice(0, 200); if (next.phone) { const p = normalizePhone(next.phone); if (!p) throw bad("validation", [{ path: "phone", message: "phone" }]); next.phone = p; } if (next.language && !["ar", "en"].includes(next.language)) throw bad("validation", [{ path: "language", message: "ar|en" }]);
    const ch = CUSTOMER.filter((k) => next[k] !== undefined && next[k] !== cu[k]), taken = next.phone ? await one(c.env, "SELECT id FROM customers WHERE phone=? AND id<>?", next.phone, cu.id) : null; if (!ch.length) throw bad("nothing_to_change");
    return { payload: { customer_id: cu.id, before: Object.fromEntries(ch.map((k) => [k, cu[k]])), after: Object.fromEntries(ch.map((k) => [k, next[k]])) }, preview: { title_en: `Correct customer ${cu.name}`, title_ar: `تصحيح بيانات العميل ${cu.name}`, content: ch.map((k) => ({ label: k, text: `${cu[k] ?? "—"} → ${next[k]}` })), affects: [{ type: "customer", id: cu.id, label: cu.name }], checks: [ok("customer_active", cu.status === "active"), ok("phone_free", !taken)], impact_en: "The customer record changes. Consent settings are not touched.", impact_ar: "يتغير سجل العميل دون المساس بموافقاته." } };
  },
  async execute(c, x) { await batch(c.env, [update(c.env, "customers", x.customer_id, { ...x.after, updated_at: c.now }), audit(c, "customer.update", "customer", x.customer_id, x.after)]); return { customer: x.customer_id }; },
});
/** The agent may never propose a change to its own limits, to privacy rules, or to where the system sends data. */
const LOCKED = (k: string) => { const d = SETTINGS[k as SettingKey]; return !d || ["ai", "privacy"].includes(d.group) || /url|domain|phone|email|trn|license|legal/.test(k); };
register("settings.update", {
  needs: ["ai.use", "settings.write"], editable: ["value"],
  async prepare(c, i) { const k = String(i.key); if (LOCKED(k)) throw bad("setting_locked", { key: k }); const r = SETTINGS[k as SettingKey].schema.safeParse(i.value); if (!r.success) throw bad("validation", [{ path: k, message: r.error.issues[0]?.message }]); const cur = (await getSettings(c.env))[k as SettingKey]; return { payload: { key: k, from: cur, value: r.data }, preview: { title_en: `Change setting: ${k}`, title_ar: `تغيير إعداد: ${k}`, content: [{ label: "before", text: JSON.stringify(cur) }, { label: "after", text: JSON.stringify(r.data) }], affects: [{ type: "setting", id: k, label: k }], checks: [ok("value_differs", JSON.stringify(cur) !== JSON.stringify(r.data))], impact_en: "Applies to the whole business from now on. Completed bookings do not change.", impact_ar: "يسري على العمل كله من الآن. لا تتغير الحجوزات المكتملة." } }; },
  async execute(c, x) { await saveSettings(c, { [x.key]: x.value }); return { setting: x.key }; },
});
register("rule.update", {
  needs: ["ai.use", "geo.write"], editable: ["min_inside", "min_outside"],
  async prepare(c, i) { const r = await ruleOn(c, dayOf(c.now)); if (!r) throw bad("rule_missing"); const a = int(i.min_inside ?? r.min_inside, 1, 50, "min_inside"), b = int(i.min_outside ?? r.min_outside, 1, 50, "min_outside"); return { payload: { rule_id: r.id, updated_at: r.updated_at, min_inside: a, min_outside: b }, preview: { title_en: "Change the minimum cars per visit", title_ar: "تغيير الحد الأدنى للسيارات في الزيارة", content: [{ label: "inside", text: `${r.min_inside} → ${a}` }, { label: "outside", text: `${r.min_outside} → ${b}` }], affects: [{ type: "geo_rule", id: r.id, label: r.name_en }], checks: [ok("value_differs", a !== r.min_inside || b !== r.min_outside)], impact_en: "New bookings are checked against the new minimum. Bookings already confirmed do not change.", impact_ar: "تُفحص الحجوزات الجديدة على الحد الجديد. الحجوزات المؤكدة لا تتغير." } }; },
  async execute(c, x) {
    const r = await must(c.env, "SELECT * FROM geo_rules WHERE id=?", x.rule_id), { id: _i, ...copy } = r, today = dayOf(c.now), id = uid("geo"); // the old rule stays as history, closed the day before
    await guarded(c.env, [guard(c.env, "SELECT 1 FROM geo_rules WHERE id=? AND updated_at=?", r.id, x.updated_at)], [update(c.env, "geo_rules", r.id, r.effective_from < today ? { effective_to: dayOf(c.now - 86400_000), updated_at: c.now } : { active: 0, updated_at: c.now }), insert(c.env, "geo_rules", { ...copy, id, min_inside: x.min_inside, min_outside: x.min_outside, effective_from: today, effective_to: null, active: 1, created_at: c.now, updated_at: c.now }), audit(c, "geo_rules.replace", "geo_rules", id, { from: r.id, min_inside: x.min_inside, min_outside: x.min_outside })]); return { rule: id };
  },
});
register("plan.create", {
  needs: ["ai.use", "growth.write"], editable: ["name_en", "name_ar", "credits", "price_minor", "valid_days", "max_vehicles"],
  async prepare(c, i) { const p = { name_en: String(i.name_en ?? "").trim().slice(0, 120), name_ar: String(i.name_ar ?? "").trim().slice(0, 120), credits: int(i.credits, 1, 200, "credits"), price_minor: int(i.price_minor, 0, 10_000_000, "price_minor"), valid_days: int(i.valid_days ?? 30, 1, 730, "valid_days"), max_vehicles: int(i.max_vehicles ?? 1, 1, 50, "max_vehicles") }; if (!p.name_en || !p.name_ar) throw bad("validation", [{ path: "name", message: "required" }]); const twin = await one(c.env, "SELECT 1 x FROM subscription_plans WHERE active=1 AND (name_en=? OR name_ar=?)", p.name_en, p.name_ar); return { payload: p, preview: { title_en: `New subscription plan: ${p.name_en}`, title_ar: `باقة اشتراك جديدة: ${p.name_ar}`, content: [{ label: "price", text: aed(p.price_minor) }, { label: "washes", text: String(p.credits) }, { label: "days", text: String(p.valid_days) }, { label: "cars", text: String(p.max_vehicles) }], checks: [ok("name_free", !twin)], impact_en: "The plan can be sold at once and appears on the website. Existing subscriptions do not change.", impact_ar: "يمكن بيع الباقة فوراً وتظهر في الموقع. الاشتراكات الحالية لا تتغير." } }; },
  async execute(c, x) { const id = uid("sub"); await batch(c.env, [insert(c.env, "subscription_plans", { id, created_at: c.now, updated_at: c.now, ...x }), audit(c, "subscription_plans.create", "subscription_plans", id, x)]); return { plan: id }; },
});
register("data.export", {
  needs: ["ai.use", "customers.read", "data.export"], editable: [],
  async prepare(c, i) { const aud = { inactive_days: i.inactive_days ?? undefined, segment: i.segment ?? undefined, zone_id: i.zone_id ?? null }, e = await eligible(c, aud); return { payload: { audience: aud as Row, ids: e.people.map((p) => p.id), language: i.language === "en" ? "en" : "ar" }, preview: { title_en: "Export a customer list with phone numbers", title_ar: "تصدير قائمة عملاء مع أرقام الهواتف", recipient_count: e.people.length, recipients: e.people.map((p) => ({ id: p.id, name: p.name, language: p.language })), excluded: e.excluded, checks: [ok("has_recipients", e.people.length > 0, e.people.length), ok("private_storage")], impact_en: "A file with personal data is saved for the person who asked. Nobody else can open it.", impact_ar: "يُحفظ ملف فيه بيانات شخصية لصاحب الطلب فقط ولا يفتحه غيره." } }; },
  async execute(c, x, a) {
    const who = { ...c, actor: (await loadActor(c.env, a.requested_by))! }; if (!can(who, "data.export" as Permission)) throw bad("forbidden"); const ar = x.language === "ar", rows = await all(c.env, "SELECT name,phone,language FROM customers WHERE id IN (SELECT value FROM json_each(?)) ORDER BY name", JSON.stringify(x.ids));
    const f = await saveArtifact(who, { kind: "xlsx", title: ar ? "قائمة العملاء" : "Customer list", conversation_id: a.conversation_id, task_id: a.task_id, permission: "customers.read", bytes: writeXlsx([{ name: ar ? "العملاء" : "Customers", rtl: ar, rows: [ar ? ["الاسم", "الهاتف", "اللغة"] : ["Name", "Phone", "Language"], ...rows.map((r) => [r.name, r.phone, r.language])] }]) }); await audit(c, "data.export", "customer", null, { rows: rows.length, approval: a.id }).run(); return { artifact: f.id, media_id: f.media_id, rows: rows.length };
  },
});
