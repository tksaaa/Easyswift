/** Standalone storefront. Only the public renderer and explicitly listed static
 * resources are deployed. No sign-in, staff API, cron or queue handlers. The one write is a priced basket. */
import { Hono } from "hono";
import type { App } from "../http";
import { ApiError, readLimited, SYSTEM } from "../lib";
import { saveBasket } from "../services/baskets";
import { siteAsset } from "./asset";
import { plainHttp, secure } from "../headers";
import { site } from "./site";

const storefront = new Hono<App>();
const files = /^\/(?:brand\/[a-z0-9-]+\.(?:png|webp)|fonts\/[a-z0-9-]+\.woff2|site\.css|theme\.js|wash\.js|order\.js|wash\.mp4|wash\.webm|wash-poster\.webp|favicon\.ico|(?:wash|hero|mobile|interior|polish|monthly|wheel|steam)\.webp)$/;
storefront.use("*", async (c, next) => {
  const url = new URL(c.req.url);
  const { PUBLIC_HOST, WWW_HOST } = c.env;
  if (!PUBLIC_HOST || !c.env.DB || !c.env.ASSETS || c.env.APP_ENV !== "production") return secure(c, c.text("Unavailable", 503), "site");
  if (url.hostname === WWW_HOST) {
    url.host = PUBLIC_HOST;
    url.protocol = "https:";
    url.port = "";
    return secure(c, c.redirect(url.toString(), 301), "site");
  }
  if (url.hostname !== PUBLIC_HOST) return secure(c, c.text("Not found", 404), "site");
  const http = plainHttp(c, url); if (http) return secure(c, http, "site");
  await next();
  c.res = await secure(c, c.res, "site");
});
// This single path is relayed over a private Worker binding, without a new public DNS record.
// The office alone verifies the untouched bytes, stores the event and holds the Meta secrets.
storefront.on(["GET", "POST"], "/api/webhooks/whatsapp", async c => {
  if (!c.env.OFFICE || !c.env.API_HOST) return c.notFound();
  const url = new URL("/api/webhooks/whatsapp", "https://" + c.env.API_HOST);
  const headers = new Headers();
  const ip = c.req.header("cf-connecting-ip");
  if (ip) headers.set("cf-connecting-ip", ip);
  if (c.req.method === "GET") {
    for (const key of ["hub.mode", "hub.challenge", "hub.verify_token"]) url.searchParams.set(key, c.req.query(key) ?? "");
  } else {
    headers.set("x-hub-signature-256", c.req.header("x-hub-signature-256") ?? "");
    headers.set("content-type", "application/json");
  }
  const r = await c.env.OFFICE.fetch(url, { method: c.req.method, headers, redirect: "manual", body: c.req.method === "POST" ? c.req.raw.body : null });
  return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "text/plain", "cache-control": "no-store" } });
});
/** The storefront prices a basket and keeps it for a few days under a reference; no booking or customer is created. */
storefront.post("/api/public/basket", async (c) => {
  if (c.req.header("origin") !== `https://${c.env.PUBLIC_HOST}` || c.req.header("x-requested-with") !== "easyswift") return c.json({ error: "csrf" }, 403);
  try { const raw = new TextDecoder().decode(await readLimited(c.req.raw, 20_000)); return c.json(await saveBasket({ env: c.env, actor: SYSTEM, cid: crypto.randomUUID(), now: Date.now() }, JSON.parse(raw), c.req.header("cf-connecting-ip") ?? "unknown"), 200, { "cache-control": "no-store" }); }
  catch (e) { if (e instanceof SyntaxError) return c.json({ error: "invalid_json" }, 400); if (e instanceof ApiError) return c.json({ error: e.code }, e.status as 400, e.status === 429 ? { "retry-after": String((e.detail as { retry_after: number }).retry_after) } : {}); throw e; }
});
storefront.get("*", async (c) => {
  const path = new URL(c.req.url).pathname;
  if (files.test(path)) return siteAsset(c);
  if (!/^\/(?:en(?:\/|$))?(?:(?:services|how-it-works|coverage|about|faq|contact|privacy|terms)\/?)?$/.test(path)
      && path !== "/sitemap.xml" && path !== "/robots.txt") return c.notFound();
  return site(c, true);
});
storefront.onError((_error, c) => c.text("Unavailable", 503, { "Cache-Control": "no-store" }));
export default storefront;
