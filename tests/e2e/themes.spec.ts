import { expect, test } from "@playwright/test";
import { THEMES } from "../../packages/shared/src/settings";
import { accessible, open, t } from "./helpers";

const ground = () => getComputedStyle(document.body).backgroundColor;
/** Blue and pearl both stand on white, so a theme is told apart by its ground and its heading colour together. */
const look = () => ["body", "h1", "a.btn"].map((x) => { const e = document.querySelector(x); return e ? getComputedStyle(e).backgroundColor + getComputedStyle(e).color : ""; }).join("|");
test("the public site offers every theme, keeps the visitor's choice and stays readable in each", async ({ browser }) => {
  const ctx = await browser.newContext(), page = await ctx.newPage(), seen = new Set<string>(); await page.goto("/en?preview=1");
  for (const name of THEMES) {
    await page.locator(".themes summary").click(); await page.locator(`.themes [data-set-theme="${name}"]`).click(); await expect(page.locator("html")).toHaveAttribute("data-theme", name);
    await page.reload(); await expect(page.locator("html")).toHaveAttribute("data-theme", name); await expect(page.locator(`[data-set-theme="${name}"]`).first()).toHaveAttribute("aria-pressed", "true"); seen.add(await page.evaluate(look)); await accessible(page);
  }
  expect(seen.size).toBe(THEMES.length); await page.goto("/services?preview=1"); await expect(page.locator("html")).toHaveAttribute("data-theme", THEMES[THEMES.length - 1]!); await ctx.close();
});
test("the dashboard switches to the sand theme and remembers it", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"); await page.goto("/app/orders"); const before = await page.evaluate(ground);
  await page.getByRole("button", { name: t("u.theme"), exact: true }).click(); await page.getByRole("menuitem", { name: t("u.th_sand") }).click(); await expect(page.locator("html")).toHaveAttribute("data-theme", "sand");
  await page.reload(); await expect(page.locator("main h1")).toBeVisible(); expect(await page.evaluate(ground)).not.toBe(before); await accessible(page); await ctx.close();
});

test("visitors can browse photos and jump to a part of the menu", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("/?preview=1");
  await page.locator(".slider button").last().click();
  await expect(page.locator(".gallery")).toHaveAttribute("data-slide", "1");
  await page.getByRole("link", { name: "الباقات", exact: true }).click();
  await expect(page.locator("#menu-1 h3").first()).toBeInViewport();
  await ctx.close();
});

test("without scripts every service still opens WhatsApp with its name", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false }), page = await ctx.newPage();
  await page.goto("/?preview=1");
  const url = new URL((await page.locator('[data-item="svc_gold"]').getAttribute("href"))!);
  expect(url.origin).toBe("https://wa.me");
  expect(url.searchParams.get("text")).toContain("الباقة الذهبية");
  await ctx.close();
});

test("the wash film loops automatically without a toolbar and respects motion preferences", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  await page.goto("/?preview=1#wash");
  const film = page.locator("#wash video");
  await film.scrollIntoViewIfNeeded();
  await expect(film).toBeInViewport();
  await expect(page.locator("#wash .stages, #wash [data-at], #wash video[controls]")).toHaveCount(0);
  await expect(film).toHaveJSProperty("loop", true);
  await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.1);
  await film.evaluate((v: HTMLVideoElement) => { v.currentTime = 6; });
  await expect(page.locator(".film-caption span:visible")).toHaveAttribute("data-start", "5.4");
  await film.evaluate((v: HTMLVideoElement) => { v.currentTime = v.duration - 1; });
  await expect(page.locator(".film-caption span:visible")).toHaveAttribute("data-start", "11.7");
  await expect(page.locator(".film-caption span:visible")).toHaveAttribute("data-start", "0");
  await expect(film).toHaveJSProperty("paused", false);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en?preview=1#wash");
  await film.scrollIntoViewIfNeeded();
  await expect(page.locator(".scene.ready")).toBeVisible();
  await expect(film).toHaveJSProperty("paused", true);
  await page.locator(".slider .watch").click();
  await expect(film).toHaveJSProperty("paused", false);
  await page.getByRole("button", { name: "Pause", exact: true }).press("Space");
  await expect(film).toHaveJSProperty("paused", true);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(film).toHaveJSProperty("paused", false);
  await ctx.close();
});

test("a fresh visit, reload and history return start at the top while section links still work", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?preview=1#wash");
  const atTop = async () => {
    await expect.poll(() => page.evaluate(() => [location.hash, scrollY])).toEqual(["", 0]);
    expect(new URL(page.url()).searchParams.get("preview")).toBe("1");
  };
  await atTop();
  await page.locator(".slider .watch").click();
  await expect(page.locator("#wash video")).toBeInViewport();
  await page.reload();
  await atTop();
  await page.locator(".actions .ghost").click();
  await expect(page.locator("#services")).toBeInViewport();
  await page.goto("/en?preview=1");
  await page.goBack();
  await atTop();
});

test("tapping a price selects that car, with editable extras on washes and monthly plans", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 730 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("/services?preview=1");
  const pick = page.locator("dialog.pick");
  const prices = (id: string) => page.locator(".service").filter({ has: page.locator(`[data-item="${id}"]`) }).locator(".prices button");
  await prices("svc_full").last().tap();
  await expect.poll(() => pick.locator(".sheet-body").evaluate(el => el.clientHeight)).toBeGreaterThan(400);
  await expect(pick.locator(".types")).toBeInViewport({ ratio: 1 });
  await expect(pick.locator(".extra-row").first()).toBeInViewport({ ratio: 1 });
  await expect(pick.locator(".sheet-foot button")).toBeInViewport({ ratio: 1 });
  await expect(pick.getByRole("radio", { name: /فورويل/ })).toBeChecked();
  const extra = pick.locator(".extra-row").filter({ hasText: "تنظيف المحرك" });
  await expect(extra.locator("button")).toHaveText("+");
  await extra.locator("button").tap();
  await expect(extra.locator("button")).toHaveText("−");
  await expect(pick.locator(".sum bdi")).toHaveText("65 درهم");
  await pick.getByRole("radio", { name: /صالون/ }).tap();
  await expect(pick.locator(".sum bdi")).toHaveText("60 درهم");
  await extra.tap();
  await expect(extra.locator("button")).toHaveText("+");
  await expect(pick.locator(".sum bdi")).toHaveText("45 درهم");
  await pick.locator(".sheet-foot button").tap();
  await prices("plan-0").first().tap();
  await expect(pick.getByRole("radio", { name: /صالون/ })).toBeChecked();
  await extra.locator("button").tap();
  await expect(pick.locator(".sum bdi")).toHaveText("165 درهم");
  await pick.locator(".sheet-foot button").tap();
  await page.reload();
  await page.locator(".basket-bar").tap();
  const drawer = page.locator("dialog.drawer");
  await expect(drawer.locator(".sum bdi")).toHaveText("210 درهم");
  await drawer.locator(".lines li").last().locator(".link").first().tap();
  await expect(extra.locator("button")).toHaveAttribute("aria-pressed", "true");
  await pick.getByRole("radio", { name: /فورويل/ }).tap();
  await pick.locator(".sheet-foot button").tap();
  await expect(drawer.locator(".sum bdi")).toHaveText("240 درهم");
  await expect(drawer.locator(".lines li").last()).toContainText("تنظيف المحرك");
  await expect(drawer.locator(".lines li").last()).toContainText("فورويل");
  await ctx.close();
});
