import storefront from "../../apps/worker/src/site/public";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { closeGate, openGate, setAccessFetch, shutOut } from "../../apps/worker/src/adapters/access";
import { loadActor, verifyAccess } from "../../apps/worker/src/auth";
import { configErrors, type Env } from "../../apps/worker/src/env";
import { ROUTES } from "../../apps/worker/src/http";
import { areaOf } from "../../apps/worker/src/index";
import { assigned, client, count, E, ok, ORIGIN, PASSWORD, raw, rows, signIn, slot, world, type Client, type World } from "./helpers";
let w: World; beforeAll(async () => { w = await world(); });
const emailOf = async (c: Client) => (await rows("SELECT email FROM users WHERE id=?", c.userId))[0]!.email as string;
const login = async (email: string, password = PASSWORD) => { const r = await raw("/api/auth/login", { method: "POST", headers: { "x-requested-with": "easyswift", "content-type": "application/json", "cf-connecting-ip": crypto.randomUUID() }, body: JSON.stringify({ email, password }) }); await r.text(); return r.headers.get("set-cookie")!; };

describe("sign-in", () => {
  it("reserves AI approval for owners even when a second role carries the permission", async () => {
    const admin = await signIn("administrator");
    await E.DB.prepare("INSERT INTO role_permissions(role_id,permission_id) VALUES ('administrator','ai.approve')").run();
    try {
      expect((await loadActor(E, admin.userId))!.permissions.has("ai.approve")).toBe(false);
      expect(ok(await admin.get("/auth/me")).user.permissions).not.toContain("ai.approve");
      expect((await loadActor(E, w.owner.userId))!.permissions.has("ai.approve")).toBe(true);
    } finally {
      await E.DB.prepare("DELETE FROM role_permissions WHERE role_id='administrator' AND permission_id='ai.approve'").run();
    }
  });
  it("sets a protected cookie, stores only a hash and signs out", async () => {
    const c = await login((await emailOf(await signIn("analyst"))).toUpperCase()); expect(c).toMatch(/HttpOnly/i); expect(c).toMatch(/SameSite=Strict/i);
    expect(await count("SELECT COUNT(*) n FROM sessions WHERE id=?", c.split(";")[0]!.split("=")[1]!)).toBe(0); const s = client(c.split(";")[0]); ok(await s.get("/auth/me")); ok(await s.post("/auth/logout")); expect((await s.get("/auth/me")).status).toBe(401);
  });
  it("gives the same answer for unknown users and wrong passwords, then slows guessing down", async () => {
    const t = () => client().post("/auth/login", { email: "nobody@example.test", password: "x" }), first = await t(); expect([first.status, first.body.error]).toEqual([401, "invalid_credentials"]); let last = 0; for (let i = 0; i < 9; i++) last = (await t()).status; expect(last).toBe(429);
  });
  it("creates the first owner only once", async () => { expect((await client().post("/auth/setup", { token: "test-bootstrap-token-0123456789", email: "x@example.test", name: "Xx", password: PASSWORD })).body.error).toBe("setup_done"); });
  it("lets the owner back in after a restore, which holds no passwords, and only with the token and the owner's address", async () => {
    const mail = await emailOf(w.owner), go = (email: string, token = "test-bootstrap-token-0123456789") => client().post("/auth/setup", { token, email, name: "Owner", password: "a-new-long-password" });
    await E.DB.prepare("UPDATE users SET password_hash=NULL").run(); expect((await client().get("/auth/status")).body.needs_setup).toBe(true);
    expect((await go(mail, "wrong-token-wrong-token-wrong")).body.error).toBe("setup_token_invalid"); expect((await go("stranger@example.test")).body.error).toBe("setup_owner_unknown");
    ok(await go(mail)); expect((await go(mail)).body.error).toBe("setup_done"); expect((await client().post("/auth/login", { email: mail, password: "a-new-long-password" })).status).toBe(200);
  });
  it("ends every other session when the password changes", async () => {
    const a = await signIn("analyst"), b = client((await login(await emailOf(a))).split(";")[0]); ok(await b.get("/auth/me")); const r = await a.post("/auth/password", { current: PASSWORD, next: "another-long-password" }); ok(r); expect((await b.get("/auth/me")).status).toBe(401); ok(await client(r.headers.get("set-cookie")!.split(";")[0]).get("/auth/me")); // this device continues with a new session
  });
});

describe("authorisation", () => {
  it("rejects every non-public endpoint without a session and every privileged one for a field worker", async () => {
    const worker = await signIn("employee"), open = new Set(["session", "team.portal"]); expect(ROUTES.length).toBeGreaterThan(150);
    for (const r of ROUTES) {
      if (r.perm === "public") continue;
      const p = r.path.replace(/:(\w+)/g, "x"), call = (c: Client) => (r.method === "get" ? c.get(p) : r.method === "post" ? c.post(p) : r.method === "put" ? c.put(p, {}) : r.method === "patch" ? c.patch(p, {}) : c.del(p));
      expect([r.method, p, (await call(client())).status]).toEqual([r.method, p, 401]); if (!open.has(r.perm)) expect([r.method, p, (await call(worker)).status]).toEqual([r.method, p, 403]);
    }
  }, 120_000);
  it("shows a worker only their own jobs and never another crew's customer", async () => {
    const mine = await assigned(w, { scheduled_start: slot(9, 2) }), other = await assigned(w, { scheduled_start: slot(9, 2) }, { employee_id: w.employee2 }), me = await signIn("employee", w.employee), day = new Date(slot(9, 2) + 4 * 3600_000).toISOString().slice(0, 10), d = ok(await me.get(`/team/day?day=${day}`));
    expect(d.orders.map((o: { id: string }) => o.id)).toEqual([mine]); expect(d.orders[0].customer_phone).toMatch(/^\+971/);
    for (const c of [me.get(`/team/orders/${other}`), me.post(`/team/orders/${other}/advance`, { to: "on_the_way" }), me.post(`/team/orders/${other}/notes`, { body: "x" }), me.post(`/team/orders/${other}/payment`, { amount_minor: 1, method: "cash" })]) expect((await c).status).toBe(404);
  });
  it("deletes a person for good, keeps their history and frees the email", async () => {
    const m = await signIn("administrator"), made = ok(await w.owner.post("/users", { email: "leaver@example.test", name: "Leaver", roles: ["customer_support"] })), gone = await signIn("customer_support"), email = await emailOf(gone), past = "SELECT COUNT(*) n FROM audit_logs WHERE entity_id=?";
    expect((await gone.del(`/users/${made.id}`)).status).toBe(403); expect((await m.del(`/users/${w.owner.userId}`)).status).toBe(403); expect((await w.owner.del(`/users/${w.owner.userId}`)).body.error).toBe("cannot_change_self");
    ok(await w.owner.del(`/users/${made.id}`)); expect((await w.owner.del(`/users/${made.id}`)).status).toBe(404); expect((await w.owner.patch(`/users/${made.id}`, { active: true })).status).toBe(404); expect((await w.owner.post(`/users/${made.id}/reset`)).status).toBe(404);
    expect((await gone.get("/customers")).status).toBe(200); ok(await m.del(`/users/${gone.userId}`)); expect((await gone.get("/customers")).status).toBe(401);
    expect((await rows("SELECT email,name,password_hash,active,(SELECT COUNT(*) FROM user_roles WHERE user_id=users.id)+(SELECT COUNT(*) FROM sessions WHERE user_id=users.id) left_over FROM users WHERE id=?", gone.userId))[0]).toEqual({ email: `${gone.userId}@deleted.invalid`, name: "Test customer_support", password_hash: null, active: 0, left_over: 0 });
    expect(ok(await w.owner.get("/users")).rows.some((x: { id: string }) => [made.id, gone.userId].includes(x.id))).toBe(false); expect(await count(past, gone.userId)).toBeGreaterThan(0);
    ok(await w.owner.post("/users", { email, name: "Back again", roles: ["dispatcher"] }));
  });
  it("stops people granting more access than they hold, and protects the owner", async () => {
    const m = await signIn("administrator"), a = ok(await m.post("/users", { email: "new@example.test", name: "New", roles: ["dispatcher"] })); expect(a.temporary_password.length).toBeGreaterThan(12);
    expect((await m.post("/users", { email: "o@example.test", name: "Oo", roles: ["owner"] })).body.error).toBe("cannot_grant_more_than_own"); expect((await m.patch(`/users/${w.owner.userId}`, { active: false })).status).toBe(403); expect((await m.patch(`/users/${m.userId}`, { roles: ["owner"] })).status).toBe(403);
    expect((await m.post("/roles", { name_en: "Eraser", name_ar: "مسح", permissions: ["data.erase"] })).status).toBe(403); expect((await w.owner.patch(`/users/${w.owner.userId}`, { active: false })).body.error).toBe("cannot_change_self");
    expect((await client((await login("new@example.test", a.temporary_password)).split(";")[0]).get("/orders")).body.error).toBe("password_change_required");
  });
});

describe("requests", () => {
  it("refuses cross-site writes", async () => {
    for (const origin of ["null", "https://evil.test"]) { const x = await raw("/api/auth/login", { method: "POST", headers: { origin, "x-requested-with": "easyswift", "content-type": "application/json" }, body: "{}" }); expect(x.status).toBe(403); await x.text(); }
    const h = { cookie: w.owner.cookie, "content-type": "application/json" }; for (const x of [{ ...h, origin: "https://evil.test", "x-requested-with": "easyswift" }, h]) { const r = await raw("/api/auth/logout", { method: "POST", headers: x, body: "{}" }); expect(r.status).toBe(403); await r.text(); } ok(await w.owner.get("/auth/me"));
  });
  it("returns field errors, refuses unknown fields and sends security headers", async () => {
    const r = await w.owner.post("/customers", { name: "", phone: "abc" }); expect(r.status).toBe(422); expect(r.body.detail.map((d: { path: string }) => d.path).sort()).toEqual(["name", "phone"]);
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'"); expect(r.headers.get("x-content-type-options")).toBe("nosniff"); expect((await w.owner.get("/nope")).status).toBe(404); expect((await w.owner.post("/records/service_categories", { name_en: "a", name_ar: "b", evil: 1 })).body.error).toBe("validation");
  });
  it("never writes personal details to the audit log", async () => {
    ok(await w.owner.post("/customers", { name: "Very Private Name", phone: "+971509998877", notes: "gate code 1234" })); expect((await rows("SELECT detail FROM audit_logs")).map((r) => r.detail ?? "").join(" ")).not.toMatch(/Very Private Name|509998877|gate code/); await expect(rows("DELETE FROM audit_logs")).rejects.toThrow(/append_only/);
  });
});

describe("deployment safety", () => {
  const live = { ...E, APP_ENV: "production", APP_HOST: "app.example.test", TEAM_HOST: "team.example.test", API_HOST: "api.example.test", PUBLIC_HOST: "example.test", WWW_HOST: "www.example.test", ACCESS_TEAM_DOMAIN: "t.cloudflareaccess.com", ACCESS_AUD: "aud", WHATSAPP_ADAPTER: undefined } as unknown as Env;
  it("refuses to run half-configured or with development stand-ins in production", () => {
    expect(configErrors(live)).toEqual([]); expect(configErrors({ ...live, ACCESS_AUD: undefined })).toEqual(["ACCESS_AUD"]); expect(configErrors({ ...live, WHATSAPP_ADAPTER: "dev" })).toEqual(["WHATSAPP_ADAPTER=dev"]);
    expect(configErrors({ ...live, WHATSAPP_ADAPTER: "meta", WHATSAPP_APP_SECRET: undefined, WHATSAPP_ACCESS_TOKEN: undefined })).toEqual(["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_APP_SECRET"]); expect(configErrors({ ...live, APP_ENV: "x" as never })).toContain("APP_ENV");
  });
  it("keeps each hostname to its own area", () => { expect(["app.example.test", "team.example.test", "api.example.test", "example.test", "worker.workers.dev"].map((h) => areaOf(live, h))).toEqual(["app", "team", "api", "site", null]); });
  it("verifies Cloudflare Access tokens itself", async () => {
    const safe = (s: string) => s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, ""), u = (o: unknown) => safe(btoa(JSON.stringify(o)));
    const k = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair, jwk = { ...((await crypto.subtle.exportKey("jwk", k.publicKey)) as JsonWebKey), kid: "k1" };
    const make = async (p: object, h: object = { alg: "RS256", kid: "k1" }) => { const d = `${u(h)}.${u({ iss: "https://t.cloudflareaccess.com", aud: ["aud"], exp: Date.now() / 1000 + 60, email: "Owner@Example.test", ...p })}`; return `${d}.${safe(btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k.privateKey, new TextEncoder().encode(d))))))}`; };
    const f = (async () => Response.json({ keys: [jwk] })) as unknown as typeof fetch, v = (t: string | undefined) => verifyAccess(live, t, Date.now(), f); expect(await v(await make({}))).toBe("owner@example.test");
    for (const claims of [{ exp: "invalid" }, { nbf: "invalid" }, { email: true }, { email: " " }, { aud: ["aud", 1] }]) {
      await expect(v(await make(claims))).rejects.toMatchObject({ code: "access_denied" });
    }
    for (const t of [undefined, "a.b.c", await make({ aud: ["other"] }), await make({ exp: 1 }), await make({ iss: "https://evil.test" }), await make({}, { alg: "none", kid: "k1" }), (await make({})).slice(0, -12) + "AAAAAAAAAAAA"]) await expect(v(t)).rejects.toMatchObject({ code: "access_denied" });
  });
  it("serves the site as unpublished until the owner turns it on, and never leaks private pages", async () => {
    const page = async (p: string) => (await raw(p)).text(), a = await raw("/"); expect(a.headers.get("content-security-policy")).toContain("script-src 'self'"); expect(await a.text()).toContain("noindex"); expect(await page("/robots.txt")).toContain("Disallow: /\n");
    ok(await w.owner.put("/settings", { site_published: true, open_time: "12:00", close_time: "00:00", standard_wash_min: 40, whatsapp_phone: "0500000000", site_privacy_ar: "نص <script>alert(1)</script>" })); const h = await page("/"); expect(h).toContain('dir="rtl"'); expect(h).toContain("https://wa.me/971500000000?text="); expect(h).not.toMatch(/ES-\d{6}|55\.75/);
    const s = (await page("/services")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " "); for (const x of ["غسيل خارجي صالون 30 درهم فورويل 35 درهم", "غسيل خارجي وداخلي صالون 45 درهم فورويل 50 درهم", "صالون 80 درهم فورويل 100 درهم", "صالون 110 درهم فورويل 140 درهم", "صالون 200 درهم فورويل 230 درهم", "4 غسلات خلال الشهر غسيل خارجي وداخلي صالون 150 درهم فورويل 180 درهم"]) expect(s).toContain(x);
    // Extras are priced inside a choice and never stand alone as cards.
    const html = await page("/services"), menu = JSON.parse(html.match(/<script type="application\/json" id="menu">(.*?)<\/script>/s)![1]!) as { addons: { id: string; prices: Record<string, { p: number }> }[] }; expect(Object.fromEntries(menu.addons.map((x) => [x.id, x.prices[""]!.p]))).toMatchObject({ svc_underbody: 2000, svc_engine: 1500 }); expect(html).not.toContain('data-item="svc_underbody"');
    expect(s).not.toMatch(/\d دقيقة/); for (const p of ["/", "/en", "/about"]) expect(await page(p)).not.toMatch(/الخزنة|Khaznah/);
    expect(await page("/coverage")).toContain("الخزنة إلى شرق مدينة العين");
    expect(await page("/en/coverage")).toContain("Al Khaznah to eastern Al Ain");
    expect(h).toContain("مدينة العين"); expect(h).toContain("40 دقيقة"); expect(h).toContain("منتصف الليل");
    expect(await page("/en/coverage")).not.toContain("Test zone"); expect(await page("/privacy")).not.toContain("<script>alert"); expect(await page("/sitemap.xml")).toContain(`${ORIGIN}/en/services`); const nf = await raw("/nope"); expect(nf.status).toBe(404); await nf.text();
  });
});

it("only serves public documents on the standalone production hosts", async () => {
  const env = { ...E, APP_ENV: "production", PUBLIC_HOST: "easyswift.online", WWW_HOST: "www.easyswift.online", ASSETS: { fetch: () => new Response("asset") } };
  const visit = (path: string, method = "GET", host = env.PUBLIC_HOST) => storefront.request("https://" + host + path, { method }, env);
  ok(await w.owner.put("/settings", { site_published: true }));
  const home = await visit("/en");
  expect(home.status).toBe(200);
  expect(home.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  const markup = await home.text();
  expect(markup).toContain("A car wash at your door");
  expect(markup).toContain('src="/wash.mp4"');
  expect(markup).toContain("loop muted playsinline");
  expect(markup).not.toContain('class="stages"');
  for (const path of ["/wash.js", "/wash.mp4", "/wash.webm", "/wash-poster.webp", "/mobile.webp"]) expect(await (await visit(path)).text()).toBe("asset");
  expect((await visit("/unlisted.mp4")).status).toBe(404);
  const partial = (range: string) => storefront.request("https://easyswift.online/wash.mp4", { headers: { range } }, env);
  const clip = await partial("bytes=1-3");
  expect(clip.status).toBe(206);
  expect(clip.headers.get("content-range")).toBe("bytes 1-3/5");
  expect(await clip.text()).toBe("sse");
  expect(await (await partial("bytes=-2")).text()).toBe("et");
  expect((await partial("bytes=40-")).status).toBe(416);
  expect((await visit("/services?q=x", "GET", env.WWW_HOST)).headers.get("location")).toBe("https://easyswift.online/services?q=x");
  expect(await (await visit("/wash.webp")).text()).toBe("asset");
  expect((await visit("/", "GET", "other.test")).status).toBe(404);
  for (const path of ["/app", "/api/orders", "/team", "/index.html", "/assets/private.js"]) {
    expect((await visit(path)).status).toBe(404);
  }
  expect((await visit("/", "POST")).status).toBe(404);
  ok(await w.owner.put("/settings", { site_published: false }));
  expect(await (await visit("/?preview=1")).text()).toContain("noindex");
});
describe("the Cloudflare gate follows the office", () => {
  // Cloudflare itself is simulated: only its documented request and response shapes are used.
  const gated = { ...E, ACCESS_API_TOKEN: "synthetic-token", ACCESS_ACCOUNT_ID: "0".repeat(32), ACCESS_AUD: "aud-office" } as Env, mail = (email: string) => ({ email: { email } });
  const fake = (reusable: boolean, include: unknown[], o: { status?: number } = {}) => {
    const p = { id: "pol", name: "Office", decision: "allow", include, exclude: [], require: [{ geo: { country_code: "AE" } }], session_duration: "24h", precedence: 1, created_at: "x", updated_at: "x" }, puts: { path: string; body: Record<string, unknown> }[] = [], other = { id: "other", aud: "aud-other", policies: [{ ...p, id: "pol-other" }] };
    setAccessFetch(async (url, init) => {
      const path = String(url).split("/access")[1]!, say = (result: unknown) => Response.json({ success: !o.status, result: o.status ? null : result }, { status: o.status ?? 200 }); expect((init!.headers as Record<string, string>).authorization).toBe("Bearer synthetic-token");
      if (init!.method === "PUT") { const body = JSON.parse(String(init!.body)); puts.push({ path, body }); p.include = body.include; return say(p); }
      return say(path.startsWith("/apps?") ? [other, { id: "app", aud: "aud-office", policies: [p] }] : path.startsWith("/policies?") ? (reusable ? [p] : []) : p);
    }); return { p, puts };
  };
  afterEach(() => setAccessFetch(null));
  it("adds one address, keeps every other rule, and repeats change nothing", async () => {
    for (const reusable of [true, false]) {
      const f = fake(reusable, [mail("owner@example.test")]); expect(await shutOut(gated, ["owner@example.test", "new@example.test"])).toEqual(["new@example.test"]);
      expect(await openGate(gated, "New@example.test")).toBe("done"); expect(await openGate(gated, "new@example.test")).toBe("done"); expect(f.puts.length).toBe(1); expect(f.puts[0]!.path).toBe(reusable ? "/policies/pol" : "/apps/app/policies/pol");
      expect(f.puts[0]!.body).toEqual({ name: "Office", decision: "allow", include: [mail("owner@example.test"), mail("new@example.test")], exclude: [], require: [{ geo: { country_code: "AE" } }], session_duration: "24h", ...(reusable ? {} : { precedence: 1 }) });
      expect(await closeGate(gated, "new@example.test")).toBe("done"); expect(f.p.include).toEqual([mail("owner@example.test")]);
      expect(await closeGate(gated, "owner@example.test")).toBe("failed"); expect(f.p.include).toEqual([mail("owner@example.test")]); // the gate is never left empty
    }
  });
  it("says so when Cloudflare refuses, when no policy fits, and when nothing is connected", async () => {
    fake(true, [mail("owner@example.test")], { status: 403 }); expect(await openGate(gated, "new@example.test")).toBe("failed");
    const f = fake(true, [{ group: { id: "g" } }]); expect(await openGate(gated, "new@example.test")).toBe("failed"); expect(f.puts).toEqual([]);
    fake(true, []); expect(await openGate({ ...gated, ACCESS_AUD: "unknown" }, "new@example.test")).toBe("failed"); expect(await openGate(E, "new@example.test")).toBe("off");
    const u = ok(await w.owner.post("/users", { email: "nogate@example.test", name: "No gate", roles: ["analyst"] })); expect(u.gate).toBe("off"); expect(ok(await w.owner.get("/users/gate"))).toEqual({ on: false, blocked: [] }); expect((await w.owner.post(`/users/${u.id}/gate`)).body.error).toBe("gate_off"); expect((await (await signIn("dispatcher")).post(`/users/${u.id}/gate`)).status).toBe(403);
  });
});
