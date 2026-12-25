import { siteAsset } from "./site/asset";
import { plainHttp, secure } from "./headers";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { COOKIE, readSession, verifyAccess } from "./auth";
import { configErrors, isLive, type Env, type JobMessage } from "./env";
import { openapi, type App, type C } from "./http";
import { ApiError, dbError, log, one, run, SYSTEM, type Ctx } from "./lib";
import { admin } from "./routes/admin";
import { ai } from "./routes/ai";
import { analyticsRoutes } from "./routes/analytics";
import { authRoutes } from "./routes/auth";
import { customers } from "./routes/customers";
import { finance } from "./routes/finance";
import { geoRoutes } from "./routes/geo";
import { growth } from "./routes/growth";
import { ops } from "./routes/ops";
import { orders } from "./routes/orders";
import { records } from "./routes/records";
import { team } from "./routes/team";
import { wa, webhooks } from "./routes/whatsapp";
import { consume, scheduled } from "./services/jobs";
import { withWhatsApp } from "./services/whatsapp-connect";
import { site } from "./site/site";

const app = new Hono<App>();
type Area = "site" | "app" | "team" | "api" | "all";
/** Each hostname exposes only its own part of the system. Development serves everything from one origin. */
export function areaOf(env: Env, host: string): Area | null {
  if (!isLive(env)) return "all";
  return host === env.APP_HOST ? "app" : host === env.TEAM_HOST ? "team" : host === env.API_HOST ? "api" : host === env.PUBLIC_HOST || host === env.WWW_HOST ? "site" : null;
}
app.use("*", async (c, next) => {
  const url = new URL(c.req.url), cid = /^[\w-]{8,64}$/.test(c.req.header("x-correlation-id") ?? "") ? c.req.header("x-correlation-id")! : crypto.randomUUID(), t0 = Date.now();
  c.set("ctx", { env: c.env, actor: SYSTEM, cid, now: t0 } satisfies Ctx);
  const errors = configErrors(c.env);
  if (errors.length) { log("error", "unsafe_configuration", { missing: errors }); return secure(c, c.json({ error: "service_not_configured" }, 503), "api"); } // names go to the log only
  const area = areaOf(c.env, url.hostname), p = url.pathname;
  if (!area) return secure(c, c.text("Not found", 404), "api");
  const http = plainHttp(c, url); if (http) return secure(c, http, "api");
  if (area === "site" && c.env.WWW_HOST === url.hostname && c.env.PUBLIC_HOST) { url.hostname = c.env.PUBLIC_HOST; return secure(c, c.redirect(url.toString(), 301), "site"); }
  const api = p.startsWith("/api/"), hook = p.startsWith("/api/webhooks/"), pub = p.startsWith("/api/public/");
  const allowed = area === "all" || (area === "api" && (hook || pub)) || (area === "site" && (pub || (!api && !/^\/(app|team)(\/|$)/.test(p)))) || (area === "app" && !hook && !p.startsWith("/team")) || (area === "team" && !hook && !p.startsWith("/app"));
  if (!allowed) return secure(c, c.json({ error: "not_found" }, 404), "api");
  // Webhooks cannot pass an interactive login; they are authenticated by signature instead.
  let accessEmail: string | null = null;
  if ((area === "app" || area === "team") && !pub) accessEmail = await verifyAccess(c.env, c.req.header("cf-access-jwt-assertion"), t0);
  if (api && !hook) {
    if (!["GET", "HEAD"].includes(c.req.method)) {
      const o = c.req.header("origin"), from = c.req.header("sec-fetch-site"); // same-origin only, plus a header no cross-site form can add
      if ((o && o !== url.origin) || (from && !["same-origin", "none"].includes(from)) || c.req.header("x-requested-with") !== "easyswift") throw new ApiError(403, "csrf");
    }
    const s = await readSession(c.env, getCookie(c, isLive(c.env) ? `__Host-${COOKIE}` : COOKIE), t0);
    if (s) {
      if (accessEmail && s.actor.email !== accessEmail) throw new ApiError(403, "access_identity_mismatch");
      if (s.actor.must_change_password && !["/api/auth/me", "/api/auth/password", "/api/auth/logout"].includes(p)) throw new ApiError(403, "password_change_required");
      c.set("ctx", { env: c.env, actor: s.actor, cid, now: t0 }); c.set("session", s.session);
    }
  }
  await next();
  c.res.headers.set("x-correlation-id", cid);
  if (api) c.executionCtx.waitUntil(meter(c, Date.now() - t0));
});
/** Hourly counters per route group. No paths, ids or people. */
async function meter(c: C, ms: number) {
  const g = new URL(c.req.url).pathname.split("/")[2] ?? "", s = c.res.status, route = /^[a-z-]{2,20}$/.test(g) && s !== 404 ? g : "other";
  if (s >= 500) log("error", "request_failed", { route, status: s, ms, cid: c.get("ctx").cid });
  try { await run(c.env, "INSERT INTO request_metrics (hour,route,requests,errors,auth_failures,total_ms,max_ms) VALUES (?1,?2,1,?3,?4,?5,?5) ON CONFLICT(hour,route) DO UPDATE SET requests=requests+1,errors=errors+?3,auth_failures=auth_failures+?4,total_ms=total_ms+?5,max_ms=max(max_ms,?5)", Math.floor(Date.now() / 3600_000), route, s >= 500 ? 1 : 0, s === 401 || s === 403 ? 1 : 0, ms); } catch { /* metrics never break a request */ }
}
app.onError(async (raw, c) => {
  const e = dbError(raw), ctx = c.get("ctx");
  const res = e instanceof ApiError ? c.json({ error: e.code, detail: e.detail, correlation_id: ctx?.cid }, e.status as 400) : c.json({ error: "internal", correlation_id: ctx?.cid }, 500);
  if (e instanceof ApiError && e.status === 429) res.headers.set("retry-after", String((e.detail as { retry_after?: number })?.retry_after ?? 60));
  if (!(e instanceof ApiError)) log("error", "unhandled", { cid: ctx?.cid, error: e instanceof Error ? e.message.slice(0, 300) : "unknown", stack: isLive(c.env) ? undefined : (e as Error)?.stack });
  return secure(c, res, "api");
});

const api = new Hono<App>();
api.use("*", async (c, next) => { await next(); c.res = await secure(c, c.res, "api"); });
api.get("/health", async (c) => { await one(c.env, "SELECT 1 x"); return c.json({ ok: true }); });
for (const r of [authRoutes, ops, orders, customers, finance, geoRoutes, analyticsRoutes, wa, growth, admin, team, ai]) api.route("/", r.app);
api.route("/", webhooks);
api.route("/", records.app); // generic record types last, so specific routes win
api.get("/openapi.json", (c) => { if (!c.get("ctx").actor.permissions.has("system.read")) throw new ApiError(403, "forbidden"); return c.json(openapi()); });
api.all("*", () => { throw new ApiError(404, "not_found"); });
app.route("/api", api);

const shell = async (c: C) => { const r = await c.env.ASSETS.fetch(new URL("/index.html", c.req.url)); return secure(c, new Response(r.body, { status: r.status, headers: { "content-type": "text/html; charset=utf-8" } }), "app"); };
app.get("/app", shell); app.get("/app/*", shell); app.get("/team", shell); app.get("/team/*", shell);
app.get("*", async (c) => {
  const area = areaOf(c.env, new URL(c.req.url).hostname), path = new URL(c.req.url).pathname;
  if (/\.\w{2,12}$/.test(path) && !["/sitemap.xml", "/robots.txt"].includes(path)) { const r = await siteAsset(c); return secure(c, r, "site"); }
  if (area === "app" || area === "team") return secure(c, path === "/" ? c.redirect(`/${area}`) : c.text("Not found", 404), "app");
  return secure(c, await site(c), "site");
});

export default {
  async fetch(req, env, ctx) {
    const path = new URL(req.url).pathname;
    return app.fetch(req, path.startsWith("/api/") && !path.startsWith("/api/public/") && path !== "/api/live" ? await withWhatsApp(env) : env, ctx);
  },
  async queue(b, env) { await consume(b, await withWhatsApp(env)); },
  async scheduled(e, env) { await scheduled(e.cron, await withWhatsApp(env)); },
} satisfies ExportedHandler<Env, JobMessage>;
