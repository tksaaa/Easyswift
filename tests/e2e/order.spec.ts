import { expect, test, type Page } from "@playwright/test";
import { accessible, call, day, fits, get, open, photo, post, seed, t } from "./helpers";

type K = Parameters<typeof t>[0];
/** One booking from the first phone call to the paid invoice, through the real screens. */
test.describe.serial("a booking from start to finish", () => {
  let page: Page, field: Page, customer = "", order = "", ref = "";
  test.beforeAll(async ({ browser }) => { ({ page } = await open(browser, "owner")); ({ page: field } = await open(browser, "field", { width: 390, height: 844 })); });
  test.afterAll(async () => { await page?.context().close(); await field?.context().close(); });
  const step = (k: K, p = page) => p.getByRole("button", { name: t(k), exact: true });
  const status = (k: K, p = page) => expect(p.locator("main h1").locator("xpath=..").getByText(t(k), { exact: true }).first()).toBeVisible();

  test("adds a customer and refuses a second one with the same phone", async () => {
    await page.goto("/app/customers"); await step("cus.add").click(); const d = page.getByRole("dialog"); await d.getByLabel(t("f.name")).fill("Browser Test Customer"); await d.getByLabel(t("f.phone")).fill("050 777 1234"); await accessible(page); await d.getByRole("button", { name: t("u.save") }).click();
    await expect(page.getByRole("heading", { level: 1, name: /Browser Test Customer/ })).toBeVisible(); customer = page.url().split("/").pop()!; await expect(page.getByText("+971507771234").first()).toBeVisible();
    expect((await call(page, "POST", "/customers", { name: "Copy", phone: "+971507771234" })).status).toBe(409);
  });
  test("adds the car", async () => {
    await page.goto("/app/customers/vehicles"); await page.locator("main").getByRole("button", { name: new RegExp(`^${t("u.add")}`) }).first().click(); const d = page.getByRole("dialog").first(); await d.getByLabel(t("f.customer_id")).click(); await page.getByPlaceholder(t("u.search"), { exact: true }).last().fill("Browser Test"); await page.getByRole("option", { name: /Browser Test Customer/ }).click();
    await d.getByLabel(t("f.make")).fill("Toyota"); await d.getByLabel(t("f.model")).fill("Prado"); await d.getByLabel(t("f.category_id")).click(); await page.getByRole("option", { name: "SUV" }).click(); await d.getByRole("button", { name: t("u.save") }).click(); await expect(d).toBeHidden();
    expect((await get(page, `/customers/${customer}`)).vehicles[0].model).toBe("Prado");
  });
  test("creates a draft with a live price and a location chosen by search", async () => {
    await page.goto("/app/orders"); await step("u.new_order").first().click(); const d = page.getByRole("dialog").first(); await d.getByRole("combobox", { name: t("f.customer_id") }).click(); await page.getByPlaceholder(t("u.search"), { exact: true }).last().fill("Browser Test"); await page.getByRole("option", { name: /Browser Test Customer/ }).click();
    await d.getByLabel(t("f.vehicle_id"), { exact: true }).selectOption({ label: "Toyota Prado" }); await d.getByRole("button", { name: t("ord.more", { x: "Exterior and interior wash" }) }).click(); await expect(d.getByText(/50\.00/)).toBeVisible(); // the published SUV price
    await d.getByLabel(t("f.day"), { exact: true }).fill(day(6)); await d.getByLabel(t("f.time"), { exact: true }).fill("13:00"); await d.getByRole("button", { name: t("ord.set_location") }).click(); await d.getByLabel(t("m.search_place")).fill("Al Jimi"); await d.locator("ul button").filter({ hasText: "Al Jimi" }).first().click(); await expect(d.getByText(t("o.inside" as K), { exact: true })).toBeVisible(); await d.getByLabel(t("f.address")).fill("Test villa");
    await d.getByRole("button", { name: t("ord.save_draft") }).click(); await expect(page).toHaveURL(/orders\/ord_/); order = page.url().split("/").pop()!; ref = (await get(page, `/orders/${order}`)).ref; await status("o.draft");
  });
  test("confirms, schedules and assigns it, and refuses a double booking", async () => {
    await step("ord.do_confirmed" as K).click(); await status("o.confirmed" as K); await step("ord.do_scheduled" as K).click(); await status("o.scheduled" as K); await step("ord.do_assigned" as K).click(); const d = page.getByRole("dialog").first(); await d.getByText(t("f.employee_id"), { exact: true }).first().click(); await d.getByRole("combobox").click(); await page.getByRole("option").filter({ hasText: "١" }).first().click(); await d.getByRole("button", { name: t("ord.assign"), exact: true }).last().click(); await status("o.assigned" as K);
    const o = await get(page, `/orders/${order}`), start = o.scheduled_start + 15 * 60e3, other = await post(page, "/orders", { customer_id: customer, vehicle_category_id: "vcat_suv", items: [{ service_id: seed().services.basic, qty: 1 }], lat: 24.25, lng: 55.74, scheduled_start: start, allow_duplicate: true }); await post(page, `/orders/${other.id}/status`, { to: "confirmed" }); await post(page, `/orders/${other.id}/schedule`, { start });
    expect((await call(page, "POST", `/orders/${other.id}/assign`, { employee_id: o.employee_id })).status).toBe(409); await post(page, `/orders/${other.id}/status`, { to: "cancelled", reason: "test" });
  });
  test("shows it on the operations map", async () => {
    await page.goto(`/app/map?from=${day(6)}&to=${day(6)}`); await expect(page.locator(".maplibregl-canvas")).toBeVisible(); const m = await get(page, `/orders/map?from=${day(6)}&to=${day(6)}`); expect(m.rows.some((x: { ref: string; lat: number }) => x.ref === ref && x.lat > 24)).toBe(true); await page.locator("aside").getByText(ref).click(); await expect(page.getByRole("button", { name: t("m.open_order") })).toBeVisible();
  });
  test("the crew member completes it on a phone, with photos and cash", async () => {
    await field.goto("/team/upcoming"); await field.getByRole("link").filter({ hasText: "Browser Test Customer" }).click(); await expect(field.getByRole("heading", { name: ref })).toBeVisible(); await fits(field); await accessible(field);
    await step("tm.accept", field).click(); await expect(step("tm.accept", field)).toBeHidden();
    for (const [k, s] of [["tm.go_on_the_way", "o.on_the_way"], ["tm.go_arrived", "o.arrived"]] as [K, K][]) { await step(k, field).click(); await status(s, field); }
    const file = { name: "car.jpg", mimeType: "image/jpeg", buffer: await photo(field) }; await field.locator("input[type=file]").first().setInputFiles(file); await expect(field.locator("main img")).toHaveCount(1);
    await step("tm.go_washing" as K, field).click(); await status("o.washing" as K, field); await step("tm.go_quality_check" as K, field).click(); await status("o.quality_check" as K, field); await field.locator("input[type=file]").nth(1).setInputFiles(file); await expect(field.locator("main img")).toHaveCount(2);
    await step("fin.record_payment", field).click(); const pay = field.getByRole("dialog"); await pay.getByRole("button", { name: t("u.save") }).click(); await expect(pay).toBeHidden(); await expect(field.getByText(t("o.paid" as K), { exact: true })).toBeVisible();
    await step("tm.go_completed" as K, field).click(); const d = field.getByRole("dialog"); for (const b of await d.getByRole("checkbox").all()) await b.check(); await d.getByRole("button", { name: t("tm.go_completed" as K) }).click(); await expect(d).toBeHidden();
    const o = await get(page, `/orders/${order}`); expect(o.status).toBe("completed"); expect(o.payment_status).toBe("paid"); expect(o.media).toHaveLength(2);
  });
  test("hides the customer from the crew once the work is done", async () => { const r = await call(field, "GET", `/team/orders/${order}`); expect(r.text).not.toContain("+971507771234"); });
  test("issues an Arabic and an English invoice as PDF", async () => {
    await page.goto(`/app/orders/${order}`);
    for (const lang of ["ar", "en"] as const) {
      const made = page.waitForResponse((r) => r.url().endsWith("/api/invoices") && r.request().method() === "POST"); await step("fin.issue").click(); await page.getByRole("menuitem", { name: `${t("o.invoice" as K)} · ${t(`o.${lang}` as K)}` }).click(); const res = await made; expect(res.status()).toBe(200); const id = (await res.json()).media_id as string;
      const f = await page.context().request.get(`/api/files/${id}`); expect(f.headers()["content-type"]).toBe("application/pdf"); expect((await f.body()).subarray(0, 5).toString()).toBe("%PDF-");
    }
  });
  test("updates the dashboard and the ledger", async () => {
    const o = await get(page, `/orders/${order}`), l = await get(page, `/payments?q=${ref}`); expect(l.rows[0].amount_minor).toBe(o.total_minor); 
    const books = await get(page, "/finance/integrity"); expect(books).toMatchObject({ orders: [], subscriptions: [], loyalty: [] }); expect(books.ledger.ledger_minor).toBe(books.ledger.source_minor); expect(books.ledger.ledger_minor).not.toBe(0);
    await page.goto("/app/overview"); await expect(page.locator("main h1")).toBeVisible(); await page.waitForLoadState("networkidle"); await accessible(page);
  });
  test("refunds part of it once, however often the request repeats", async () => {
    const o = await get(page, `/orders/${order}`), id = o.payments[0].id, refund = () => call(page, "POST", `/payments/${id}/refund`, { amount_minor: 1000, reason: "test" }, "refund-once-key-1"), a = await refund(), b = await refund(); expect(a.status, a.text).toBe(200); expect([200, 409]).toContain(b.status);
    expect((await get(page, `/orders/${order}`)).refunded_minor).toBe(1000); await page.goto(`/app/orders/${order}`); await expect(page.locator("main").getByText(t("o.partial"), { exact: true }).first()).toBeVisible();
  });
});
