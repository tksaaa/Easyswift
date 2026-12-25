import { isLive, type Env } from "./env";
import type { C } from "./http";
import { getSettings } from "./services/settings";

const mapOrigins = async (env: Env) => { try { const u = (await getSettings(env)).map_style_url; return u ? new URL(u).origin : ""; } catch { return ""; } };
const OFF = "accelerometer=(), autoplay=(self), browsing-topics=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(), midi=(), payment=(), serial=(), usb=()";
/** The site needs no inline style at all. The office does: its menus and dialogs add small style blocks while they are open. */
const csp = (kind: "api" | "app" | "site", map: string) => kind === "api" ? "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  : kind === "site" ? "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
  : `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${map}; font-src 'self'; media-src 'self' blob:; connect-src 'self' ${map}; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
export async function secure(c: C, res: Response, kind: "api" | "app" | "site") {
  const h = new Headers(res.headers);
  h.set("x-content-type-options", "nosniff"); h.set("referrer-policy", "strict-origin-when-cross-origin"); h.set("x-frame-options", "DENY"); h.set("cross-origin-opener-policy", "same-origin"); h.set("cross-origin-resource-policy", "same-origin"); h.set("permissions-policy", `${OFF}, camera=(${kind === "app" ? "self" : ""})`);
  if (isLive(c.env)) h.set("strict-transport-security", "max-age=31536000"); // this host only: other subdomains belong to other services
  h.set("content-security-policy", csp(kind, kind === "app" ? await mapOrigins(c.env) : ""));
  // Only the standalone signup document may open the Meta login popup.
  if (kind === "app" && c.env.WHATSAPP_ADAPTER === "embedded" && c.req.path === "/app/whatsapp/connect") {
    h.set("cross-origin-opener-policy", "same-origin-allow-popups");
    h.set("content-security-policy", h.get("content-security-policy")!
      .replace("script-src 'self';", "script-src 'self' https://connect.facebook.net; frame-src https://www.facebook.com https://web.facebook.com https://staticxx.facebook.com;")
      .replace("connect-src 'self'", "connect-src 'self' https://www.facebook.com https://graph.facebook.com https://connect.facebook.net"));
  }
  if (kind !== "site") { h.set("x-robots-tag", "noindex, nofollow"); if (!h.has("cache-control")) h.set("cache-control", "no-store"); }
  return new Response(res.body, { status: res.status, headers: h });
}
/** Plain HTTP on a live host: pages move to HTTPS, anything else is refused before it is read. */
export const plainHttp = (c: C, url: URL): Response | null => {
  if (!isLive(c.env) || url.protocol !== "http:") return null; if (!["GET", "HEAD"].includes(c.req.method)) return c.json({ error: "https_required" }, 403);
  const to = new URL(url); to.protocol = "https:"; to.port = ""; return c.redirect(to.toString(), 308);
};
