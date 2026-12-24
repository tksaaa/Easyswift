import { isLive, type Env } from "./env";
import type { C } from "./http";
import { getSettings } from "./services/settings";

const mapOrigins = async (env: Env) => { try { const u = (await getSettings(env)).map_style_url; return u ? new URL(u).origin : ""; } catch { return ""; } };
export async function secure(c: C, res: Response, kind: "api" | "app" | "site") {
  const h = new Headers(res.headers), map = kind === "app" ? await mapOrigins(c.env) : "";
  h.set("x-content-type-options", "nosniff"); h.set("referrer-policy", "strict-origin-when-cross-origin"); h.set("x-frame-options", "DENY"); h.set("cross-origin-opener-policy", "same-origin"); h.set("permissions-policy", kind === "app" ? "geolocation=(self), camera=(self), microphone=()" : "geolocation=(), camera=(), microphone=()");
  if (isLive(c.env)) h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  h.set("content-security-policy", kind === "api" ? "default-src 'none'; frame-ancestors 'none'" : `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${map}; font-src 'self'; media-src 'self' blob:; connect-src 'self' ${map}; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`);
  if (kind !== "site") { h.set("x-robots-tag", "noindex, nofollow"); if (!h.has("cache-control")) h.set("cache-control", "no-store"); }
  return new Response(res.body, { status: res.status, headers: h });
}
