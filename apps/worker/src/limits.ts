import { ApiError, rateLimit, type Ctx } from "./lib";

/**
 * How often one person may use each kind of endpoint. Counted in D1, so every copy of the Worker sees the same number.
 * The first matching line applies. Ordinary reads have no line: they sit behind Cloudflare Access and a session.
 */
export const LIMITS: { on: RegExp; name: string; limit: number; ms: number }[] = [
  { on: /^post \/whatsapp\/connect\//, name: "wa_signup", limit: 12, ms: 600_000 },
  { on: /^get .*(\/export(\.csv)?|\/csv)$/, name: "export", limit: 20, ms: 600_000 },
  { on: /^get (\/live|.*\/stream)$/, name: "stream", limit: 60, ms: 60_000 },
  { on: /^get (\/search|\/lookup\/|\/geo\/search|\/ai\/documents\/search)/, name: "search", limit: 240, ms: 60_000 },
  { on: /^get (\/analytics\/|\/fleet\/performance|\/customers\/(segments|duplicates)|\/finance\/integrity|\/dispatch$|\/routes\/compare)/, name: "heavy", limit: 240, ms: 60_000 },
  { on: /^post \/system\/backup$/, name: "backup", limit: 6, ms: 3600_000 },
  { on: /^post (\/users(\/:id\/reset)?|\/roles)$/, name: "accounts", limit: 40, ms: 3600_000 },
  { on: /^post (\/reports|\/invoices)$/, name: "documents", limit: 120, ms: 600_000 },
  { on: /^(post|put|patch|delete) /, name: "write", limit: 300, ms: 60_000 },
];
export const limitFor = (method: string, path: string) => LIMITS.find((x) => x.on.test(`${method} ${path}`)) ?? null;
export async function applyLimit(c: Ctx, method: string, path: string) { const l = limitFor(method, path); if (l) { if (!c.actor.id) throw new ApiError(401, "unauthenticated"); await rateLimit(c.env, `${l.name}:${c.actor.id}`, l.limit, l.ms, c.now); } }
