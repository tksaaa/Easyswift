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
