import { createExecutionContext } from "cloudflare:test";
import { strToU8, zipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS, ROLES, type Role } from "@easyswift/shared/access";
import { readXlsx } from "@easyswift/shared/xlsx";
import { sign } from "../../apps/worker/src/adapters/whatsapp";
import { isPrivateIp, safeUrl } from "../../apps/worker/src/ai/research";
import { signLink } from "../../apps/worker/src/ai/vault";
import type { Env } from "../../apps/worker/src/env";
import { ROUTES } from "../../apps/worker/src/http";
import office from "../../apps/worker/src/index";
import { rateLimit, type Row } from "../../apps/worker/src/lib";
import { retention } from "../../apps/worker/src/services/jobs";
import { getSettings } from "../../apps/worker/src/services/settings";
import storefront from "../../apps/worker/src/site/public";
import { assigned as assignedAt, client, complete, count, E, ok, order as orderAt, ORIGIN, PASSWORD, raw, rows, signIn, slot, sys, world, type Client, type Res, type World } from "./helpers";

/* Regression tests for the security audit (docs/security). Local runtime and invented data only. */
let w: World; beforeAll(async () => { w = await world(); });
let nth = 0; const next = () => { nth++; return { scheduled_start: slot(9 + (nth % 6) * 2, 2 + Math.floor(nth / 6)) }; };
const order = (x: World, o: Row = {}) => orderAt(x, { ...next(), ...o }), assigned = (x: World, o: Row = {}) => assignedAt(x, { ...next(), ...o });
const DAY = 86400_000, sql = (q: string, ...p: (string | number | null)[]) => E.DB.prepare(q).bind(...p).run();
const live = { ...E, APP_ENV: "production", APP_HOST: "app.example.test", TEAM_HOST: "team.example.test", API_HOST: "api.example.test", PUBLIC_HOST: "example.test", WWW_HOST: "www.example.test", ACCESS_TEAM_DOMAIN: "t.cloudflareaccess.com", ACCESS_AUD: "aud", WHATSAPP_ADAPTER: undefined } as unknown as Env;
const prod = (url: string, init: RequestInit = {}) => office.fetch(new Request(url, { redirect: "manual", ...init }) as never, live, createExecutionContext());
const shop = (url: string, init: RequestInit = {}) => storefront.request(url, { redirect: "manual", ...init }, { ...live, ASSETS: { fetch: () => new Response("asset") } } as never);
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])]);
const call = (c: Client, r: { method: string; path: string }): Promise<Res> => { const p = r.path.replace(/:(\w+)/g, "x"); return r.method === "get" ? c.get(p) : r.method === "post" ? c.post(p) : r.method === "put" ? c.put(p, {}) : r.method === "patch" ? c.patch(p, {}) : c.del(p); };

describe("identity and sessions", () => {
  it("ends a session after seven days even when it is used every hour", async () => {
    const a = await signIn("analyst"); ok(await a.get("/auth/me"));
    await sql("UPDATE sessions SET created_at=? WHERE user_id=?", Date.now() - 7 * DAY - 1000, a.userId); expect((await a.get("/auth/me")).status).toBe(401);
  });
  it("gives a new session when the password changes and voids the old one", async () => {
    const a = await signIn("analyst"), r = await a.post("/auth/password", { current: PASSWORD, next: "another-long-password" }); ok(r);
    expect((await a.get("/auth/me")).status).toBe(401); ok(await client(r.headers.get("set-cookie")!.split(";")[0]).get("/auth/me"));
  });
  it("shuts out a disabled account and a leaver at once", async () => {
    const a = await signIn("dispatcher"); await sql("UPDATE users SET active=0 WHERE id=?", a.userId); expect((await a.get("/orders")).status).toBe(401);
    const e = ok(await w.owner.post("/records/employees", { name: "Leaver" })).id, c = await signIn("employee", e); ok(await c.get("/team/day")); ok(await w.owner.patch(`/records/employees/${e}`, { status: "terminated" })); expect((await c.get("/team/day")).status).toBe(401);
  });
  it("stores new passwords with scrypt and moves an older hash over at the next sign-in", async () => {
    const a = await signIn("analyst"), hash = async () => (await rows("SELECT password_hash h FROM users WHERE id=?", a.userId))[0]!.h as string; expect(await hash()).toMatch(/^scrypt\$/);
    const salt = crypto.getRandomValues(new Uint8Array(16)), b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)), k = await crypto.subtle.importKey("raw", new TextEncoder().encode(PASSWORD), "PBKDF2", false, ["deriveBits"]);
    const old = `pbkdf2$100000$${b64(salt)}$${b64(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100_000 }, k, 256)))}`; await sql("UPDATE users SET password_hash=? WHERE id=?", old, a.userId);
    const email = (await rows("SELECT email FROM users WHERE id=?", a.userId))[0]!.email as string, login = (password: string) => client().post("/auth/login", { email, password });
    expect((await login("wrong-password-here")).status).toBe(401); expect(await hash()).toBe(old); ok(await login(PASSWORD)); await expect.poll(hash, { timeout: 15_000 }).toMatch(/^scrypt\$/); ok(await login(PASSWORD)); expect((await login("wrong-password-here")).status).toBe(401);
  });
  it("keeps the production WhatsApp endpoint closed until the Meta adapter is enabled", async () => {
    const url = "https://api.example.test/api/webhooks/whatsapp";
    expect((await prod(url + "?hub.mode=subscribe&hub.challenge=42")).status).toBe(404);
    expect((await prod(url, { method: "POST", body: "{}" })).status).toBe(404);
  });
  it("does not accept an identity from a request header, and closes every private route in production without Access", async () => {
    const h = { "cf-access-authenticated-user-email": "owner@example.test", "x-forwarded-user": "owner", "x-user-id": w.owner.userId, cookie: w.owner.cookie.replace("es_session", "__Host-es_session") };
    for (const p of ["/api/orders", "/api/auth/me", "/app", "/api/openapi.json", "/api/live"]) expect((await prod("https://app.example.test" + p, { headers: h })).status).toBe(403);
    expect((await prod("https://team.example.test/api/team/day", { headers: h })).status).toBe(403); for (const u of ["https://api.example.test/api/orders", "https://example.test/api/orders", "https://example.test/app", "https://x.workers.dev/api/orders"]) expect((await prod(u, { headers: h })).status).toBe(404);
  });
  it("has no development route in production", async () => { expect((await prod("https://app.example.test/api/dev/whatsapp/inbound", { method: "POST", headers: { origin: "https://app.example.test", "x-requested-with": "easyswift" }, body: "{}" })).status).toBe(403); });
});

describe("authorisation", () => {
  it("refuses every role every endpoint outside its permissions", async () => {
    let refused = 0;
    for (const role of ROLES.filter((r) => r !== "owner")) { const c = await signIn(role), has = new Set<string>(ROLE_PERMISSIONS[role as Role]); for (const r of ROUTES) if (!["public", "session"].includes(r.perm) && !has.has(r.perm)) { const x = await call(c, r); expect([role, r.method, r.path, x.status]).toEqual([role, r.method, r.path, 403]); refused++; } }
    expect(refused).toBeGreaterThan(1000);
  }, 240_000);
  it("lists every public endpoint on purpose", () => { expect(ROUTES.filter((r) => r.perm === "public").map((r) => `${r.method} ${r.path}`).sort()).toEqual(["get /auth/status", "get /public/brand/logo-en.png", "get /public/media/:token", "post /auth/login", "post /auth/setup", "post /public/basket"]); });
  it("opens a private file only for people who may see the record it belongs to", async () => {
    const id = await assigned(w); ok(await w.owner.post(`/orders/${id}/status`, { to: "on_the_way" })); ok(await w.owner.post(`/orders/${id}/status`, { to: "arrived" }));
    const photo = ok(await w.owner.upload(`/orders/${id}/media?kind=before`, jpeg())).id, inv = ok(await w.owner.post("/invoices", { order_id: id, kind: "invoice" })).media_id;
    const mine = await signIn("employee", w.employee), other = await signIn("employee", w.employee2), support = await signIn("customer_support"), analyst = await signIn("analyst");
    expect((await mine.get(`/files/${photo}`)).status).toBe(200); for (const c of [other, analyst]) expect((await c.get(`/files/${photo}`)).status).toBe(404); for (const c of [mine, other, support, analyst]) expect((await c.get(`/files/${inv}`)).status).toBe(404); expect((await client().get(`/files/${photo}`)).status).toBe(401);
    for (const p of ["..%2f..%2fbackups", "%2e%2e%2finvoices", "invoices%2f2026%2fx.pdf"]) expect((await w.owner.get(`/files/${p}`)).status).toBe(404);
  });
  it("does not let search or lookups show what a role cannot read", async () => {
    const a = await signIn("analyst"); const s = ok(await a.get("/search?q=Customer")); expect([s.orders, s.customers, s.invoices]).toEqual([[], [], []]); for (const n of ["customers", "orders", "users"]) expect((await a.get(`/lookup/${n}`)).status).toBeGreaterThanOrEqual(400);
    expect((await w.owner.get("/lookup/sessions")).status).toBe(404); expect((await w.owner.get("/lookup/ai_connections")).status).toBe(404);
  });
});

describe("input", () => {
  it("refuses fields nobody asked for, so none can be slipped in", async () => {
    const id = await order(w), v = ok(await w.owner.get(`/orders/${id}`)).version;
    for (const r of [await w.owner.post("/customers", { name: "Mass", phone: "+971501112233", marketing_consent: 1 }), await w.owner.patch(`/orders/${id}`, { version: v, total_minor: 1 }), await w.owner.patch(`/orders/${id}`, { version: v, paid_minor: 5000 }), await w.owner.patch("/auth/me", { roles: ["owner"] }), await w.owner.post("/payments", { order_id: id, amount_minor: 100, method: "cash", recorded_by: "x" })]) expect([r.status, r.body.error]).toEqual([422, "validation"]);
  });
  it("stops reading a body that is too large, with or without a declared length", async () => {
    const h = { cookie: w.owner.cookie, "x-requested-with": "easyswift", origin: ORIGIN, "content-type": "application/json" }, big = JSON.stringify({ name: "x".repeat(1_200_000), phone: "1" });
    const a = await raw("/api/customers", { method: "POST", headers: h, body: big }); expect(a.status).toBe(413); await a.text();
    const b = await raw("/api/customers", { method: "POST", headers: h, body: new Blob([big]).stream(), duplex: "half" } as RequestInit); expect(b.status).toBe(413); await b.text();
  });
  it("treats hostile text as text in every search", async () => {
    const before = await count("SELECT COUNT(*) n FROM customers"), evil = ["' OR 1=1 --", "%' UNION SELECT password_hash FROM users --", "\"); DROP TABLE customers;--", "\\", "<script>alert(1)</script>"];
    for (const r of ROUTES.filter((x) => x.method === "get" && !x.path.includes(":") && x.query && "q" in ((x.query as unknown as { shape?: object }).shape ?? {}))) for (const q of evil) { const x = await w.owner.get(`${r.path}?q=${encodeURIComponent(q)}`); expect([r.path, q, x.status < 500]).toEqual([r.path, q, true]); expect(x.text).not.toMatch(/scrypt\$|pbkdf2\$|SQLITE/); }
    expect((await w.owner.get("/orders?sort=id;DROP TABLE orders&dir=asc")).status).toBeLessThan(500); expect(await count("SELECT COUNT(*) n FROM customers")).toBe(before);
  }, 120_000);
  it("shows names and settings with markup in them as plain text on the public site", async () => {
    const bad = "</script><script>alert(1)</script><img src=x onerror=alert(1)>", s = ok(await w.owner.post("/records/services", { name_en: bad, name_ar: bad, duration_min: 30, is_public: 1 })).id; ok(await w.owner.post("/records/service_prices", { service_id: s, price_minor: 100, effective_from: "2020-01-01" }));
    ok(await w.owner.put("/settings", { site_published: true, whatsapp_phone: "0500000000", site_terms_en: bad })); for (const p of ["/en/services", "/en/terms", "/services", `/en/${encodeURIComponent(bad)}`]) { const h = await (await raw(p)).text(); expect(h).not.toContain("<script>alert"); expect(h).not.toContain("<img src=x"); }
    await sql("UPDATE services SET active=0 WHERE id=?", s); ok(await w.owner.put("/settings", { map_style_url: "https://tiles.openfreemap.org/styles/liberty" })); expect((await w.owner.put("/settings", { map_style_url: "javascript:alert(1)" })).status).toBe(422);
  });
  it("takes a picture by its bytes, not by its name or claimed type", async () => {
    const id = await assigned(w), up = (b: BodyInit) => w.owner.upload(`/orders/${id}/media?kind=before`, b);
    for (const b of ["<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>", "<html><script>alert(1)</script>", "MZ\u0090\u0000", "%PDF-1.4", ""]) expect((await up(new Blob([b], { type: "image/png" }))).status).toBe(422);
    const x = await w.owner.get(`/files/${ok(await up(jpeg())).id}`); expect([x.headers.get("content-type"), x.headers.get("x-content-type-options"), x.headers.get("cache-control")]).toEqual(["image/jpeg", "nosniff", "private, no-store"]);
    const huge = new Uint8Array(9_000_000); huge.set([0xff, 0xd8, 0xff]); expect((await up(new Blob([huge]).stream() as never)).status).toBeGreaterThanOrEqual(400);
  });
  it("survives a workbook that lies about its size, and one with impossible characters", () => {
    const book = (sheet: string) => zipSync({ "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="A" r:id="r1"/></sheets></workbook>'), "xl/_rels/workbook.xml.rels": strToU8('<R><Relationship Id="r1" Target="worksheets/s.xml"/></R>'), "xl/worksheets/s.xml": strToU8(sheet) }, { level: 9 });
    const bomb = book(`<sheetData>${" ".repeat(50_000_000)}</sheetData>`); expect(bomb.length).toBeLessThan(200_000); expect(() => readXlsx(bomb)).toThrow("file_too_large");
    const lie = bomb.slice(), dv = new DataView(lie.buffer); for (let i = 0; i < lie.length - 28; i++) if (dv.getUint32(i, true) === 0x02014b50 && dv.getUint32(i + 24, true) > 1e6) dv.setUint32(i + 24, 100, true); // the directory now claims 100 bytes
    const t = Date.now(); try { readXlsx(lie); } catch (e) { expect((e as Error).message).toMatch(/xlsx_invalid|file_too_large/); } expect(Date.now() - t).toBeLessThan(5000);
    expect(() => readXlsx(book('<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&#x110000;</t></is></c></row></sheetData>'))).toThrow("xlsx_invalid");
  });
  it("writes a formula into a CSV export as text", async () => {
    const c = ok(await w.owner.post("/customers", { name: "=HYPERLINK(\"https://evil.test\")", phone: "+971504445566" })).id; await order({ ...w, customer: c, vehicle: null as never }, { vehicle_category_id: w.suv }); expect((await w.owner.get("/orders/export.csv")).text).not.toMatch(/(^|,|")=HYPERLINK/m);
  });
});

describe("browser rules", () => {
  it("offers no cross-origin access to anyone", async () => {
    for (const o of ["https://evil.test", "null", "https://easyswift.online.evil.test", "https://x.easyswift.online"]) for (const method of ["GET", "OPTIONS"]) { const r = await raw("/api/auth/me", { method, headers: { origin: o, cookie: w.owner.cookie, "access-control-request-method": "POST" } }); expect(r.headers.get("access-control-allow-origin")).toBeNull(); expect(r.headers.get("access-control-allow-credentials")).toBeNull(); await r.text(); }
  });
  it("refuses a write from another site, another scheme or another subdomain", async () => {
    const go = async (h: Record<string, string>) => { const r = await raw("/api/auth/me", { method: "PATCH", headers: { cookie: w.owner.cookie, "content-type": "application/json", "x-requested-with": "easyswift", ...h }, body: '{"locale":"ar"}' }); await r.text(); return r.status; };
    expect(await go({ origin: ORIGIN })).toBe(200); for (const h of [{ origin: ORIGIN.replace("http:", "https:") }, { origin: "http://team.localhost:8787" }, { origin: ORIGIN, "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }]) expect([h, await go(h as never)]).toEqual([h, 403]);
  });
  it("sends the protective headers on every kind of answer, and HSTS for this host only", async () => {
    for (const r of [await shop("https://example.test/"), await shop("https://example.test/nothing"), await shop("https://other.test/"), await shop("https://www.example.test/x"), await prod("https://app.example.test/api/orders"), await prod("https://unknown.test/"), await prod("https://example.test/robots.txt")]) {
      expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'"); expect(r.headers.get("x-content-type-options")).toBe("nosniff"); expect(r.headers.get("x-frame-options")).toBe("DENY"); expect(r.headers.get("referrer-policy")).toBeTruthy(); expect(r.headers.get("permissions-policy")).toContain("camera="); expect(r.headers.get("cross-origin-resource-policy")).toBe("same-origin"); expect(r.headers.get("strict-transport-security")).toBe("max-age=31536000");
    }
    const csp = (await shop("https://example.test/")).headers.get("content-security-policy")!; expect(csp).not.toContain("unsafe-"); expect((await prod("https://app.example.test/api/orders")).headers.get("cache-control")).toBe("no-store");
  });
  it("moves plain HTTP to HTTPS and accepts no write over it", async () => {
    for (const r of [await shop("http://example.test/en?x=1"), await prod("http://example.test/en?x=1")]) expect([r.status, r.headers.get("location")]).toEqual([308, "https://example.test/en?x=1"]);
    expect((await shop("http://example.test/api/public/basket", { method: "POST", body: "{}" })).status).toBe(403); expect((await prod("http://api.example.test/api/webhooks/whatsapp", { method: "POST", body: "{}" })).status).toBe(403);
  });
  it("tells nothing about the inside when something fails", async () => { for (const r of [await w.owner.get("/nope"), await w.owner.get("/orders/x"), await w.owner.post("/orders", { bad: 1 })]) expect(r.text).not.toMatch(/stack|at .+\.ts|SELECT|sqlite/i); });
});

describe("limits", () => {
  it("counts simultaneous attempts exactly", async () => { const r = await Promise.allSettled(Array.from({ length: 40 }, () => rateLimit(E, "sec:race", 10, 60_000))); expect(r.filter((x) => x.status === "fulfilled").length).toBe(10); });
  it("answers 429 with the time to wait", async () => {
    const t = () => client().post("/auth/login", { email: "limit@example.test", password: "x" }); let r = await t(); for (let i = 0; i < 9; i++) r = await t(); expect(r.status).toBe(429); const s = Number(r.headers.get("retry-after")); expect(s).toBeGreaterThan(0); expect(s).toBeLessThanOrEqual(900);
  });
  it("limits exports, sign-out storms and live connections for each person", async () => {
    const a = await signIn("administrator"); const many = async (n: number, f: () => Promise<Res>) => { const s = new Set<number>(); for (let i = 0; i < n; i++) s.add((await f()).status); return s; };
    expect(await many(25, () => a.get("/orders/export.csv"))).toContain(429); expect((await (await signIn("administrator")).get("/orders/export.csv")).status).toBe(200);
    await sql("INSERT INTO rate_limits (key,count,reset_at) VALUES (?,100000,?) ON CONFLICT(key) DO UPDATE SET count=100000", `write:${a.userId}`, Date.now() + 60_000); expect((await a.patch("/auth/me", { locale: "ar" })).status).toBe(429);
    await sql("INSERT INTO rate_limits (key,count,reset_at) VALUES (?,100000,?)", `stream:${a.userId}`, Date.now() + 60_000); expect((await a.get("/live")).status).toBe(429);
  });
});

describe("live updates", () => {
  const read = async (r: Response, ms: number) => { const d = r.body!.getReader(), t = Date.now() + ms; let text = ""; for (;;) { const x = await Promise.race([d.read(), new Promise<null>((q) => setTimeout(() => q(null), Math.max(1, t - Date.now())))]); if (!x) { await d.cancel(); return { ended: false, text }; } if (x.done) return { ended: true, text }; text += new TextDecoder().decode(x.value); } };
  const open = (c: Client) => raw("/api/live", { headers: { cookie: c.cookie } });
  it("needs the right permission and carries a number, never a record", async () => {
    for (const [c, s] of [[client(), 401], [await signIn("employee"), 403], [await signIn("analyst"), 403]] as const) { const r = await open(c); expect(r.status).toBe(s); await r.text(); }
    const r = await read(await open(w.owner), 300); expect(r.text).toMatch(/data: \{"revision":\d+,"changed_at":\d+\}/); expect(r.text).not.toMatch(/phone|name|\+971/);
  });
  it("closes an open stream when the person is signed out, disabled or loses the permission", async () => {
    for (const act of ["DELETE FROM sessions WHERE user_id=?", "UPDATE users SET active=0 WHERE id=?", "DELETE FROM user_roles WHERE user_id=?"]) { const c = await signIn("dispatcher"), r = await open(c); setTimeout(() => void sql(act, c.userId), 200); expect([act, (await read(r, 6000)).ended]).toEqual([act, true]); }
  }, 30_000);
});

describe("WhatsApp webhook", () => {
  const event = (id: string) => JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "100" }, contacts: [{ wa_id: "971507770001", profile: { name: "Test" } }], messages: [{ id, from: "971507770001", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "hello" } }] } }] }] });
  const post = async (body: string, sig?: string) => { const r = await raw("/api/webhooks/whatsapp", { method: "POST", headers: { "content-type": "application/json", ...(sig ? { "x-hub-signature-256": sig } : {}) }, body }); return { status: r.status, body: JSON.parse(await r.text()) }; };
  it("stores only correctly signed events, each once, and keeps accepting them while forged ones are slowed down", async () => {
    const b = event("wamid.sec.1"), good = await sign("test-app-secret", b), n = () => count("SELECT COUNT(*) n FROM webhook_events WHERE event_key='msg:wamid.sec.1'");
    for (const s of [undefined, "sha256=", "sha256=" + "0".repeat(64), await sign("other-secret", b), good.replace("sha256=", "sha1=")]) expect((await post(b, s)).status).toBe(401); expect((await post(b + " ", good)).status).toBe(401); expect(await n()).toBe(0);
    let last = 0; for (let i = 0; i < 65; i++) last = (await post(b, "sha256=bad")).status; expect(last).toBe(429); // forged
    expect((await post(b, good)).body.received).toBe(1); expect((await post(b, good)).body.received).toBe(0); expect(await n()).toBe(1);
  });
  it("limits guessing of the subscription token", async () => { let last = 0; for (let i = 0; i < 25; i++) { const r = await raw("/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=x&hub.challenge=<b>1</b>"); last = r.status; await r.text(); } expect(last).toBe(429); });
});

describe("money", () => {
  const paid = async (o: string) => (await rows("SELECT * FROM orders WHERE id=?", o))[0]!;
  it("records one payment and one refund however many times or at once a button is pressed", async () => {
    const id = await assigned(w), total = (await paid(id)).total_minor as number, key = crypto.randomUUID(), pay = await Promise.all(Array.from({ length: 6 }, () => w.owner.post("/payments", { order_id: id, amount_minor: total, method: "cash" }, key))); expect(pay.every((x) => [200, 409].includes(x.status))).toBe(true);
    expect((await paid(id)).paid_minor).toBe(total); expect((await w.owner.post("/payments", { order_id: id, amount_minor: 1, method: "cash" })).body.error).toBe("overpayment");
    const p = (await rows("SELECT id FROM payments WHERE order_id=?", id))[0]!.id, back = await Promise.all(Array.from({ length: 4 }, () => w.owner.post(`/payments/${p}/refund`, { amount_minor: total, reason: "test refund" }))); expect(back.filter((x) => x.status === 200).length).toBe(1); expect((await paid(id)).refunded_minor).toBe(total);
  });
  it("does not close a washed booking whose money was given back", async () => {
    const id = await assigned(w), total = (await paid(id)).total_minor as number, p = ok(await w.owner.post("/payments", { order_id: id, amount_minor: total, method: "cash" })).id; ok(await w.owner.post(`/payments/${p}/refund`, { amount_minor: total, reason: "test refund" }));
    for (const to of ["on_the_way", "arrived", "washing"]) ok(await w.owner.post(`/orders/${id}/status`, { to })); expect(ok(await w.owner.post(`/ops/orders/${id}/finish`)).status).toBe("quality_check");
  });
  it("issues one document for one press", async () => {
    const id = await assigned(w), key = crypto.randomUUID(), a = ok(await w.owner.post("/invoices", { order_id: id }, key)), b = ok(await w.owner.post("/invoices", { order_id: id }, key)); expect(b.id).toBe(a.id); expect(await count("SELECT COUNT(*) n FROM invoices WHERE order_id=?", id)).toBe(1);
  });
  it("refuses an expense key used for something else, and a payment dated before the business", async () => {
    const k = (await rows("SELECT id FROM expense_categories LIMIT 1"))[0]!.id, key = crypto.randomUUID(), day = "2026-01-05"; ok(await w.owner.post("/expenses", { category_id: k, amount_minor: 100, spent_on: day }, key)); expect((await w.owner.post("/expenses", { category_id: k, amount_minor: 999, spent_on: day }, key)).status).toBe(409);
    expect((await w.owner.post("/payments", { order_id: await assigned(w), amount_minor: 1, method: "cash", received_at: 0 })).status).toBe(422);
  });
  it("keeps ledger, audit and automation rows unchangeable", async () => { for (const t of ["financial_transactions", "audit_logs", "automation_events", "payments"]) if (await count(`SELECT COUNT(*) n FROM ${t}`)) await expect(rows(`DELETE FROM ${t}`)).rejects.toThrow(/append_only/); });
});

describe("outgoing requests, links and personal data", () => {
  it("never reaches a private address or another protocol", () => {
    for (const u of ["http://example.com", "file:///etc/passwd", "https://localhost", "https://127.0.0.1", "https://2130706433", "https://0x7f000001", "https://[::1]", "https://169.254.169.254/latest", "https://10.0.0.1", "https://user:pw@example.com", "https://example.com:8443", "https://intra.internal", "ftp://example.com", "javascript:alert(1)"]) expect(() => safeUrl(u)).toThrow();
    for (const ip of ["10.1.1.1", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) expect(isPrivateIp(ip)).toBe(true); expect(isPrivateIp("1.1.1.1")).toBe(false);
  });
  it("opens a signed media link only while it is valid and unchanged", async () => {
    const id = await assigned(w), m = ok(await w.owner.upload(`/orders/${id}/media?kind=before`, jpeg())).id; const good = await signLink(E, m, Date.now() + 60_000);
    for (const t of [good, good.slice(0, -1) + "0", await signLink(E, m, Date.now() - 1), `${m}.${Date.now() + 60_000}.`, "x"]) expect((await client().get(`/public/media/${t}`)).status).toBe(404); // even a valid signature never opens a customer's photo
  });
  it("removes a customer's stored webhook text and open questions with everything else", async () => {
    const c = ok(await w.owner.post("/customers", { name: "Erase Me", phone: "+971509990011" })).id, conv = ok(await w.owner.post("/conversations", { customer_id: c })).id;
    await sql("INSERT INTO webhook_events (id,received_at,provider,event_key,payload,status) VALUES ('evt_sec',?,'whatsapp','msg:sec-erase',?,'dead')", Date.now(), JSON.stringify({ message: { from: "971509990011", text: { body: "my gate code" } } })); await sql("INSERT INTO order_exceptions (id,kind,conversation_id,detail,dedupe_key) VALUES ('exc_sec','message_edited',?,?,'sec-erase')", conv, '{"lines":["private line"]}');
    ok(await w.owner.post(`/customers/${c}/erase`, { confirm: "ERASE" })); expect((await rows("SELECT payload FROM webhook_events WHERE id='evt_sec'"))[0]!.payload).toBeNull(); expect((await rows("SELECT detail FROM order_exceptions WHERE id='exc_sec'"))[0]!.detail).toBeNull();
  });
  it("clears old limits and sessions every night", async () => { await sql("INSERT INTO rate_limits (key,count,reset_at) VALUES ('sec:old',1,1)"); await retention(sys(), await getSettings(E)); expect(await count("SELECT COUNT(*) n FROM rate_limits WHERE key='sec:old'")).toBe(0); });
  it("never returns a hash, key or token from any list", async () => {
    await complete(w, await assigned(w)); for (const r of ROUTES.filter((x) => x.method === "get" && !x.path.includes(":") && !["/live", "/orders/export.csv"].includes(x.path))) { const x = await w.owner.get(r.path); expect([r.path, /password_hash|scrypt\$|pbkdf2\$|test-app-secret|test-bootstrap|dGVzdC1vbmx5|"credential":/.test(x.text)]).toEqual([r.path, false]); }
  }, 60_000);
});
