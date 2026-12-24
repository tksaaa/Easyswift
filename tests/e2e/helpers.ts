import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { t as text, type Key, type Lang } from "../../packages/shared/src/i18n";
import { PASSWORD, SEED } from "./setup";

export const t = (k: Key, v?: Record<string, string | number>, l: Lang = "en") => text(l, k, v);
export const seed = () => JSON.parse(readFileSync(SEED, "utf8")) as { field: string; roles: Record<string, string>; teams: string[]; crew: string[]; services: Record<string, string>; orders: string[] };
/** A Dubai calendar day n days from today. */
export const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
export const at = (d: string, hour: number) => Date.parse(`${d}T00:00:00Z`) + (hour - 4) * 3600e3;
const ACCOUNTS = { owner: ["app", "owner@example.test"], field: ["team", "field@example.test"], finance_manager: ["app", "finance.manager@example.test"], dispatcher: ["app", "dispatcher@example.test"], customer_support: ["app", "customer.support@example.test"], analyst: ["app", "analyst@example.test"] } as const;
export type Who = keyof typeof ACCOUNTS;
/** One sign-in per person is reused, because the server allows a limited number of them in a quarter of an hour. */
const sessions = new Map<Who, Awaited<ReturnType<BrowserContext["cookies"]>>>();
export async function open(b: Browser, who: Who, { lang = "en", width = 1440, height = 900 }: { lang?: Lang; width?: number; height?: number } = {}): Promise<{ page: Page; ctx: BrowserContext }> {
  const ctx = await b.newContext({ viewport: { width, height } }); await ctx.addInitScript((l) => { if (!localStorage.getItem("es.lang")) localStorage.setItem("es.lang", l); }, lang);
  const page = await ctx.newPage(), [area, email] = ACCOUNTS[who], s = seed(), known = sessions.get(who); if (known) await ctx.addCookies(known); await page.goto(`/${area}`);
  const form = page.locator("input[type=email]"); await form.or(page.locator("main h1")).first().waitFor(); if (!(await form.count())) return { page, ctx };
  await page.locator("input[type=email]").fill(email); await page.locator("input[type=password]").fill(who === "owner" ? PASSWORD : who === "field" ? s.field : s.roles[who]!); await page.locator("button[type=submit]").click(); await page.locator("input[type=email]").waitFor({ state: "detached" }); sessions.set(who, await ctx.cookies());
  return { page, ctx };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read arbitrary response shapes
export interface Reply { status: number; body: Record<string, any>; text: string }
/** Calls the API as the signed-in person, through the browser's own session. */
export const call = (page: Page, method: string, path: string, body?: unknown, key?: string): Promise<Reply> => page.evaluate(async ([m, p, b, k]) => {
  const r = await fetch("/api" + p, { method: m as string, headers: { "x-requested-with": "easyswift", "idempotency-key": (k as string) ?? crypto.randomUUID(), ...(b ? { "content-type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }), text = await r.text();
  let body = {}; try { body = JSON.parse(text); } catch { /* csv or pdf */ } return { status: r.status, body, text };
}, [method, path, body, key] as const);
export const get = async (page: Page, path: string) => { const r = await call(page, "GET", path); expect(r.status, path + r.text.slice(0, 300)).toBe(200); return r.body; };
export const post = async (page: Page, path: string, body: unknown = {}) => { const r = await call(page, "POST", path, body); expect(r.status, path + r.text.slice(0, 300)).toBe(200); return r.body; };
export const accessible = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
export const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
/** A real, small picture: the server checks what the bytes are, not the file name. */
export const photo = async (page: Page) => Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d")!; x.fillStyle = "#35559e"; x.fillRect(0, 0, 64, 64); return c.toDataURL("image/jpeg").split(",")[1]!; }), "base64");
