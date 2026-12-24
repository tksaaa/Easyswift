import { writeFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { THEMES } from "../../packages/shared/src/settings";
import { accessible, fits, get, open, post, t } from "./helpers";

/** SHOTS=folder also saves pictures of the screens. The data in them is synthetic. */
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const phone = { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" as const };
/** Stands in for WhatsApp: nothing leaves this computer. */
const fakeWhatsApp = (ctx: BrowserContext) => ctx.route("https://wa.me/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>WhatsApp</title>" }));

test.describe.serial("from the website basket to a finished booking", () => {
  let owner: Page, ctx: BrowserContext, message = "", ref = "", id = ""; const FROM = "971508890011";
  const say = (x: object) => post(owner, "/dev/whatsapp/inbound", { from: FROM, name: FROM, ...x });
  const row = async () => (await get(owner, `/ops/board?q=${FROM}`)).rows[0];
  test.beforeAll(async ({ browser }) => { ({ page: owner, ctx } = await open(browser, "owner", { lang: "ar" })); });
  test.afterAll(() => ctx.close());

  test("the menu lists the monthly package, the packages, then single washes, and keeps extras inside", async ({ browser }) => {
    const c = await browser.newContext(phone), page = await c.newPage(); await page.goto("/?preview=1");
    expect(await page.locator(".menu-title").allInnerTexts()).toHaveLength(3); await expect(page.locator(".menu-title").first()).toHaveText("الباقة الشهرية");
    expect(await page.locator("#menu-1 [data-item], #menu-2 [data-item]").evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.item))).toEqual(["svc_gold", "svc_silver", "svc_bronze", "svc_full", "svc_exterior"]);
    await expect(page.locator(".service")).toHaveCount(6); await fits(page); await accessible(page); await page.locator("#services").scrollIntoViewIfNeeded(); await shot(page, "site-menu-mobile"); await c.close();
  });

  test("a visitor builds a basket, and the message carries exactly what was chosen", async ({ browser }) => {
    const c = await browser.newContext(phone), page = await c.newPage(); await fakeWhatsApp(c); await page.goto("/?preview=1"); const bar = page.locator(".basket-bar"), pick = page.locator("dialog.pick"), drawer = page.locator("dialog.drawer");
    await expect(bar).toBeHidden(); await page.locator('[data-item="svc_full"]').click(); await pick.getByRole("radio", { name: /فورويل/ }).check(); await pick.getByRole("button", { name: "زيادة" }).first().click();
    await expect(pick.locator(".sum bdi")).toHaveText("100 درهم"); await pick.getByRole("button", { name: /^إضافة: / }).last().click(); await expect(pick.locator(".extra-row.on small")).toHaveText("لعدد 1 من أصل 2"); await expect(pick.locator(".sum bdi")).toHaveText("110 درهم"); // one extra, not one for each car
    await accessible(page); await shot(page, "site-customise-mobile"); await pick.getByRole("button", { name: "أضف إلى السلة" }).click(); await expect(bar).toContainText("110 درهم");
    await page.locator('[data-item="svc_exterior"]').click(); await pick.getByRole("button", { name: "أضف إلى السلة" }).click(); await expect(bar).toContainText("140 درهم");
    await page.reload(); await expect(bar).toContainText("140 درهم"); expect(await page.evaluate(() => localStorage.getItem("es.basket"))).not.toMatch(/phone|name|lat|address/);
    await bar.click(); await expect(drawer).toContainText("هذا طلب وليس موعداً مؤكداً"); await expect(drawer).not.toContainText("[object"); await accessible(page); await shot(page, "site-basket-mobile");
    await drawer.getByRole("button", { name: /^حذف: / }).last().click(); await expect(drawer.locator(".sum bdi")).toHaveText("110 درهم");
    let status = 0; // the reply is read on its way in: the page leaves for WhatsApp at once, and the browser then forgets it
    await page.route("**/api/public/basket", async (x) => { const r = await x.fetch(); status = r.status(); const d = await r.json() as { ref: string; message: string }; ref = d.ref; message = d.message; await x.fulfill({ response: r }); });
    await drawer.getByRole("button", { name: "اطلب عبر واتساب" }).click(); await page.waitForURL("https://wa.me/**"); expect(status).toBe(200);
    expect(new URL(page.url()).searchParams.get("text")).toBe(message); expect(message).toContain(ref); expect(message).toContain("عدد السيارات: 2"); expect(message).toContain("× 1"); expect(message).toContain("110 درهم");
    expect((await get(owner, `/ops/board?q=${ref}`)).rows).toHaveLength(0); await c.close(); // a basket alone is not a booking
  });

  test("the sent message appears on two open screens without a refresh", async ({ browser }) => {
    const second = await open(browser, "dispatcher"), here = await ctx.newPage(), marks: number[] = [];
    for (const p of [here, second.page]) { await p.goto("/app/operations"); await expect(p.locator('[data-live="live"]')).toBeVisible(); }
    await expect(here.locator("[data-stage]")).toHaveCount(3); const sentAt = Date.now(); await say({ text: message, id: "wamid.ops.1" });
    await Promise.all([here, second.page].map(async (p) => { await expect(p.locator('[data-stage="open"] [data-order]').filter({ hasText: "889 0011" }).or(p.locator('[data-stage="open"] [data-order]').filter({ hasText: "8890011" }))).toBeVisible({ timeout: 20_000 }); marks.push(Date.now() - sentAt); }));
    await expect(here.locator("[data-whatsapp=test]")).toHaveAttribute("href", "/app/whatsapp");
    await expect(here.locator('[data-stage="open"] [data-order]').filter({ hasText: "8890011" }).or(here.locator('[data-stage="open"] [data-order]').filter({ hasText: "889 0011" }))).toContainText(t("ops.wa", undefined, "ar"));
    test.info().annotations.push({ type: "latency", description: marks.join(" ms, ") + " ms" }); if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/latency.txt`, marks.join("\n")); expect(Math.max(...marks)).toBeLessThan(15_000);
    await say({ text: message, id: "wamid.ops.1" }); await say({ lat: 24.2509, lng: 55.7355, id: "wamid.ops.2" }); await expect.poll(async () => (await row()).lat).toBeTruthy();
    const o = await row(); id = o.id; expect(o).toMatchObject({ intent_ref: ref, vehicle_count: 2, total_minor: expect.any(Number), customer_name: null, stage: "open" }); expect((await get(owner, `/ops/board?q=${FROM}`)).rows).toHaveLength(1);
    await here.close(); await second.ctx.close();
  });

  test("one tap starts the wash, and the board refuses Completed until it is paid", async () => {
    await post(owner, `/ops/orders/${id}/confirm`, { start: Date.now() + 3600_000 }); const now = await row(); expect(now.status).toBe("scheduled");
    const team = await post(owner, "/records/teams", { name: "فريق اختبار المتصفح", daily_capacity: 12 }); await post(owner, `/orders/${id}/assign`, { team_id: team.id }); // the seeded crews are busy today
    await owner.goto(`/app/operations?tab=board&q=${FROM}`); const card = owner.locator("[data-order]"), panel = owner.getByTestId("booking"); await expect(card).toHaveCount(1); await card.click(); await expect(panel).toBeVisible(); await accessible(owner);
    await panel.getByRole("button", { name: t("ops.start", undefined, "ar") }).click(); await expect(owner.locator('[data-stage="washing"] [data-order]')).toHaveCount(1); await owner.keyboard.press("Escape");
    await owner.locator('[data-stage="washing"] [data-order]').dragTo(owner.locator('[data-stage="completed"]')); const pay = owner.getByRole("dialog"); await expect(pay).toContainText(t("ops.pay_note", undefined, "ar")); await shot(owner, "ops-payment"); // the drop only asks for the payment
    expect((await row()).stage).toBe("washing"); await pay.getByRole("button", { name: t("ops.finish_only", undefined, "ar") }).click(); await expect(owner.locator('[data-stage="washing"]')).toContainText(t("ops.unpaid", undefined, "ar"));
    await owner.locator("[data-order]").click(); await panel.getByRole("button", { name: t("ops.pay", undefined, "ar") }).click(); const due = owner.getByRole("dialog").last(); await due.getByText(t("o.cash", undefined, "ar"), { exact: true }).click(); await due.getByRole("button", { name: t("ops.pay", undefined, "ar") }).click();
    await expect(owner.locator('[data-stage="completed"] [data-order]')).toHaveCount(1); expect(await row()).toMatchObject({ stage: "completed", payment_status: "paid", due_minor: 0 });
    await expect.poll(async () => (await get(owner, `/ops/orders/${id}`)).invoices.length, { timeout: 20_000 }).toBeGreaterThan(0);
  });
});

test("the operations page works in every theme, in both languages and on a phone", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner", { lang: "ar" }), crash: string[] = []; page.on("pageerror", (e) => crash.push(e.message));
  const tabs = page.getByRole("tab"), map = page.locator(".maplibregl-canvas");
  await page.goto("/app/operations");
  await expect(tabs).toHaveText([t("ops.board", undefined, "ar"), t("ops.map", undefined, "ar")]);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-stage]")).toHaveCount(3);
  await expect(map).toHaveCount(0);
  await tabs.last().click();
  await expect(page).toHaveURL(/tab=map/);
  await page.reload(); await expect(map).toBeVisible(); await expect(page.getByRole("tab")).toHaveCount(2); await expect(page.locator("[data-total]")).toHaveCount(5); await page.waitForTimeout(2500); await accessible(page); await shot(page, "ops-map-ar");
  await tabs.first().click(); await expect(page.locator("[data-stage]")).toHaveCount(3);
  for (const name of THEMES) { await page.evaluate((x) => { document.documentElement.dataset.theme = x; }, name); await page.waitForTimeout(400); await accessible(page); await shot(page, `ops-board-${name}`); }
  await page.setViewportSize({ width: 390, height: 844 }); await page.reload(); await expect(page.locator("[data-stage]")).toHaveCount(1); await fits(page); await accessible(page); await shot(page, "ops-board-mobile");
  await expect(page.locator('[data-live="live"]')).toBeVisible();
  await ctx.setOffline(true);
  await expect(page.locator('[data-live="offline"]')).toBeVisible();
  await ctx.setOffline(false);
  await expect(page.locator('[data-live="live"]')).toBeVisible();
  await page.goto("/app/operations?stage=washing");
  await expect(page.locator('[data-stage="washing"]')).toBeVisible();
  await page.getByRole("group", { name: t("ops.stage", undefined, "ar") }).getByRole("button").first().click();
  await expect(page.locator('[data-stage="open"]')).toBeVisible();
  await page.goto("/app/live"); await expect(page.locator(".maplibregl-canvas")).toBeVisible(); await fits(page); await page.waitForTimeout(1500); await shot(page, "ops-map-mobile");
  await page.setViewportSize({ width: 1440, height: 900 }); await page.evaluate(() => localStorage.setItem("es.lang", "en")); await page.goto("/app/operations"); await expect(tabs.first()).toHaveText(t("ops.board")); await tabs.last().click(); await expect(map).toBeVisible(); await expect(page.getByRole("heading", { name: t("nav.ops"), level: 1 })).toBeVisible(); await page.waitForTimeout(2000); await shot(page, "ops-map-en"); expect(crash).toEqual([]); await ctx.close();
});
