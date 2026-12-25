import { scrypt } from "node:crypto";
import type { Env } from "./env";
import { all, ApiError, batch, insert, one, run, sha256, st, timingSafeEqual, uid, type Actor } from "./lib";

/** Twelve hours without use, and seven days in any case. */
export const SESSION_MS = 12 * 3600_000, SESSION_MAX_MS = 7 * 86400_000, COOKIE = "es_session";
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/* scrypt with OWASP's 16 MB setting (N=2^14, r=8, p=5), which fits a Worker's memory. Hashes made earlier with PBKDF2 still open and are replaced at the next sign-in. */
const N = 16_384, R = 8, P = 5;
const stretch = (pw: string, salt: Uint8Array, n: number, r: number, p: number) => new Promise<string>((ok, no) => scrypt(pw, salt, 32, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(b64(k)))));
async function pbkdf2(pw: string, salt: Uint8Array, iterations: number) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, k, 256));
}
export async function hashPassword(pw: string) { const salt = crypto.getRandomValues(new Uint8Array(16)); return `scrypt$${N}$${R}$${P}$${b64(salt)}$${await stretch(pw, salt, N, R, P)}`; }
const DUMMY = `scrypt$${N}$${R}$${P}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;
export async function verifyPassword(pw: string, stored: string | null) {
  const [kind, ...x] = (stored ?? DUMMY).split("$"); // unknown users cost the same time as known ones
  const [got, want] = kind === "scrypt" ? [await stretch(pw, unb64(x[3]!), Number(x[0]), Number(x[1]), Number(x[2])), x[4]!] : [await pbkdf2(pw, unb64(x[1]!), Number(x[0])), x[2]!];
  return timingSafeEqual(got, want) && !!stored;
}
export const outdated = (stored: string) => !stored.startsWith(`scrypt$${N}$${R}$${P}$`);
export const randomToken = (n = 32) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");

export type UserActor = Actor & { email: string; locale: string; must_change_password: number };
export async function loadActor(env: Env, userId: string): Promise<UserActor | null> {
  const u = await one(env, "SELECT id,name,email,locale,employee_id,must_change_password FROM users WHERE id=? AND active=1", userId);
  if (!u) return null;
  const rows = await all<{ role_id: string; permission_id: string | null }>(env, "SELECT ur.role_id, rp.permission_id FROM user_roles ur LEFT JOIN role_permissions rp ON rp.role_id=ur.role_id WHERE ur.user_id=?", userId);
  const roles = [...new Set(rows.map(r => r.role_id))];
  const permissions = new Set(rows.flatMap(r => r.permission_id ? [r.permission_id] : []));
  // Apply the owner policy to sessions and to freshly loaded queue actors alike.
  if (!roles.includes("owner")) permissions.delete("ai.approve");
  return { id: u.id, name: u.name, email: u.email, locale: u.locale, employee_id: u.employee_id, must_change_password: u.must_change_password, roles, permissions };
}
export async function createSession(env: Env, userId: string, ua: string | undefined, now: number) {
  const token = randomToken();
  await batch(env, [insert(env, "sessions", { id: await sha256(token), user_id: userId, created_at: now, last_seen_at: now, expires_at: now + SESSION_MS, user_agent: ua?.slice(0, 200) }), st(env, "UPDATE users SET last_login_at=? WHERE id=?", now, userId)]);
  return token;
}
export async function readSession(env: Env, token: string | undefined, now: number) {
  if (!token || token.length > 100) return null;
  const s = await one<{ id: string; user_id: string; last_seen_at: number }>(env, "SELECT id,user_id,last_seen_at FROM sessions WHERE id=? AND expires_at>? AND created_at>?", await sha256(token), now, now - SESSION_MAX_MS);
  if (!s) return null;
  if (now - s.last_seen_at > 5 * 60_000) await run(env, "UPDATE sessions SET last_seen_at=?, expires_at=? WHERE id=?", now, now + SESSION_MS, s.id);
  const actor = await loadActor(env, s.user_id);
  return actor && { session: s.id, actor };
}
/** For a connection that stays open: still signed in, still employed, still allowed. */
export const STILL = "SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id AND u.active=1 JOIN user_roles r ON r.user_id=u.id JOIN role_permissions p ON p.role_id=r.role_id AND p.permission_id=?1 WHERE s.id=?2 AND s.expires_at>?3 AND s.created_at>?3-" + SESSION_MAX_MS;

/* Cloudflare Access: verify the assertion ourselves instead of trusting that the request came through Access. */
type Jwk = JsonWebKey & { kid: string };
let jwks: { at: number; url: string; keys: Jwk[] } | null = null;
const dec = (s: string) => unb64(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
export async function verifyAccess(env: Env, jwt: string | undefined, now: number, fetcher: typeof fetch = fetch): Promise<string> {
  const deny = () => new ApiError(403, "access_denied");
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !jwt) throw deny();
  const iss = `https://${env.ACCESS_TEAM_DOMAIN}`, parts = jwt.split(".");
  if (parts.length !== 3) throw deny();
  let h: { alg?: string; kid?: string }, p: { iss?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string }, sig: Uint8Array;
  try { h = JSON.parse(new TextDecoder().decode(dec(parts[0]!))); p = JSON.parse(new TextDecoder().decode(dec(parts[1]!))); sig = dec(parts[2]!); } catch { throw deny(); }
  if (h?.alg !== "RS256" || typeof h.kid !== "string" || !h.kid || !p || typeof p !== "object") throw deny();
  const url = `${iss}/cdn-cgi/access/certs`;
  if (!jwks || jwks.url !== url || now - jwks.at > 3600_000 || (!jwks.keys.some((k) => k.kid === h.kid) && now - jwks.at > 60_000)) {
    const r = await fetcher(url); if (!r.ok) throw new ApiError(503, "access_unavailable");
    jwks = { at: now, url, keys: ((await r.json()) as { keys: Jwk[] }).keys };
  }
  const jwk = jwks.keys.find((k) => k.kid === h.kid); if (!jwk) throw deny();
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig as BufferSource, new TextEncoder().encode(`${parts[0]}.${parts[1]}`)))) throw deny();
  const s = now / 1000, aud = Array.isArray(p.aud) ? p.aud : [p.aud];
  if (p.iss !== iss || !aud.every(a => typeof a === "string") || !aud.includes(env.ACCESS_AUD) ||
      typeof p.exp !== "number" || !Number.isFinite(p.exp) || p.exp <= s ||
      (p.nbf !== undefined && (!Number.isFinite(p.nbf) || p.nbf > s + 60)) ||
      typeof p.email !== "string" || !p.email.trim()) throw deny();
  return p.email.toLowerCase();
}

export async function createUser(env: Env, u: { email: string; name: string; password: string; roles: string[]; employee_id?: string | null; locale?: string; mustChange: boolean }) {
  const id = uid("usr");
  await batch(env, [insert(env, "users", { id, email: u.email.toLowerCase(), name: u.name, password_hash: await hashPassword(u.password), locale: u.locale ?? "ar", must_change_password: u.mustChange ? 1 : 0, employee_id: u.employee_id ?? null }), ...u.roles.map((r) => insert(env, "user_roles", { user_id: id, role_id: r }))]);
  return id;
}
