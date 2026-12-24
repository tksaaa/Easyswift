/** Standalone storefront. Only the public renderer and explicitly listed static
 * resources are deployed. No sign-in, staff API, cron or queue handlers. */
import { Hono } from "hono";
import type { App } from "../http";
import { siteAsset } from "./asset";
import { secure } from "../headers";
import { site } from "./site";

const storefront = new Hono<App>();
const files = /^\/(?:brand\/[a-z0-9-]+\.(?:png|webp)|fonts\/[a-z0-9-]+\.woff2|site\.css|theme\.js|wash\.js|wash\.mp4|wash\.webm|wash-poster\.webp|favicon\.ico|(?:wash|hero|mobile|interior|polish|monthly|wheel|steam)\.webp)$/;
storefront.use("*", async (c, next) => {
  const url = new URL(c.req.url);
  const { PUBLIC_HOST, WWW_HOST } = c.env;
  if (!PUBLIC_HOST || !c.env.DB || !c.env.ASSETS || c.env.APP_ENV !== "production") return c.text("Unavailable", 503);
  if (url.hostname === WWW_HOST) {
    url.host = PUBLIC_HOST;
    url.protocol = "https:";
    url.port = "";
    return c.redirect(url.toString(), 301);
  }
  if (url.hostname !== PUBLIC_HOST) return c.notFound();
  await next();
  c.res = await secure(c, c.res, "site");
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
