import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FEATURE_FLAGS, FLAG_DEFAULTS, PERMISSIONS, ROLE_PERMISSIONS, ROLES } from "@easyswift/shared/access";
import { APPROVAL_STATUSES, BUDGET_SCOPES, MEMORY_CATEGORIES, TASK_STATUSES } from "@easyswift/shared/ai";
import { extractBooking, extractedStart } from "@easyswift/shared/extract";
import { approxTravel, areaKm2, bbox, CORRIDOR_VIEW, fuelCostMinor, geometryError, haversine, inUae, nearestDistrict, parseMapLink, pointInGeometry, resolveZone, validCoords, type Geometry } from "@easyswift/shared/geo";
import { actionKeys, DICTIONARY, t } from "@easyswift/shared/i18n";
import { batchOrders, csvCell, fillDays, forecastDaily, parseAed, parseCsv, segmentsOf, toCsv } from "@easyswift/shared/insight";
import { canTransition, computeTotals, FIELD_NEXT, nextStatuses, ORDER_STATUSES, overrideStatuses, paymentStatus, slotsFor, STATUS_COLOR } from "@easyswift/shared/orders";
import { maskPhone, normalizePhone } from "@easyswift/shared/phone";
import { RESOURCES, resourceSchema } from "@easyswift/shared/resources";
import { SETTINGS } from "@easyswift/shared/settings";
import { addDays, at, dayOf, dayStart, daysBetween, isDay, resolveRange, timeOf, weekday } from "@easyswift/shared/time";

const line = (unit_minor: number, qty = 1, taxable = true) => ({ unit_minor, qty, taxable });
describe("pricing", () => {
  const base = { travel_fee_minor: 0, vat_bp: 0, prices_include_vat: false };
  it("adds lines, travel and VAT in whole fils", () => {
    expect(computeTotals({ ...base, lines: [line(5000, 2), line(1500)], travel_fee_minor: 1000, vat_bp: 500 })).toEqual({ subtotal_minor: 11500, travel_fee_minor: 1000, discount_minor: 0, tax_minor: 625, total_minor: 13125 });
  });
  it("takes VAT out of inclusive prices instead of adding it", () => {
    const r = computeTotals({ ...base, lines: [line(10500)], vat_bp: 500, prices_include_vat: true }); expect(r).toMatchObject({ tax_minor: 500, total_minor: 10500 });
  });
  it("never discounts below zero and ignores a promo under its minimum", () => {
    expect(computeTotals({ ...base, lines: [line(5000)], discount_minor: 9000, travel_fee_minor: 700 })).toMatchObject({ discount_minor: 5000, total_minor: 700 });
    expect(computeTotals({ ...base, lines: [line(5000)], promo: { kind: "percent", value: 1000, min_order_minor: 6000 } }).discount_minor).toBe(0);
    expect(computeTotals({ ...base, lines: [line(6000)], promo: { kind: "percent", value: 1000, min_order_minor: 6000 } }).discount_minor).toBe(600);
  });
  it("taxes only the taxable share after discount", () => {
    expect(computeTotals({ ...base, lines: [line(6000), line(4000, 1, false)], discount_minor: 1000, vat_bp: 500 }).tax_minor).toBe(270);
  });
  it("refuses fractions, negatives and zero quantity", () => { for (const l of [line(1.5), line(-1), line(1, 0)]) expect(() => computeTotals({ ...base, lines: [l] })).toThrow(RangeError); });
  it("derives the payment status from money alone", () => {
    expect([paymentStatus(100, 0, 0), paymentStatus(100, 40, 0), paymentStatus(100, 100, 0), paymentStatus(100, 100, 100), paymentStatus(100, 100, 30), paymentStatus(0, 0, 0)]).toEqual(["unpaid", "partial", "paid", "refunded", "partial", "unpaid"]);
  });
});
describe("order lifecycle", () => {
  it("walks from draft to completed and stops there", () => {
    const path = ["draft", "pending_confirmation", "confirmed", "scheduled", "assigned", "on_the_way", "arrived", "washing", "quality_check", "completed"] as const;
    for (let i = 1; i < path.length; i++) expect(canTransition(path[i - 1]!, path[i]!)).toBe(true);
    for (const s of ORDER_STATUSES) { expect(canTransition("completed", s, true)).toBe(false); expect(STATUS_COLOR[s]).toMatch(/^#/); }
    expect(canTransition("draft", "assigned")).toBe(false); expect(nextStatuses("cancelled")).toEqual([]); expect(canTransition("cancelled", "draft")).toBe(false); expect(canTransition("cancelled", "draft", true)).toBe(true);
  });
  it("lets field staff only move forward", () => { for (const [a, b] of Object.entries(FIELD_NEXT)) { expect(canTransition(a as "assigned", b!)).toBe(true); expect(b).not.toBe("cancelled"); } expect(overrideStatuses("completed")).toEqual([]); });
  it("covers partial slots at both ends", () => { const s = at("2026-01-05", "10:05"); expect(slotsFor(s, s + 30 * 60_000)).toHaveLength(3); expect(() => slotsFor(s, s)).toThrow(); });
});
describe("phones", () => {
  it.each([["0501234567", "+971501234567"], ["٠٥٠ ١٢٣ ٤٥٦٧", "+971501234567"], ["00971 50 123 4567", "+971501234567"], ["971501234567", "+971501234567"], ["+971 (0)50-123-4567", "+971501234567"], ["037654321", "+97137654321"], ["+96512345678", "+96512345678"]])("%s", (a, b) => expect(normalizePhone(a)).toBe(b));
  it.each(["", "12", "0501234", "+97150123", "hello", null, undefined])("rejects %s", (a) => expect(normalizePhone(a)).toBeNull());
  it("masks", () => expect(maskPhone("+971501234567")).toBe("+9715•••567"));
});
describe("time in Dubai", () => {
  it("puts the day boundary at 20:00 UTC", () => { expect(dayOf(Date.UTC(2026, 0, 1, 19, 59))).toBe("2026-01-01"); expect(dayOf(Date.UTC(2026, 0, 1, 20, 0))).toBe("2026-01-02"); expect(timeOf(at("2026-03-01", "17:30"))).toBe("17:30"); expect(dayStart("2026-01-02")).toBe(Date.UTC(2026, 0, 1, 20)); });
  it("handles month ends, leap days and bad days", () => { expect(addDays("2028-02-28", 1)).toBe("2028-02-29"); expect(addDays("2026-12-31", 1)).toBe("2027-01-01"); expect([isDay("2026-02-29"), isDay("2026-2-1"), isDay("2028-02-29")]).toEqual([false, false, true]); expect(weekday("2026-01-04")).toBe(0); expect(daysBetween("2026-01-01", "2026-02-01")).toBe(31); });
  it("compares each preset with an equal period before it", () => {
    const now = at("2026-05-20", "12:00");
    for (const p of ["today", "yesterday", "last7", "last30", "month", "quarter", "year", "prev_month"] as const) { const { range: r, previous: q } = resolveRange(p, now); expect(daysBetween(r.from, r.to)).toBe(daysBetween(q.from, q.to)); expect(addDays(q.to, 1)).toBe(r.from); }
    expect(resolveRange("prev_month", now).range).toEqual({ from: "2026-04-01", to: "2026-04-30" }); expect(resolveRange("quarter", now).range.from).toBe("2026-04-01"); expect(() => resolveRange("custom", now, { from: "2026-02-02", to: "2026-02-01" })).toThrow();
  });
});
const sq = (w: number, s: number, e: number, n: number): Geometry => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
describe("geography", () => {
  it("validates coordinates", () => { expect([validCoords(24.2, 55.7), validCoords(0, 0), validCoords(91, 0), validCoords("24", 55), validCoords(NaN, 1)]).toEqual([true, false, false, false, false]); expect(inUae({ lat: 24.2, lng: 55.7 })).toBe(true); expect(inUae({ lat: 51, lng: 0 })).toBe(false); });
  it("covers the city of Al Ain in the opening view", () => { const [w, s, e, n] = CORRIDOR_VIEW; for (const [lat, lng] of [[24.343, 55.808], [24.207, 55.745], [24.05, 55.85]] as const) expect(lng > w && lng < e && lat > s && lat < n).toBe(true); });
  it("tests points against polygons with holes and shared edges", () => {
    const hole: Geometry = { type: "Polygon", coordinates: [...(sq(0, 0, 10, 10) as { coordinates: number[][][] }).coordinates, [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] };
    expect([pointInGeometry({ lng: 1, lat: 1 }, hole), pointInGeometry({ lng: 5, lat: 5 }, hole), pointInGeometry({ lng: 0, lat: 5 }, hole), pointInGeometry({ lng: 11, lat: 5 }, hole)]).toEqual([true, false, true, false]);
  });
  it("measures area and distance", () => { expect(areaKm2(sq(55, 24, 55.1, 24.1))).toBeGreaterThan(110); expect(areaKm2(sq(55, 24, 55.1, 24.1))).toBeLessThan(115); expect(haversine({ lat: 24, lng: 55 }, { lat: 25, lng: 55 })).toBeCloseTo(111195, -2); expect(bbox(sq(1, 2, 3, 4))).toEqual([1, 2, 3, 4]); expect(approxTravel({ lat: 24, lng: 55 }, { lat: 24, lng: 55 })).toEqual({ distance_m: 0, duration_s: 0 }); expect(fuelCostMinor(100_000, 12, 300)).toBe(3600); });
  it("names what is wrong with a boundary", () => {
    expect(geometryError(sq(55, 24, 55.1, 24.1))).toBeNull(); expect(geometryError(null)).toBe("geometry_type"); expect(geometryError({ type: "Polygon", coordinates: [[[0, 1], [1, 1], [0, 1]]] })).toBe("geometry_ring_short");
    expect(geometryError({ type: "Polygon", coordinates: [[[55, 24], [55.1, 24], [55.1, 24.1], [55, 24.1]]] })).toBe("geometry_open_ring"); expect(geometryError({ type: "Polygon", coordinates: [[[55, 24], [55.1, 24.1], [55.1, 24], [55, 24.1], [55, 24]]] })).toBe("geometry_self_intersection");
  });
  it("resolves overlaps the same way in any order", () => {
    const z = (id: string, priority: number, area_km2: number, g: Geometry) => ({ id, code: id, priority, area_km2, geometry: g, active: 1 }), a = z("A", 0, 100, sq(0, 0, 10, 10)), b = z("B", 0, 10, sq(4, 4, 6, 6)), c = z("C", 5, 100, sq(0, 0, 10, 10)), p = { lat: 5, lng: 5 };
    expect(resolveZone(p, [a, b])!.id).toBe("B"); expect(resolveZone(p, [b, a])!.id).toBe("B"); expect(resolveZone(p, [a, b, c])!.id).toBe("C"); expect(resolveZone(p, [{ ...a, active: 0 }])).toBeNull();
  });
  it("finds the nearest district only within range", () => { const d = [{ lat: 24.2, lng: 55.7 }, { lat: 24.3, lng: 55.7 }, { lat: null, lng: null }]; expect(nearestDistrict({ lat: 24.21, lng: 55.7 }, d)!.district).toBe(d[0]); expect(nearestDistrict({ lat: 20, lng: 50 }, d)).toBeNull(); });
  it.each([["https://maps.google.com/?q=24.2,55.7", 24.2], ["https://www.google.com/maps/@24.21,55.71,15z", 24.21], ["https://www.google.com/maps/place/x/@1,2,3z/data=!3d24.3!4d55.9", 24.3], ["https://www.openstreetmap.org/?mlat=24.5&mlon=55.5", 24.5]])("reads %s", (u, lat) => expect(parseMapLink("موقعي " + u)!.lat).toBe(lat));
  it.each(["https://maps.app.goo.gl/abc", "https://evil.test/?q=24,55", "https://google.com.evil.test/?q=24,55", "http://127.0.0.1/?q=24,55", "24.2,55.7", "https://maps.google.com/?q=999,55"])("does not read %s", (u) => expect(parseMapLink(u)).toBeNull());
});
describe("insight", () => {
  const now = at("2026-06-01", "12:00"), DAY = 86400_000, f = { created_at: now - 400 * DAY, completed: 0, spent_minor: 0, last_completed_at: null, vip: 0, has_subscription: 0 };
  it("segments customers by the configured rules", () => {
    expect(segmentsOf({ ...f, created_at: now - DAY }, now)).toEqual(["new"]); expect(segmentsOf({ ...f, completed: 6, spent_minor: 200_000, last_completed_at: now - 90 * DAY, vip: 1, has_subscription: 1 }, now)).toEqual(["returning", "regular", "vip", "high_value", "inactive", "subscription"]);
    expect(segmentsOf({ ...f, completed: 2, last_completed_at: now }, now, { new_days: 1, regular_orders: 2, inactive_days: 1, high_value_minor: 1 })).toEqual(["returning", "regular"]);
  });
  it("forecasts only with enough history and shows its uncertainty", () => {
    const s = Array.from({ length: 84 }, (_, i) => ({ day: addDays("2026-01-01", i), value: weekday(addDays("2026-01-01", i)) === 5 ? 10 : 4 })), r = forecastDaily(s, 14);
    expect(forecastDaily(s.slice(0, 20), 7)).toMatchObject({ ok: false, reason: "insufficient_data" }); expect(r.ok).toBe(true); expect(r.points).toHaveLength(14); expect(r.backtest_mae).toBeLessThan(1); for (const p of r.points) { expect(p.low).toBeLessThan(p.mean); expect(p.high).toBeGreaterThan(p.mean); } expect(r.points.find((p) => weekday(p.day) === 5)!.mean).toBeGreaterThan(8);
    expect(fillDays([{ day: "2026-01-02", value: 3 }], "2026-01-01", "2026-01-03").map((x) => x.value)).toEqual([0, 3, 0]);
  });
  it("groups orders that are near and reachable in time", () => {
    const o = (id: string, lat: number, m: number) => ({ id, lat, lng: 55.7, start: now + m * 60_000, end: now + (m + 45) * 60_000 }); const b = batchOrders([o("a", 24.2, 0), o("b", 24.21, 60), o("c", 24.9, 65), o("d", 24.2, 50)]);
    expect(b).toHaveLength(1); expect(b[0]!.ids[0]).toBe("a"); expect(b[0]!.ids).not.toContain("c"); expect(b[0]!.ids).toHaveLength(2);
  });
  it("reads and writes CSV safely", () => {
    expect(parseCsv('﻿a,b\r\n"x, ""y""",2\n\n')).toEqual([["a", "b"], ['x, "y"', "2"]]); expect(() => parseCsv('a\n"x')).toThrow(); expect([csvCell("=1+1"), csvCell("@x"), csvCell("+971501234567"), csvCell("-5.00"), csvCell("-cmd")]).toEqual(["'=1+1", "'@x", "+971501234567", "-5.00", "'-cmd"]); expect(toCsv(["a"], [{ a: "نص" }])).toBe("﻿a\r\nنص");
    expect([parseAed("12.5"), parseAed("١٢٫٥"), parseAed("1,200 AED"), parseAed("12.555"), parseAed("abc"), parseAed("-5")]).toEqual([1250, 1250, 120000, null, null, null]);
  });
});
describe("reading customer messages", () => {
  const now = at("2026-06-01", "09:00"), svc = [{ id: "s1", name_en: "Full wash", name_ar: "غسيل كامل" }], cats = [{ id: "c1", name_en: "SUV", name_ar: "دفع رباعي" }], x = (t: string) => extractBooking(t, now, svc, cats);
  it("knows the published packages and what people call each kind of car", () => {
    const s = [{ id: "ext", name_en: "Exterior wash", name_ar: "غسيل خارجي" }, { id: "full", name_en: "Exterior and interior wash", name_ar: "غسيل خارجي وداخلي" }, { id: "silver", name_en: "Silver package", name_ar: "الباقة الفضية" }], k = [{ id: "sedan", name_en: "Sedan", name_ar: "صالون" }, { id: "suv", name_en: "SUV", name_ar: "فورويل" }], r = (t: string) => extractBooking(t, now, s, k);
    expect(r("أبغي أحجز الباقة الفضية لسيارة سيدان")).toMatchObject({ service_ids: ["silver"], vehicle: { category_id: "sedan", color: null } }); expect(r("احجز غسيل خارجي وداخلي دفع رباعي فضي")).toMatchObject({ service_ids: ["full"], vehicle: { category_id: "suv", color: "silver" } }); expect(r("book exterior wash, 4x4").vehicle.category_id).toBe("suv");
  });
  it("reads Arabic and English bookings", () => { const a = x("أبغي أحجز غسيل كامل باجر الساعة ٥ العصر لسيارة لكزس بيضاء"); expect(a).toMatchObject({ intent: "booking", service_ids: ["s1"], day: "2026-06-02", time: "17:00", vehicle: { make: "Lexus", color: "white" }, missing: ["location"] }); expect(extractedStart(a, now)).toBe(at("2026-06-02", "17:00")); expect(x("Book a full wash for my SUV today at 4 pm")).toMatchObject({ intent: "booking", day: "2026-06-01", time: "16:00", vehicle: { category_id: "c1" } }); });
  it("asks instead of guessing", () => { expect(x("book at 5").time).toBeNull(); expect(x("شكراً").intent).toBe("other"); expect(x("بكم الغسيل؟").intent).toBe("price_question"); expect(x("STOP").intent).toBe("opt_out"); expect(x("please stop by tomorrow").intent).not.toBe("opt_out"); for (const c of ["الغي الموعد", "أبي ألغي الحجز", "إلغاء", "please cancel"]) expect(x(c).intent).toBe("cancel"); expect(x("أريد الغسيل الكامل").intent).toBe("booking"); expect(extractedStart({ day: "2026-06-01", time: "08:00" }, now)).toBeNull(); });
});
describe("definitions", () => {
  it("has both languages for every string, field, option and role", () => {
    for (const [k, [en, ar]] of Object.entries(DICTIONARY)) { expect([k, !!en.trim(), !!ar.trim()]).toEqual([k, true, true]); const v = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(); expect([k, v(en)]).toEqual([k, v(ar)]); if (/[A-Za-z]{4,}/.test(en)) expect([k, en === ar && !/WhatsApp|Instagram|Google|EasySwift/.test(en)]).toEqual([k, false]); }
    const missing: string[] = []; for (const r of Object.values(RESOURCES)) { if (!(`r.${r.name}` in DICTIONARY)) missing.push("r." + r.name); for (const f of r.fields) { if (!(`f.${f.key}` in DICTIONARY)) missing.push("f." + f.key); for (const o of f.options ?? []) if (!(`o.${o}` in DICTIONARY)) missing.push("o." + o); } }
    for (const s of Object.keys(SETTINGS)) if (!(`s.${s}` in DICTIONARY)) missing.push("s." + s); for (const s of ORDER_STATUSES) if (!(`o.${s}` in DICTIONARY)) missing.push("o." + s); expect(missing).toEqual([]); expect(t("ar", "o.draft")).not.toBe(t("en", "o.draft"));
  });
  it("defines every text the screens ask for", () => {
    const missing = new Set<string>(), walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(`${d}/${x.name}`) : /\.tsx?$/.test(x.name) ? [`${d}/${x.name}`] : []));
    for (const f of walk("apps/web/src")) for (const m of readFileSync(f, "utf8").matchAll(/"((?:u|m|k|f|r|o|e|ord|nav|dash|h|live|dis|rt|wa|cus|grow|geo|ev|z|wf|fin|an|ac|inv|adm|int|fd|en|dat|ic|tm|role|perm|pr|agt|ops|iss|exc|act|bas)\.[a-z_][a-z0-9_]*)"/g)) if (!/\.(read|write)$/.test(m[1]!) && !(m[1]! in DICTIONARY)) missing.add(`${f}: ${m[1]}`);
    expect([...missing]).toEqual([]);
  });
  it("has words for every code the agent can show", () => {
    const dir = "apps/worker/src/ai", src = [...readdirSync(dir).map((f) => `${dir}/${f}`), "apps/worker/src/routes/ai.ts"].map((f) => readFileSync(f, "utf8")).join("\n"), all = (r: RegExp) => [...new Set([...src.matchAll(r)].map((m) => m[1]!))], missing: string[] = [];
    const need = (p: string, l: readonly string[]) => { expect(l.length).toBeGreaterThan(2); for (const x of l) if (!(p + x in DICTIONARY)) missing.push(p + x); };
    need("e.", [...all(/\b(?:bad|conflict)\("([a-z_]+)"/g), ...all(/ApiError\(\d+, ?"([a-z_]+)"/g)]); need("agt.tool_", all(/^tool\("([a-z_]+)"/gm)); need("agt.act_", all(/register\("([a-z_.]+)"/g).map((x) => x.replaceAll(".", "_"))); need("agt.ev_", all(/event\([^,]+, "[a-z]+", "([a-z_]+)"/g));
    need("agt.cat_", MEMORY_CATEGORIES); need("perm.", PERMISSIONS); need("agt.scope_", BUDGET_SCOPES); need("agt.st_", [...TASK_STATUSES, ...APPROVAL_STATUSES]); need("agt.claim_", all(/code: "([a-z_]+)"/g).filter((x) => /unverified$|^(testimonial|area_claim|guarantee)$/.test(x)));
    expect(missing).toEqual([]);
  });
  it("has words for every action in the activity log", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : [`${d}/${f.name}`])), src = files("apps/worker/src").map((f) => readFileSync(f, "utf8")).join("\n");
    const codes = [...src.matchAll(/audit\([\w{][^"`]*?"([a-z_.]+)"(?: : "([a-z_.]+)")?/g)].flatMap((m) => [m[1]!, m[2] ?? ""]).filter((x) => /\.\w/.test(x)), built = [...["consume", "allocate", "return", "adjust", "waste"].map((x) => `stock.${x}`), ...["approve", "reject"].map((x) => `ai.approval.${x}`), ...["review", "exception"].map((x) => `order.area_${x}`), ...["washing", "done", "skip"].map((x) => `order.vehicle_${x}`), ...Object.values(RESOURCES).flatMap((r) => ["create", "update", r.remove].filter((x) => x !== "none").map((x) => `${r.name}.${x}`))];
    expect(codes.length).toBeGreaterThan(80); expect([...new Set([...codes, ...built])].filter((x) => !actionKeys(x))).toEqual([]);
  });
  it("keeps least privilege in the default roles", () => {
    for (const r of ROLES) for (const p of ROLE_PERMISSIONS[r]) expect(PERMISSIONS).toContain(p); expect(ROLE_PERMISSIONS.employee).toEqual(["team.portal"]); for (const r of ["dispatcher", "customer_support", "analyst", "operations_manager"] as const) expect(ROLE_PERMISSIONS[r].some((p) => p.startsWith("finance."))).toBe(false); expect(ROLES.filter((r) => ROLE_PERMISSIONS[r].includes("data.erase"))).toEqual(["owner"]);
    for (const f of ["marketing_automation", "booking_reminders", "ai_whatsapp", "report_delivery"] as const) expect(FLAG_DEFAULTS[f]).toBe(false); expect(Object.keys(FLAG_DEFAULTS).sort()).toEqual([...FEATURE_FLAGS].sort());
  });
  it("validates records from one definition", () => {
    const s = resourceSchema(RESOURCES.vehicles!); expect(s.safeParse({ customer_id: "c", make: " " }).success).toBe(false); expect(s.safeParse({ customer_id: "c", make: "Kia", evil: 1 }).success).toBe(false); expect(s.parse({ customer_id: "c", make: " Kia ", active: true })).toMatchObject({ make: "Kia", active: 1 }); expect(resourceSchema(RESOURCES.inventory_items!).safeParse({ name_en: "a", name_ar: "b", stock: 5 }).success).toBe(false); expect(resourceSchema(RESOURCES.vehicles!, true).parse({ color: "" })).toEqual({ color: null });
  });
});

it("rejects corrupted interface translations", () => {
  for (const [key, values] of Object.entries(DICTIONARY)) {
    for (const value of values) expect(value, key).not.toMatch(/\?{3,}|\uFFFD/);
  }
});
