/**
 * Fills a LOCAL development database with synthetic data through the real API, so every rule applies.
 * No real person, phone, price or boundary is used. Refuses any address that is not this computer.
 *   npm run dev            (one terminal; needs BOOTSTRAP_TOKEN in .dev.vars, see .dev.vars.example)
 *   npm run seed:dev       (another terminal)
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const BASE = process.env.SEED_URL ?? "http://localhost:8787", PERSIST = process.env.SEED_PERSIST ?? ".wrangler/state";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Synthetic data is only for a server on this computer.");
const vars = existsSync(".dev.vars") ? Object.fromEntries(readFileSync(".dev.vars", "utf8").split("\n").map((l) => l.match(/^(\w+)\s*=\s*"?([^"\r\n]*)"?/)).filter(Boolean).map((m) => [m[1], m[2]])) : {};
const TOKEN = process.env.BOOTSTRAP_TOKEN ?? vars.BOOTSTRAP_TOKEN, PASSWORD = process.env.SEED_PASSWORD ?? randomBytes(9).toString("base64url") + "-dev";
if (!TOKEN) throw new Error("BOOTSTRAP_TOKEN is missing. Copy .dev.vars.example to .dev.vars first.");

let seed = 20261201; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32), pick = (l) => l[Math.floor(rnd() * l.length)], int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
let cookie = "";
async function call(method, path, body, soft) {
  const r = await fetch(`${BASE}/api${path}`, { method, headers: { cookie, origin: BASE, "x-requested-with": "easyswift", "idempotency-key": crypto.randomUUID(), ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body) }), text = await r.text();
  if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
  if (!r.ok) { if (soft) return null; throw new Error(`${method} ${path} -> ${r.status} ${text.slice(0, 300)}`); }
  return text ? JSON.parse(text) : {};
}
const post = (p, b, soft) => call("POST", p, b, soft), rec = async (name, b) => (await post(`/records/${name}`, b)).id, csv = (rows) => [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","))].join("\n");
async function load(kind, rows) { let r = await post("/imports", { kind, csv: csv(rows), filename: `synthetic-${kind}.csv` }); while (r.next != null) r = await post("/imports", { kind, csv: csv(rows), offset: r.next, import_id: r.id }); if (r.failed) throw new Error(`${kind}: ${JSON.stringify(r.errors.slice(0, 3))}`); console.log(`  ${kind}: ${r.inserted}`); }
const HOUR = 3600_000, DAY = 24 * HOUR, dubai = (t) => new Date(t + 4 * HOUR).toISOString(), dayAt = (n) => dubai(Date.now() + n * DAY).slice(0, 10), ms = (day, hh, mm = 0) => Date.parse(`${day}T00:00:00Z`) - 4 * HOUR + (hh * 60 + mm) * 60_000;

await post("/auth/setup", { token: TOKEN, email: "owner@example.test", name: "المالك التجريبي", password: PASSWORD });
console.log("Owner created");
const roleUsers = {}; for (const [role, name] of [["operations_manager", "مدير العمليات التجريبي"], ["dispatcher", "المنسق التجريبي"], ["customer_support", "خدمة العملاء التجريبية"], ["finance_manager", "المدير المالي التجريبي"], ["analyst", "المحلل التجريبي"]]) roleUsers[role] = await post("/users", { email: `${role.replace("_", ".")}@example.test`, name, roles: [role] });

/* Catalogue: the published services come from migration 0004. Only the durations and material costs here are invented. */
const svc = {}; for (const [k, id, en, sedan, suv, min, mat] of [["basic", "svc_exterior", "Exterior wash", 3000, 3500, 30, 300], ["full", "svc_full", "Exterior and interior wash", 4500, 5000, 60, 600], ["gold", "svc_gold", "Gold package", 20000, 23000, 120, 2500], ["engine", "svc_engine", "Engine cleaning", 1500, 1500, 20, 200]]) { svc[k] = { id, en, price: { Sedan: sedan, SUV: suv } }; await call("PATCH", `/records/services/${id}`, { duration_min: min, material_cost_minor: mat }); }
/* Rough rectangles for testing. They are not business boundaries and stay unapproved. */
const box = (w, s, e, n) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
for (const [n, g, fee] of [["02", box(55.5, 24.13, 55.605, 24.3), 1000], ["03", box(55.605, 24.1, 55.7, 24.245), 500], ["04", box(55.7, 24.165, 55.782, 24.36), 500], ["05", box(55.782, 24.15, 55.86, 24.27), 500]]) await call("PATCH", `/geo/zones/zone_${n}`, { geometry: g, active: 1, travel_fee_minor: fee });
/* A made-up square so the visit rule can be tried out. The real boundary of Al Amrah is not in this repository. */
await call("PATCH", "/geo/zones/zone_al_amrah", { geometry: box(55.53, 24.215, 55.8, 24.3), active: 1, approved: 1 });
const van = await rec("fleet_vehicles", { name_en: "Test van 1", name_ar: "سيارة خدمة تجريبية ١", plate: "TEST 1", status: "active", daily_capacity: 16, fuel_l_per_100km: 11, next_maintenance_on: dayAt(12) });
await call("PUT", "/settings", { fuel_price_fils: 260, fuel_l_per_100km: 11, labour_cost_hour_minor: 2000, travel_fee_vat: "included", whatsapp_phone: "+971500000000", contact_email: "hello@example.test" });
for (const f of ["subscriptions", "loyalty", "referrals", "ai_assistant", "ai_whatsapp"]) await call("PUT", `/flags/${f}`, { enabled: true });

/* Crew */
const crew = []; for (const [k, name] of ["موظف تجريبي ١", "موظف تجريبي ٢", "موظف تجريبي ٣", "موظف تجريبي ٤", "موظف تجريبي ٥", "موظف تجريبي ٦"].entries()) { const id = await rec("employees", { name, phone: `05000090${k}0`, job_title: k % 2 ? "عامل غسيل" : "قائد فريق", zone_id: ["zone_04", "zone_04", "zone_03", "zone_03", "zone_02", "zone_02"][k], hired_on: "2025-02-01" }); crew.push(id); for (const weekday of [0, 1, 2, 3, 4, 6]) await rec("employee_schedules", { employee_id: id, weekday: String(weekday), start_time: "12:00", end_time: "00:00" }); }
const teams = []; for (const [k, name] of ["فريق الواحة", "فريق النخيل", "فريق السدرة"].entries()) { const id = await rec("teams", { name, leader_id: crew[k * 2], zone_id: ["zone_04", "zone_03", "zone_02"][k], daily_capacity: 12, ...(k ? {} : { fleet_vehicle_id: van }) }); teams.push(id); for (const e of crew.slice(k * 2, k * 2 + 2)) await rec("team_members", { team_id: id, employee_id: e }); }
const field = await post("/users", { email: "field@example.test", name: "موظف تجريبي ١", roles: ["employee"], employee_id: crew[0] });

/* History through the importer */
const districts = (await call("GET", "/records/districts?limit=100")).rows.filter((d) => d.lat && d.lng > 55.5), weight = districts.flatMap((d) => Array(["dst_12", "dst_20", "dst_08", "dst_07"].includes(d.id) ? 6 : ["dst_22", "dst_18"].includes(d.id) ? 1 : 2).fill(d));
const people = Array.from({ length: 130 }, (_, k) => ({ name: `${pick(["عميل", "عميلة"])} تجريبي ${String(k + 1).padStart(3, "0")}`, phone: `0500${String(100001 + k)}`, language: k % 6 ? "ar" : "en", source: pick(["whatsapp", "whatsapp", "phone", "instagram", "referral", "google"]), home: pick(weight), usual: pick(["basic", "basic", "full", "full", "gold"]), gap: int(9, 45), first: int(0, 95) }));
const near = (d) => ({ lat: (d.lat + (rnd() - 0.5) * 0.012).toFixed(5), lng: (d.lng + (rnd() - 0.5) * 0.012).toFixed(5) });
for (const p of people) Object.assign(p, near(p.home), { car: pick([["Toyota", "Land Cruiser", "SUV"], ["Nissan", "Patrol", "SUV"], ["Toyota", "Camry", "Sedan"], ["Lexus", "ES", "Sedan"], ["Ford", "Explorer", "SUV"]]) });
await load("customers", people.map(({ name, phone, language, source }) => ({ name, phone, language, source })));
await load("vehicles", people.map((p, k) => ({ customer_phone: p.phone, make: p.car[0], model: p.car[1], category: p.car[2], color: pick(["أبيض", "أسود", "فضي", "رمادي"]), plate: `T ${10001 + k}` })));
await load("addresses", people.map((p) => ({ customer_phone: p.phone, label: "المنزل", address: `عنوان تجريبي، ${p.home.name_ar}`, lat: p.lat, lng: p.lng })));
const past = []; for (const p of people) for (let d = 110 - p.first; d > 0; d -= Math.max(4, Math.round(p.gap * (0.6 + rnd() * 0.8)))) past.push({ p, d, s: rnd() < 0.8 ? p.usual : pick(["basic", "full", "engine"]), st: rnd() < 0.07 ? "cancelled" : "completed" });
past.sort((a, b) => b.d - a.d);
const orders = past.map(({ p, d, s, st }, k) => ({ external_ref: `T-${k + 1}`, customer_phone: p.phone, service: svc[s].en, date: dayAt(-d), time: `${String(pick([12, 13, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20])).padStart(2, "0")}:${pick(["00", "30"])}`, status: st, total: (svc[s].price[p.car[2]] / 100).toFixed(2), address: `عنوان تجريبي، ${p.home.name_ar}`, lat: p.lat, lng: p.lng }));
await load("orders", orders);
const due = orders.map((o, k) => ({ o, d: past[k].d })).filter(({ o, d }) => o.status === "completed" && !(d < 8 && rnd() < 0.12)); await load("payments", due.map(({ o }) => ({ order_ref: o.external_ref, amount: o.total, method: pick(["cash", "cash", "card", "bank_transfer"]), date: o.date })));
await load("expenses", Array.from({ length: 16 }, (_, w) => [["Fuel", int(280, 420), "وقود تجريبي"], ["Cleaning materials", int(120, 260), "مواد تجريبية"], ...(w % 4 ? [] : [["Employee expenses", 3800, "رواتب تجريبية"], ["Software", 120, "اشتراك تجريبي"], ["Marketing", int(150, 400), "إعلان تجريبي"]])].map(([category, amount, description], k) => ({ category, amount, date: dayAt(-w * 7 - k), method: "card", description: `${description} ${w + 1}` }))).flat());

/* Field times, crews and sources for imported history: the importer does not carry them */
const list = (l) => l.map((x) => `'${x}'`), one = (l) => `CASE abs(random())%${l.length} ${l.map((x, k) => `WHEN ${k} THEN ${x}`).join(" ")} END`; mkdirSync(".wrangler", { recursive: true });
writeFileSync(".wrangler/seed.sql", `UPDATE orders SET team_id=CASE zone_id WHEN 'zone_04' THEN '${teams[0]}' WHEN 'zone_05' THEN '${teams[0]}' WHEN 'zone_03' THEN '${teams[1]}' ELSE '${teams[2]}' END, vehicle_id=(SELECT id FROM vehicles v WHERE v.customer_id=orders.customer_id LIMIT 1), source=${one(list(["whatsapp", "whatsapp", "whatsapp", "phone", "website", "walk_in"]))}, travel_distance_m=2500+abs(random())%14000, travel_duration_s=420+abs(random())%1500, created_at=scheduled_start-3600000*(4+abs(random())%60) WHERE source='import';
UPDATE orders SET arrived_at=scheduled_start+60000*(abs(random())%26-8), completed_at=scheduled_end+60000*(abs(random())%30-5), rating=${one(["5", "5", "5", "4", "4", "3", "NULL", "NULL", "NULL"])} WHERE status='completed' AND arrived_at IS NULL;
UPDATE orders SET departed_at=arrived_at-travel_duration_s*1000, started_at=arrived_at+240000, washed_at=completed_at-300000 WHERE status='completed' AND departed_at IS NULL;
UPDATE orders SET cancelled_at=scheduled_start-7200000, cancel_reason=${one(list(["العميل غيّر الموعد", "العميل لم يرد", "الطقس", "خارج وقت العمل"]))} WHERE status='cancelled';
UPDATE customers SET created_at=COALESCE((SELECT MIN(created_at) FROM orders o WHERE o.customer_id=customers.id),created_at), marketing_consent=abs(random())%2;
UPDATE users SET must_change_password=0;`);
execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local", "--persist-to", PERSIST, "--file", ".wrangler/seed.sql"], { stdio: ["ignore", "ignore", "inherit"] });

/* Work for today and the coming days */
const customers = (await call("GET", "/customers?limit=100")).rows, now = Date.now(), start = Math.max(ms(dayAt(0), 12), Math.ceil((now + 20 * 60_000) / (30 * 60_000)) * 30 * 60_000), today = []; for (let t = start; t <= ms(dayAt(0), 22) && today.length < 14; t += 60 * 60_000) today.push(t);
const slots = [...today.map((t) => [t, 0]), ...[1, 2, 3, 4].flatMap((n) => [12, 14, 16, 18, 20].map((h) => [ms(dayAt(n), h), n]))], made = [];
for (const [k, [at, n]] of slots.entries()) {
  const c = customers[k], full = await call("GET", `/customers/${c.id}`), home = full.locations[0], o = await post("/orders", { customer_id: c.id, vehicles: [{ vehicle_id: full.vehicles[0]?.id, items: [{ service_id: svc[k % 3 ? "basic" : "full"].id, qty: 1 }] }, ...(k % 4 === 1 ? [1, 2].map((x) => ({ vehicle_category_id: "vcat_sedan", label: `سيارة إضافية ${x}`, items: [{ service_id: svc.basic.id, qty: 1 }] })) : [])], address: home?.address, lat: k % 11 === 5 ? null : home?.lat, lng: k % 11 === 5 ? null : home?.lng, scheduled_start: at, source: pick(["whatsapp", "phone", "manual"]), allow_duplicate: true }, true); if (!o) continue;
  made.push(o.id); if (k % 7 === 6) continue; if (k % 4 === 2) await post(`/orders/${o.id}/exception`, { value: "allow", reason: "استثناء تجريبي" }, true); if (k % 8 === 3) await call("PUT", `/orders/${o.id}/travel-fee`, { amount_minor: 1500, reason: "مسافة تجريبية" }, true); await post(`/orders/${o.id}/status`, { to: "confirmed" }, true); if (k % 5 === 4) continue;
  await post(`/orders/${o.id}/schedule`, { start: at }, true); if (k % 6 !== 3) await post(`/orders/${o.id}/assign`, { team_id: teams[k % 3] }, true);
  if (n === 0 && k < 4) for (const to of ["on_the_way", "arrived", "washing", "quality_check"].slice(0, 4 - k)) await post(`/orders/${o.id}/status`, { to }, true);
}
/* Chats, stock, plans */
const chat = (from, name, text, extra = {}) => post("/dev/whatsapp/inbound", { from, name, text, ...extra }); await chat("971500200001", "عميل واتساب تجريبي", "السلام عليكم، أريد غسيل كامل باجر الساعة 5 العصر لسيارة لاندكروزر"); await chat("971500200001", "عميل واتساب تجريبي", undefined, { lat: 24.2509, lng: 55.7355 }); await chat("971500200002", "Test WhatsApp Customer", "Hi, how much is a full wash for a sedan?"); await chat("971500200003", "عميلة واتساب تجريبية", "أبغي ألغي موعدي اليوم");
const supplier = await rec("suppliers", { name: "مورد تجريبي", phone: "0500009990" }); for (const [en, ar, unit, reorder, qty, use] of [["Test shampoo", "شامبو تجريبي", "L", 10, 40, 0.2], ["Test microfibre", "مناشف تجريبية", "pcs", 30, 25, 0.1], ["Test wax", "شمع تجريبي", "L", 3, 12, 0.05]]) { const id = await rec("inventory_items", { name_en: en, name_ar: ar, unit, kind: "consumable", reorder_at: reorder, usage_per_order: use, supplier_id: supplier }); await post("/stock/purchases", { item_id: id, supplier_id: supplier, qty, total_minor: qty * 900, purchased_on: dayAt(-3), record_expense: false }); await post("/stock/movements", { item_id: id, kind: "allocate", qty: 4, team_id: teams[0] }); }
await rec("equipment", { name: "ماكينة ضغط تجريبية", serial: "TEST-1", team_id: teams[0], status: "assigned", cost_minor: 120000, next_maintenance_on: dayAt(5) });
const plan = await rec("subscription_plans", { name_en: "Test plan", name_ar: "باقة تجريبية", credits: 4, price_minor: 14000, period: "prepaid", valid_days: 30, service_id: svc.basic.id }); const holder = await call("GET", `/customers/${customers[40].id}`); await post("/subscriptions", { customer_id: holder.id, plan_id: plan, vehicle_ids: [holder.vehicles[0].id] }, true);
await rec("quick_replies", { title: "ترحيب", body_ar: "أهلاً بك في إيزي سويفت، كيف يمكننا مساعدتك؟", body_en: "Welcome to EasySwift. How can we help?" }); await rec("message_templates", { name: "test_reminder", language: "ar", category: "utility", purpose: "booking_reminder", body: "تذكير بموعدك {{1}}", approval: "approved" });
await rec("campaigns", { name: "حملة تجريبية", channel: "instagram", tracking_code: "TEST1", starts_on: dayAt(-20), budget_minor: 50000, status: "active" }); await rec("promotions", { code: "TEST10", name: "عرض تجريبي", kind: "percent", value: 10, starts_on: dayAt(-20) }); await rec("rewards", { name_en: "Test reward", name_ar: "مكافأة تجريبية", points: 100, value_minor: 2000 });
await post("/reports", { kind: "weekly", language: "ar" }, true);
/* Agent: conversations answered by the built-in analyst, drafts and one open request. No provider is contacted. */
// Enqueue the complete sample set before polling. A second send during a
// one-message local queue flush could previously stall the next fixture.
const ai = [], samples = [];
for (const text of ["كيف كان أداء اليوم؟", "حلل الثلاث أشهر الماضية: هل نحتاج سيارة خدمة ثانية؟", "اكتب خطة محتوى لمدة 30 يوماً"]) {
  samples.push(await post("/ai/messages", { text, model: "local:analyst" }));
}
for (const sample of samples) {
  const until = Date.now() + 90_000;
  for (;;) {
    const task = await call("GET", `/ai/tasks/${sample.task_id}`);
    if (task.status === "completed") break;
    if (!["created", "planning", "running", "verifying"].includes(task.status) || Date.now() >= until) throw new Error(`Local analyst stopped at ${task.status} for ${sample.task_id}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  ai.push(`c/${sample.conversation_id}`);
}
for (const [kind, title, format] of [["image", "إعلان الباقة الشهرية", "post"], ["video", "فيديو قصير تجريبي", "reel"]]) ai.push(`studio/${(await post("/ai/projects", { kind, title, format, ...(kind === "video" ? { seconds: 15 } : {}) })).id}`);
await call("POST", `/ai/${ai[3].replace("studio", "projects")}/compose`, {});
await post("/ai/memory", { category: "marketing", title: "أسلوب الرسائل", body: "رسائل قصيرة ومهذبة وبدون مبالغة." });
writeFileSync(process.env.SEED_OUT ?? ".wrangler/seed.json", JSON.stringify({ ai, password: PASSWORD, field: field.temporary_password, roles: Object.fromEntries(Object.entries(roleUsers).map(([k, v]) => [k, v.temporary_password])), teams, crew, services: Object.fromEntries(Object.entries(svc).map(([k, v]) => [k, v.id])), orders: made }));
console.log(`Upcoming orders: ${made.length}\nSign in: owner@example.test  password: ${PASSWORD}\nTeam portal: field@example.test  password: ${field.temporary_password}`);
