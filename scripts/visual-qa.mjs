/** Opens every page in a real browser, saves screenshots and reports errors, sideways scrolling and accessibility problems.
 *  node scripts/visual-qa.mjs [desktop-ar|desktop-en|dark|sand|pearl|tablet|mobile|mobile-en|mobile-sand|team|site|site-themes ...]   needs a seeded server (SEED_URL) */
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync } from "node:fs";
const BASE = process.env.SEED_URL ?? "http://localhost:8788", S = JSON.parse(readFileSync(process.env.SEED_FILE ?? ".wrangler/seed.json", "utf8")), OUT = process.env.OUT ?? "test-results/visual", only = process.env.ONLY?.split(",");
const NAV = ["overview", "live", "daily", "notifications", "orders", "orders/new", "orders/active", "orders/scheduled", "orders/calendar", "dispatch", "routes", "ai", "ai/conversations", "ai/tasks", "ai/tasks?tab=files", "ai/studio", "ai/studio?tab=campaigns", "ai/approvals", "ai/approvals?tab=done", "ai/memory", "ai/knowledge", "ai/connections", "ai/usage", "ai/activity", "ai/settings", "ai/settings?tab=limits", "ai/settings?tab=tools", "whatsapp", "conversations", "quick-replies", "templates", "communications", "customers", "customers/vehicles", "customers/locations", "customers/segments", "customers/retention", "customers/duplicates", "customers/loyalty", "customers/subscriptions", "map", "geo/heatmap", "geo/districts", "geo/coverage", "geo/zones", "geo/profitability", "geo/expansion", "workforce/employees", "workforce/teams", "workforce/schedules", "workforce/attendance", "workforce/assignments", "workforce/performance", "workforce/fleet", "workforce/fleet?tab=vehicles", "workforce/fleet?tab=results", "admin/rules", "admin/brand", "finance/revenue", "finance/payments", "finance/expenses", "finance/refunds", "finance/invoices", "finance/reconciliation", "finance/profitability", "finance/reports", "analytics/orders", "analytics/customers", "analytics/revenue", "analytics/services", "analytics/employees", "analytics/geography", "analytics/forecast", "analytics/marketing", "inventory/materials", "inventory/equipment", "inventory/movements", "inventory/suppliers", "inventory/maintenance", "inventory/alerts", "admin/settings", "admin/services", "admin/zones", "admin/users", "admin/integrations", "admin/flags", "admin/audit", "admin/security", "admin/data", "admin/health", "account", "nowhere"];
const V = {
  laptop: [1280, 800, "en", "pearl"], landscape: [1024, 768, "ar", "dark"],
  portrait: [768, 1024, "en", "light"], compact: [360, 800, "ar", "sand"], "desktop-ar": [1440, 900, "ar", "light"], "desktop-en": [1440, 900, "en", "light"], dark: [1440, 900, "ar", "dark"], sand: [1440, 900, "ar", "sand"], pearl: [1440, 900, "en", "pearl"], tablet: [820, 1180, "ar", "light"], mobile: [390, 844, "ar", "light"], "mobile-en": [390, 844, "en", "dark"], "mobile-sand": [390, 844, "ar", "sand"] };
const names = process.argv.slice(2).length ? process.argv.slice(2) : [...Object.keys(V), "team", "site", "site-themes"], b = await chromium.launch(); let bad = 0;
async function visit(page, url, file, log) {
  log.length = 0; await page.goto(BASE + url, { waitUntil: "domcontentloaded" }); await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(350);
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: `${OUT}/${file}.png`, fullPage: process.env.FULL === "1" });
  const wide = await page.evaluate(() => { const d = document.documentElement; return d.scrollWidth > d.clientWidth + 1 ? d.scrollWidth - d.clientWidth : 0; }), keys = await page.evaluate(() => (document.body.innerText.match(/\b(?:[a-z]{1,6}\.[a-z_]{3,}|undefined|NaN|\[object)\b/g) ?? []).filter((x) => !/example\.test|\.csv|^(easy|auth|backup|order|orders|user|role|zone|import|report|payment|customer|settings|flag|conversation|expense|stock|geo|wa|whatsapp|team|wamid)\./.test(x)).slice(0, 5));
  const axe = process.env.AXE === "0" ? [] : (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}(${v.nodes.length}) ${v.nodes[0].target.join(" ").slice(0, 110)} ${v.id === "color-contrast" ? v.nodes[0].any[0]?.message.slice(0, 110) : ""}`);
  const issues = [...new Set(file.endsWith("login") ? log.filter((x) => !x.includes("401")) : log), ...(wide ? [`scrolls sideways by ${wide}px`] : []), ...keys.map((k) => `raw text: ${k}`), ...axe.map((x) => `axe ${x}`)]; if (issues.length) { bad += issues.length; console.log(`${file}\n   ${issues.join("\n   ")}`); }
}
const watch = (page) => { const log = []; page.on("console", (m) => { if (m.type() === "error") log.push("console: " + m.text().slice(0, 220)); }); page.on("pageerror", (e) => log.push("crash: " + e.message.slice(0, 220))); page.on("response", (r) => { if (r.status() >= 400) log.push(`http ${r.status()} ${new URL(r.url()).pathname}`); }); return log; };
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Use a local test server");
const login = async (page, area, email, password) => { await page.goto(`${BASE}/${area}`); await page.fill("input[type=email]", email); await page.fill("input[type=password]", password); await page.click("button[type=submit]"); await page.waitForSelector("#main h1, nav", { timeout: 15000 }); };
for (const n of names) {
  console.log("Reviewing", n); mkdirSync(`${OUT}/${n}`, { recursive: true });
  if (V[n]) {
    const [width, height, lang, theme] = V[n], ctx = await b.newContext({ viewport: { width, height }, colorScheme: theme === "dark" ? "dark" : "light" }); await ctx.addInitScript(([l, t]) => { localStorage.setItem("es.lang", l); localStorage.setItem("es.theme", t); }, [lang, theme]);
    const page = await ctx.newPage(), log = watch(page); await visit(page, "/app", `${n}/00-login`, log); await login(page, "app", "owner@example.test", S.password);
    const c = await page.evaluate(async () => (await (await fetch("/api/customers?limit=1")).json()).rows[0].id), w = await page.evaluate(async () => (await (await fetch("/api/conversations?limit=1")).json()).rows[0]?.id), ai = (S.ai ?? []).map((x) => "ai/" + x);
    for (const [k, p] of [...NAV, `orders/${S.orders[0]}`, `orders/${S.orders[8]}`, `customers/${c}`, `whatsapp/${w}`, ...ai].entries()) if (!only || only.some((o) => o.startsWith("=") ? p === o.slice(1) : p.startsWith(o))) await visit(page, "/app/" + p, `${n}/${String(k + 1).padStart(2, "0")}-${p.replaceAll(/[/?=]/g, "_").slice(0, 34)}`, log);
    await ctx.close();
  } else if (n === "team") for (const [lang, theme] of [["ar", "sand"], ["en", "dark"]]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: theme === "dark" ? "dark" : "light", hasTouch: true }); await ctx.addInitScript(([l, t]) => { localStorage.setItem("es.lang", l); localStorage.setItem("es.theme", t); }, [lang, theme]);
    const page = await ctx.newPage(), log = watch(page); await visit(page, "/team", `team/${lang}-login`, log); await login(page, "team", "field@example.test", S.field);
    for (const p of ["", "upcoming", "completed", "attendance", "me"]) await visit(page, `/team/${p}`, `team/${lang}-${p || "today"}`, log);
    const o = await page.evaluate(async () => (await (await fetch(`/api/team/day?day=${new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10)}`)).json()).orders.map((x) => x.id)); for (const [k, x] of o.slice(0, 2).entries()) await visit(page, `/team/orders/${x}`, `team/${lang}-order${k}`, log); await ctx.close();
  } else if (n === "site-themes") for (const theme of ["sand", "pearl", "dark"]) for (const [width, height] of [[1440, 900], [390, 844]]) {
    const ctx = await b.newContext({ viewport: { width, height } }), page = await ctx.newPage(), log = watch(page); await ctx.addInitScript((t) => localStorage.setItem("es.theme", t), theme);
    for (const p of ["/", "/services", "/en/contact", "/faq"]) await visit(page, `${p}?preview=1`, `${n}/${theme}-${width}-${p.replaceAll("/", "_")}`, log); await ctx.close();
  } else for (const [width, height] of [[1440, 900], [390, 844]]) {
    const ctx = await b.newContext({ viewport: { width, height } }), page = await ctx.newPage(), log = watch(page);
    for (const p of ["/", "/en", "/services", "/en/services", "/how-it-works", "/coverage", "/en/coverage", "/faq", "/contact", "/en/contact", "/about", "/privacy", "/terms", "/soon"]) await visit(page, p === "/soon" ? "/" : `${p}?preview=1`, `site/${width}-${p.replaceAll("/", "_")}`, log); await ctx.close();
  }
}
await b.close(); console.log(`${bad} issue(s)`); process.exit(bad ? 1 : 0);
