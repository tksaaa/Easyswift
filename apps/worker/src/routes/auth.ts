import { deleteCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { NOTIFICATION_CATEGORIES } from "@easyswift/shared/notifications";
import { COOKIE, createSession, createUser, hashPassword, outdated, SESSION_MS, verifyPassword } from "../auth";
import { isLive } from "../env";
import { id, pageQ, router, type C } from "../http";
import { all, ApiError, audit, bad, batch, insert, log, one, rateLimit, run, sha256, st, timingSafeEqual, type Ctx } from "../lib";
import { listNotifications, markRead, notify } from "../services/notify";
import { flags, getSettings } from "../services/settings";

export const authRoutes = router();
const r = authRoutes, password = z.string().min(12).max(200);
const cookieName = (c: C) => (isLive(c.env) ? `__Host-${COOKIE}` : COOKIE);
const give = async (c: Ctx, h: C, user: string) => setCookie(h, cookieName(h), await createSession(c.env, user, h.req.header("user-agent"), c.now), { httpOnly: true, secure: isLive(c.env), sameSite: "Strict", path: "/", maxAge: SESSION_MS / 1000 });
const ip = (h: C) => h.req.header("cf-connecting-ip") ?? "local";

/** Open while no owner has a password: a new system, or one restored from a backup, which never holds password hashes. */
const setupOpen = async (c: Ctx) => !(await one(c.env, "SELECT 1 x FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role_id='owner' WHERE u.active=1 AND u.password_hash IS NOT NULL LIMIT 1"));
r.get("/auth/status", { perm: "public", summary: "Whether first-owner setup is still open" }, async (c) => ({ needs_setup: await setupOpen(c), environment: isLive(c.env) ? "live" : "development" }));
r.post("/auth/setup", { perm: "public", summary: "Create the first owner, or give a restored owner a new password. Needs the deployment's setup token", body: z.object({ token: z.string().min(1).max(200), email: z.email(), name: z.string().trim().min(2).max(120), password }) }, async (c, { body, http }) => {
  await rateLimit(c.env, "setup:" + ip(http), 5, 900_000, c.now);
  if (!(await setupOpen(c))) throw new ApiError(409, "setup_done");
  if (!c.env.BOOTSTRAP_TOKEN || c.env.BOOTSTRAP_TOKEN.length < 24 || !timingSafeEqual(await sha256(body.token), await sha256(c.env.BOOTSTRAP_TOKEN))) throw new ApiError(403, "setup_token_invalid");
  if (await one(c.env, "SELECT 1 x FROM users LIMIT 1")) {
    const o = await one<{ id: string }>(c.env, "SELECT u.id FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role_id='owner' WHERE u.active=1 AND u.email=?", body.email.toLowerCase()); if (!o) throw new ApiError(403, "setup_owner_unknown");
    // only the first of two attempts finds the hash still empty
    if (!(await run(c.env, "UPDATE users SET password_hash=?, must_change_password=0, updated_at=? WHERE id=? AND password_hash IS NULL", await hashPassword(body.password), c.now, o.id))) throw new ApiError(409, "setup_done");
    await audit(c, "auth.recover", "user", o.id).run(); return give(c, http, o.id);
  }
  // the counter row is a one-time latch: two simultaneous attempts cannot both create an owner
  await insert(c.env, "counters", { key: "bootstrap", value: 1 }).run().catch(() => { throw new ApiError(409, "setup_done"); });
  const uid = await createUser(c.env, { ...body, roles: ["owner"], mustChange: false });
  await audit(c, "auth.setup", "user", uid).run(); await give(c, http, uid);
});
r.post("/auth/login", { perm: "public", summary: "Sign in", body: z.object({ email: z.string().max(200), password: z.string().max(200) }) }, async (c, { body, http }) => {
  const email = body.email.trim().toLowerCase();
  await rateLimit(c.env, "login-ip:" + ip(http), 30, 900_000, c.now); await rateLimit(c.env, "login:" + (await sha256(email)), 8, 900_000, c.now);
  const u = await one(c.env, "SELECT id,password_hash,active FROM users WHERE email=?", email), ok = await verifyPassword(body.password, u?.password_hash ?? null);
  if (!ok || !u?.active) { await audit(c, "auth.login_failed", "user", u?.id ?? null).run(); throw new ApiError(401, "invalid_credentials"); }
  await run(c.env, "DELETE FROM rate_limits WHERE key=?", "login:" + (await sha256(email))); await audit({ ...c, actor: { ...c.actor, id: u.id } }, "auth.login", "user", u.id).run(); await give(c, http, u.id);
  // afterwards, so that a slow rehash can never stand between a person and their work
  if (outdated(u.password_hash)) http.executionCtx.waitUntil(hashPassword(body.password).then((h) => run(c.env, "UPDATE users SET password_hash=? WHERE id=? AND password_hash=?", h, u.id, u.password_hash)).catch(() => log("warn", "rehash_failed", { cid: c.cid })));
});
r.post("/auth/logout", { perm: "session", summary: "Sign out" }, async (c, { http }) => { await run(c.env, "DELETE FROM sessions WHERE id=?", http.get("session")); deleteCookie(http, cookieName(http), { path: "/", secure: isLive(c.env) }); });
r.get("/auth/me", { perm: "session", summary: "Current user, permissions, flags and display settings" }, async (c) => {
  const [u, f, s] = await Promise.all([one(c.env, "SELECT id,name,email,locale,employee_id,must_change_password FROM users WHERE id=?", c.actor.id), flags(c.env), getSettings(c.env)]);
  return { user: { ...u, roles: c.actor.roles, permissions: [...c.actor.permissions] }, flags: f, environment: c.env.APP_ENV, settings: { map_style_url: s.map_style_url, map_attribution: s.map_attribution, payment_methods: s.payment_methods, whatsapp_phone: s.whatsapp_phone, open_time: s.open_time, close_time: s.close_time } };
});
r.patch("/auth/me", { perm: "session", summary: "Change own name or language", body: z.object({ name: z.string().trim().min(2).max(120).optional(), locale: z.enum(["ar", "en"]).optional() }) }, async (c, { body }) => { if (body.name) await run(c.env, "UPDATE users SET name=? WHERE id=?", body.name, c.actor.id); if (body.locale) await run(c.env, "UPDATE users SET locale=? WHERE id=?", body.locale, c.actor.id); });
r.post("/auth/password", { perm: "session", summary: "Change own password and sign out other devices", body: z.object({ current: z.string().max(200), next: password }) }, async (c, { body, http }) => {
  await rateLimit(c.env, "pw:" + c.actor.id, 8, 900_000, c.now);
  const u = await one(c.env, "SELECT password_hash FROM users WHERE id=?", c.actor.id); if (!(await verifyPassword(body.current, u!.password_hash))) throw bad("wrong_password"); if (body.current === body.next) throw bad("password_unchanged");
  await batch(c.env, [st(c.env, "UPDATE users SET password_hash=?, must_change_password=0, updated_at=? WHERE id=?", await hashPassword(body.next), c.now, c.actor.id), st(c.env, "DELETE FROM sessions WHERE user_id=?", c.actor.id), audit(c, "auth.password", "user", c.actor.id)]);
  await give(c, http, c.actor.id!); // this device goes on with a new session
  await notify(c, { category: "security", user_id: c.actor.id!, params: { kind: "password_changed" } });
});
r.get("/auth/sessions", { perm: "session", summary: "Own signed-in devices" }, async (c, { http }) => ({ rows: (await all(c.env, "SELECT substr(id,1,12) id,created_at,last_seen_at,user_agent,id=? current FROM sessions WHERE user_id=? AND expires_at>? ORDER BY last_seen_at DESC", http.get("session"), c.actor.id, c.now)) }));
r.del("/auth/sessions/:id", { perm: "session", summary: "Sign out one device" }, async (c, { param }) => { if (param("id").length !== 12) throw bad("validation"); await run(c.env, "DELETE FROM sessions WHERE user_id=? AND substr(id,1,12)=?", c.actor.id, param("id")); });

r.get("/notifications", { perm: "session", summary: "Notifications visible to this user", query: pageQ.extend({ unread: z.coerce.number().optional(), category: z.enum(NOTIFICATION_CATEGORIES).optional() }) }, (c, { query }) => listNotifications(c, { ...query, unread: !!query.unread }));
r.post("/notifications/read", { perm: "session", summary: "Mark one or all as read", body: z.object({ id: id.nullable() }) }, async (c, { body }) => { await markRead(c, body.id); });
r.get("/notifications/prefs", { perm: "session", summary: "Muted categories" }, async (c) => ({ muted: (await all(c.env, "SELECT category FROM notification_prefs WHERE user_id=? AND enabled=0", c.actor.id)).map((x) => x.category) }));
r.put("/notifications/prefs", { perm: "session", summary: "Mute or unmute a category", body: z.object({ category: z.enum(NOTIFICATION_CATEGORIES), enabled: z.boolean() }) }, async (c, { body }) => { await run(c.env, "INSERT INTO notification_prefs (user_id,category,enabled) VALUES (?,?,?) ON CONFLICT DO UPDATE SET enabled=excluded.enabled", c.actor.id, body.category, body.enabled ? 1 : 0); });
