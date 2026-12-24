import { expect, test, type Page } from "@playwright/test";
import { accessible, call, fits, get, open, post, t } from "./helpers";

/* No provider is connected here: the built-in analyst answers, and nothing leaves the machine. */
const ask = async (page: Page, text: string) => { await page.goto("/app/ai"); await page.locator("form textarea, textarea").last().fill(text); await page.getByRole("button", { name: t("agt.send"), exact: true }).click(); await page.waitForURL(/\/ai\/c\//); };

test("a question is answered from the records, and stays in the history", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"); await ask(page, "Do we need a second vehicle? Use the last three months.");
  await expect(page.getByText(t("agt.st_completed")).first()).toBeVisible({ timeout: 30_000 }); await expect(page.locator("main article table").first()).toBeVisible(); await accessible(page);
  const url = page.url(); await page.goto("/app/ai/conversations"); await page.getByRole("link", { name: /second vehicle/ }).first().click(); await expect(page).toHaveURL(url); await expect(page.locator("main article table").first()).toBeVisible(); await ctx.close();
});
test("a WhatsApp campaign stops at an approval that cannot be given while its checks fail", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"), sent = async () => (await get(page, "/ai/campaigns")).rows.length as number, before = await sent(); await ask(page, "Prepare a WhatsApp campaign for customers who haven't booked in 30 days");
  const card = page.locator("main").getByRole("button", { name: t("agt.approve"), exact: true }); await expect(card).toBeVisible({ timeout: 30_000 }); await expect(card).toBeDisabled();
  const id = (await get(page, "/ai/approvals?status=open")).rows[0].id as string, a = await get(page, `/ai/approvals/${id}`), forced = await call(page, "POST", `/ai/approvals/${id}/decide`, { decision: "approve", hash: a.payload_hash }); expect(forced.status).toBeGreaterThanOrEqual(400);
  await page.goto(`/app/ai/approvals?id=${id}`); await accessible(page); await page.getByRole("button", { name: t("agt.reject"), exact: true }).first().click(); await page.getByRole("alertdialog").getByRole("button", { name: t("agt.reject"), exact: true }).click(); await expect(page.getByText(t("agt.rejected_toast"))).toBeVisible();
  expect((await get(page, `/ai/approvals/${id}`)).status).toBe("rejected"); expect(await sent()).toBe(before); await ctx.close();
});
test("the studio draws an advert, and nothing is published without a connected account", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner", { lang: "ar" }), p = await post(page, "/ai/projects", { kind: "image", title: "E2E", format: "post" }); await post(page, `/ai/projects/${p.id}/compose`); await page.goto(`/app/ai/studio/${p.id}`);
  const img = page.locator("main img").first(); await expect(img).toBeVisible(); expect(await img.evaluate((e: HTMLImageElement) => e.decode().then(() => [e.naturalWidth, e.naturalHeight]))).toEqual([1080, 1350]);
  // the request is only a card; with no account connected it cannot be approved, and no post is made
  const id = (await post(page, `/ai/projects/${p.id}/publish`, { connection_id: "instagram_1" })).id as string, a = await get(page, `/ai/approvals/${id}`); expect(a.preview.checks.some((c: { ok: boolean }) => !c.ok)).toBe(true); expect((await call(page, "POST", `/ai/approvals/${id}/decide`, { decision: "approve", hash: a.payload_hash })).status).toBeGreaterThanOrEqual(400); expect((await get(page, "/ai/publications")).rows).toHaveLength(0); await ctx.close();
});
test("a budget is set and shown, and keys are never sent back", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner"); await page.goto("/app/ai/usage"); await page.getByRole("button", { name: t("agt.budget_add") }).click(); await page.getByRole("dialog").getByRole("textbox", { name: t("agt.budget_limit") }).fill("50"); await page.getByRole("dialog").getByRole("button", { name: t("u.save"), exact: true }).click(); await expect(page.getByRole("dialog")).toHaveCount(0);
  const b = (await get(page, "/ai/usage")).budgets; expect(b).toHaveLength(1); expect(b[0]).toMatchObject({ scope: "monthly", limit_minor: 5000 }); expect((await call(page, "DELETE", `/ai/budgets/${b[0].id}`)).status).toBeLessThan(300);
  expect(JSON.stringify(await get(page, "/ai/connections"))).not.toMatch(/"(client_secret|secret|cipher\w*|\w*token|key)":/i); await ctx.close();
});
test("ordinary staff have no way in", async ({ browser }) => {
  const { page, ctx } = await open(browser, "dispatcher"); for (const p of ["/ai/overview", "/ai/conversations", "/ai/approvals", "/ai/connections", "/ai/usage"]) expect((await call(page, "GET", p)).status, p).toBe(403); expect((await call(page, "POST", "/ai/messages", { text: "hi" })).status).toBe(403);
  await expect(page.locator("nav").first().getByText(t("nav.agent"), { exact: true })).toHaveCount(0); await ctx.close();
});
for (const lang of ["ar", "en"] as const) test(`agent pages fit a phone in ${lang}`, async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner", { lang, width: 390, height: 844 }); for (const p of ["ai", "ai/tasks", "ai/studio", "ai/approvals", "ai/memory", "ai/knowledge", "ai/connections", "ai/usage", "ai/activity", "ai/settings"]) { await page.goto(`/app/${p}`); await expect(page.locator("main h1").first(), p).toBeAttached(); await page.waitForLoadState("networkidle"); await expect(page.locator("main [role=alert]"), p).toHaveCount(0); await fits(page); } await ctx.close();
});

test("starter questions preserve the draft, attachment and explicit model choice", async ({ browser }) => {
  const { page, ctx } = await open(browser, "owner");
  await page.goto("/app/ai");
  const main = page.locator("main"), input = main.locator("textarea");
  await input.fill("Use the attached figures");
  await main.locator("input[type=file]").setInputFiles({ name: "figures.txt", mimeType: "text/plain", buffer: Buffer.from("Synthetic figures") });
  await expect(main.getByText("figures.txt")).toBeVisible();
  const model = main.getByLabel(t("agt.model"), { exact: true });
  await model.selectOption("local:analyst");
  await main.getByRole("button", { name: t("agt.ex_today") }).click();
  await expect(input).toHaveValue("Use the attached figures\n" + t("agt.ex_today"));
  await expect(model).toHaveValue("local:analyst");
  await expect(main.getByText("figures.txt")).toBeVisible();
  await ctx.close();
});
