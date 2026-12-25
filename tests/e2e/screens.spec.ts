import { expect, test } from "@playwright/test";
import { accessible, at, call, day, fits, get, open, post, seed, t } from "./helpers";

type K = Parameters<typeof t>[0];
test("sign-in refuses a wrong password without saying which part was wrong", async ({ page }) => {
  const attempt = async (email: string) => { await page.goto("/app"); await page.locator("input[type=email]").fill(email); await page.locator("input[type=password]").fill("wrong-password-1"); await page.locator("button[type=submit]").click(); await expect(page.getByRole("alert")).toBeVisible(); return page.getByRole("alert").innerText(); };
  expect(await attempt("owner@example.test")).toBe(await attempt("nobody@example.test"));
});
test("Arabic is right-to-left, English left-to-right, and the choice is kept", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner", { lang: "ar" }), html = page.locator("html"), side = async () => (await page.locator("nav").first().boundingBox())!.x; await page.goto("/app/orders"); await expect(html).toHaveAttribute("dir", "rtl"); await expect(html).toHaveAttribute("lang", "ar"); await expect(page.locator("main h1")).toHaveText(t("nav.orders", undefined, "ar")); expect(await side()).toBeGreaterThan(700);
  await page.getByRole("button", { name: t("u.account", undefined, "ar") }).click(); await page.getByRole("menuitem", { name: "English" }).click(); await expect(html).toHaveAttribute("dir", "ltr"); await page.reload(); await expect(page.locator("main h1")).toHaveText(t("nav.orders")); expect(await side()).toBeLessThan(100); await ctx.close();
});
test("every main area opens without an error, and the short menu, its tabs and All sections lead to them", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"), crash: string[] = []; page.on("pageerror", (e) => crash.push(e.message));
  for (const p of ["overview", "more", "analytics/overview", "live", "orders", "orders/calendar", "dispatch", "routes", "whatsapp", "customers", "customers/subscriptions", "map", "geo/heatmap", "workforce/employees", "workforce/fleet", "workforce/fleet?tab=results", "finance/revenue", "analytics/forecast", "inventory/materials", "admin/settings", "admin/rules", "admin/brand", "admin/data", "admin/health"]) { await page.goto(`/app/${p}`); await expect(page.locator("main h1").first(), p).toBeAttached(); await expect(page.locator("main [role=alert]"), p).toHaveCount(0); } 
  const menu = page.getByRole("navigation", { name: t("u.main_menu") }); await page.goto("/app/overview"); await expect(menu.getByRole("link")).toHaveCount(9); await expect(menu.locator("[aria-current]")).toHaveText(t("nav.home"));
  await menu.getByRole("link", { name: t("nav.finance") }).click(); const tabs = page.getByRole("navigation", { name: t("nav.finance") }); await tabs.getByRole("link", { name: t("nav.expenses") }).click(); await expect(page.locator("main h1")).toHaveText(t("nav.expenses")); await expect(menu.locator("[aria-current]")).toHaveText(t("nav.finance"));
  await menu.getByRole("link", { name: t("office.schedule") }).click(); await expect(menu.locator("[aria-current]")).toHaveText(t("office.schedule"));
  await menu.getByRole("link", { name: t("nav.more") }).click(); await accessible(page); await page.locator("main").getByRole("link", { name: t("nav.health") }).click(); await expect(page.locator("main h1")).toHaveText(t("nav.health")); await expect(menu.locator("[aria-current]")).toHaveText(t("nav.more"));
  expect(crash).toEqual([]); await ctx.close();
});
test("geographic filters, heatmap privacy and route planning", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"), q = `from=${day(-29)}&to=${day(0)}`, every = (await get(page, `/orders?${q}&limit=1`)).total, zone = (await get(page, `/orders?${q}&zone=zone_04&limit=1`)).total; expect(zone).toBeGreaterThan(0); expect(zone).toBeLessThan(every);
  await page.goto("/app/geo/heatmap"); await expect(page.locator(".maplibregl-canvas")).toBeVisible(); const h = await get(page, `/analytics/heatmap?${q}&metric=orders`); expect(h.features.length).toBeGreaterThan(0); expect(h.withheld).toBeGreaterThanOrEqual(0); expect(JSON.stringify(h)).not.toMatch(/customer_id|"phone"/);
  // two stops have only one sensible order, and how much demo work lands on a day depends on the hour it was made, so take the first day with three
  let on = ""; for (const n of [1, 2, 3, 4]) if (!on && (await get(page, `/routes/compare?day=${day(n)}`)).options.length > 1) on = day(n); expect(on).not.toBe("");
  await page.goto(`/app/routes?day=${on}`); await expect(page.getByText(t("rt.nearest"))).toBeVisible(); await page.getByRole("button", { name: t("rt.save"), exact: true }).click(); await expect.poll(async () => (await get(page, `/routes?day=${on}`)).rows.length).toBe(1); await ctx.close();
});
for (const [lang, width, height] of [["ar", 390, 844], ["en", 390, 844], ["ar", 820, 1180]] as const) test(`fits a ${width}px screen in ${lang}`, async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner", { lang, width, height }); for (const p of ["overview", "orders", "map", "customers", "finance/payments", "whatsapp", "workforce/performance", "admin/settings"]) { await page.goto(`/app/${p}`); await expect(page.locator("main h1").first(), p).toBeAttached(); await page.waitForLoadState("networkidle"); await fits(page); } await accessible(page); await ctx.close();
});
test("exports one customer's data, and a CSV that spreadsheets cannot execute", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"), id = (await post(page, "/customers", { name: "=HYPERLINK(1)", phone: "+971507779999" })).id; expect(JSON.stringify(await get(page, `/customers/${id}/export`))).toContain("+971507779999");
  await post(page, "/orders", { customer_id: id, vehicle_category_id: "vcat_sedan", items: [{ service_id: seed().services.basic, qty: 1 }], scheduled_start: at(day(7), 12) }); const csv = await call(page, "GET", `/orders/export.csv?from=${day(7)}&to=${day(7)}`); expect(csv.status).toBe(200); expect(csv.text).toContain("'=HYPERLINK"); await ctx.close();
});
test("each role may do only its own work", async ({ browser }) => {
  for (const [who, yes, no] of [["finance_manager", "/payments", "/users"], ["dispatcher", "/dispatch", "/payments"], ["customer_support", "/conversations", "/expenses"], ["analyst", "/analytics/trends", "/users"]] as const) {
    const { page, ctx } = await open(browser, who), q = `?from=${day(0)}&to=${day(0)}&day=${day(0)}`; expect((await call(page, "GET", yes + q)).status, `${who} ${yes}`).toBe(200); expect((await call(page, "GET", no + q)).status, `${who} ${no}`).toBe(403); await page.goto("/app/admin/users"); await expect(page.locator("main table")).toHaveCount(0); await ctx.close();
  }
  const { page, ctx } = await open(browser, "field"); for (const p of ["/customers", "/orders", "/payments", "/settings"]) expect((await call(page, "GET", p)).status, p).toBe(403); await ctx.close();
});
test("a lost connection does not lose the crew's step, and a retry records it once", async ({ browser }) => {
  const owner = await open(browser, "owner"), s = seed(), c = (await post(owner.page, "/customers", { name: "Offline Test", phone: "+971507776666" })).id, start = at(day(6), 15), id = (await post(owner.page, "/orders", { customer_id: c, vehicle_category_id: "vcat_sedan", items: [{ service_id: s.services.basic, qty: 1 }], lat: 24.25, lng: 55.74, scheduled_start: start })).id; await post(owner.page, `/orders/${id}/status`, { to: "confirmed" }); await post(owner.page, `/orders/${id}/schedule`, { start }); await post(owner.page, `/orders/${id}/assign`, { employee_id: s.crew[0] });
  const { page, ctx } = await open(browser, "field", { width: 390, height: 844 }); await page.goto(`/team/orders/${id}`); const go = page.getByRole("button", { name: t("tm.go_on_the_way"), exact: true }); await expect(go).toBeVisible(); await ctx.setOffline(true); await expect(page.getByText(t("tm.offline"))).toBeVisible(); await go.click(); await expect(page.getByText(t("tm.offline_queue", { n: 1 }))).toBeVisible(); expect(await page.evaluate(() => localStorage.getItem("es.team.steps"))).not.toContain("Offline Test");
  await ctx.setOffline(false); await expect(page.getByText(t("tm.offline_queue", { n: 1 }))).toBeHidden({ timeout: 20_000 }); await expect(page.locator("main").getByText(t("o.on_the_way" as K), { exact: true }).first()).toBeVisible(); expect((await get(owner.page, `/orders/${id}`)).history.filter((h: { to_status: string }) => h.to_status === "on_the_way")).toHaveLength(1); await ctx.close(); await owner.ctx.close();
});
test("orders stay usable when the map provider is down, and a server fault offers a retry", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"); await page.route(/openfreemap/, (r) => r.abort()); await page.goto(`/app/map?from=${day(1)}&to=${day(1)}`); await expect(page.locator("aside").getByText(/ES-\d+/).first()).toBeVisible(); await page.locator("aside li button").first().click(); await expect(page.getByRole("button", { name: t("m.open_order") })).toBeVisible();
  await page.route(/\/api\/customers\?/, (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"internal"}' })); await page.goto("/app/customers"); await expect(page.locator("main").getByRole("button", { name: t("u.retry") })).toBeVisible({ timeout: 30_000 }); await ctx.close();
});
test("the public site stays closed until published and shows nothing private", async ({ browser, request }) => {
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /\n"); expect((await request.get("/api/orders")).status()).toBe(401);
  const ctx = await browser.newContext(), page = await ctx.newPage(); for (const p of ["/?preview=1", "/en/services?preview=1", "/coverage?preview=1"]) { await page.goto(p); await expect(page.locator("h1")).toBeVisible(); await accessible(page); expect(await page.content()).not.toMatch(/T 100\d\d|\b(24|55)\.\d{3,}|97150(?!0000000)\d{7}/); } await ctx.close();
});
test("sign-in survives one dropped connection, and an ended Access session reloads the page", async ({ page }) => {
  let posts = 0, loads = 0; page.on("load", () => loads++);
  await page.route("**/api/auth/login", (r) => (++posts === 1 ? r.abort("connectionreset") : r.fulfill({ status: 401, json: { error: "invalid_credentials" } })));
  const attempt = async () => { await page.locator("input[type=email]").fill("owner@example.test"); await page.locator("input[type=password]").fill("wrong-password-1"); await page.locator("button[type=submit]").click(); };
  await page.goto("/app"); await attempt();
  await expect(page.getByRole("alert")).toHaveText(t("e.invalid_credentials")); expect(posts).toBe(2); expect(loads).toBe(1);
  await page.unroute("**/api/auth/login"); await page.route("**/api/auth/login", (r) => r.fulfill({ status: 302, headers: { location: "https://access.example.test/login" } }));
  await attempt(); await expect.poll(() => loads).toBe(2);
});
test("the yard shows the same counts as Operations, opens a stage, and works without WebGL", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"), yard = page.getByRole("region", { name: t("yard.title") }), counts = async () => (await get(page, "/ops/board")).summary as Record<string, number>;
  await page.goto("/app/overview"); await expect(yard).toHaveAttribute("data-ready", "true"); const s = await counts();
  for (const k of ["open", "washing", "completed"] as const) await expect(yard.getByRole("link", { name: t(`ops.${k}`) }).locator("strong")).toHaveText(String(s[k]));
  await accessible(page); await yard.getByRole("link", { name: t("ops.washing") }).click(); await expect(page).toHaveURL(/operations\?stage=washing/);
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) { return kind.startsWith("webgl") ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest); } as typeof get; });
  await page.goto("/app/overview"); await expect(yard.getByRole("link")).toHaveCount(3); await expect(yard).not.toHaveAttribute("data-ready"); await expect(page.locator("main h1")).toBeVisible(); await ctx.close();
});
test("on a phone the dock reaches the main pages and starts a booking", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner", { width: 390, height: 844 }), dock = page.getByRole("navigation", { name: t("u.dock") }); await page.goto("/app/overview"); await expect(dock.locator("[aria-current]")).toHaveText(t("nav.home"));
  await dock.getByRole("link", { name: t("nav.customers") }).click(); await expect(page).toHaveURL(/customers/); await dock.getByRole("button", { name: t("u.new_order") }).click(); await expect(page.getByRole("dialog")).toBeVisible(); await ctx.close();
});
test("the owner adds a person, is told about the second gate, then deletes them", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner", { lang: "ar", width: 390, height: 844 }), ar = (k: K, p?: Parameters<typeof t>[1]) => t(k, p, "ar"), name = "موظف تجريبي", email = `leaver-${Date.now()}@example.test`; await page.goto("/app/admin/users");
  await page.getByRole("button", { name: ar("adm.add_user") }).click(); const form = page.getByRole("dialog"); await form.getByLabel(ar("f.name")).first().fill(name); await form.locator("input[type=email]").fill(email); await form.getByRole("checkbox").nth(1).check(); await form.locator("button[type=submit]").click();
  await expect(page.getByText(ar("adm.gate_note"))).toBeVisible(); await page.getByRole("button", { name: ar("adm.temp_done") }).click();
  const list = async () => (await get(page, "/users")).rows.some((x: { email: string }) => x.email === email); expect(await list()).toBe(true); await fits(page); await page.screenshot({ path: ".wrangler/users.png", fullPage: true });
  await page.locator("tr,li").filter({ hasText: email }).last().getByRole("button", { name: ar("u.delete"), exact: true }).click(); const ask = page.getByRole("alertdialog"); await expect(ask).toContainText(ar("adm.del_q", { x: name })); await page.waitForTimeout(400); await accessible(page); await ask.getByRole("button", { name: ar("u.delete"), exact: true }).click();
  await expect(page.getByText(email)).toHaveCount(0); expect(await list()).toBe(false); await ctx.close();
});
