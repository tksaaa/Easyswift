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

test("visitors can browse photos, filter services and prepare a vehicle-specific WhatsApp request", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("/?preview=1");
  await page.locator(".slider button").last().click();
  await expect(page.locator(".gallery")).toHaveAttribute("data-slide", "1");
  await page.locator(".actions .ghost").click();
  await page.getByRole("button", { name: "الباقات", exact: true }).click();
  await expect(page.locator(".service:visible")).toHaveCount(3);
  const offer = page.locator(".service.polish");
  await offer.locator("summary").click();
  await expect(offer.locator(".includes")).toContainText("تنظيف المحرك");
  await offer.getByRole("button", { name: /فورويل/ }).click();
  const url = new URL((await offer.locator(".reserve").getAttribute("href"))!);
  expect(url.origin).toBe("https://wa.me");
  expect(url.searchParams.get("text")).toContain("الباقة الذهبية · فورويل");
  await page.getByRole("button", { name: "الباقة الشهرية", exact: true }).click();
  await expect(page.locator(".service:visible")).toHaveCount(1);
  await expect(page.locator(".monthly .terms")).toBeVisible();
  await accessible(page);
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
