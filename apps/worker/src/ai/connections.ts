import { all, ApiError, audit, bad, batch, can, conflict, one, run, sha256, st, uid, type Ctx, type Row } from "../lib";
import type { Env } from "../env";
import { integrations } from "../services/health";
import { release, reserve, settle } from "./budget";
import { code, event, fetcher, json, must } from "./core";
import { fail, listModels } from "./providers";
import { hint, open, seal } from "./vault";

/* What can be connected, what it is for and what each permission allows. Accounts, keys and tokens are entered by the owner only. */
export type Method = "key" | "binding" | "oauth" | "environment" | "builtin";
interface Service { id: string; method: Method; capabilities: string[]; permissions: string[]; docs: string; handle?: string }
export const SERVICES: Service[] = [
  { id: "openai", method: "key", capabilities: ["text", "image"], permissions: ["model.request"], docs: "https://developers.openai.com/api/docs/pricing" }, { id: "anthropic", method: "key", capabilities: ["text"], permissions: ["model.request"], docs: "https://platform.claude.com/docs/en/about-claude/pricing" },
  { id: "gemini", method: "key", capabilities: ["text", "image", "video", "voice"], permissions: ["model.request"], docs: "https://aistudio.google.com/docs/pricing" }, { id: "workers_ai", method: "binding", capabilities: ["text", "image"], permissions: ["model.request"], docs: "https://developers.cloudflare.com/workers-ai/platform/pricing/" },
  { id: "brave", method: "key", capabilities: ["search"], permissions: ["search.read"], docs: "https://api-dashboard.search.brave.com/documentation/pricing" }, { id: "instagram_1", method: "oauth", capabilities: ["publish_image", "publish_video"], permissions: ["instagram_business_basic", "instagram_business_content_publish"], docs: "https://developers.facebook.com/docs/instagram-platform", handle: "easyswift.ae" },
  { id: "instagram_2", method: "oauth", capabilities: ["publish_image", "publish_video"], permissions: ["instagram_business_basic", "instagram_business_content_publish"], docs: "https://developers.facebook.com/docs/instagram-platform", handle: "easy.swiftae" }, { id: "tiktok", method: "oauth", capabilities: ["publish_video"], permissions: ["user.info.basic", "user.info.profile", "video.publish"], docs: "https://developers.tiktok.com/doc/content-posting-api-get-started", handle: "easyswift.ae" },
];
const svc = (id: string) => { const s = SERVICES.find((x) => x.id === id); if (!s) throw bad("connection_unknown"); return s; };
const row = (c: Ctx, id: string) => must(c.env, "SELECT * FROM ai_connections WHERE id=?", id);
const owner = (c: Ctx) => { if (!can(c, "ai.manage")) throw new ApiError(403, "forbidden", { permission: "ai.manage" }); };

/** Nothing secret leaves the server: only the last four characters of a key, as a reminder of which one it is. */
export async function connections(c: Ctx): Promise<Row[]> {
  const month = new Date(c.now + 4 * 3600_000).toISOString().slice(0, 7), [rows, use, models, checks] = await Promise.all([all(c.env, "SELECT * FROM ai_connections"), all(c.env, "SELECT provider,COUNT(*) calls,COALESCE(SUM(COALESCE(cost_micros,est_micros)),0) cost_micros,SUM(status='failed') failed FROM ai_usage WHERE day LIKE ? AND status<>'released' GROUP BY provider", month + "%"), all(c.env, "SELECT provider,COUNT(*) n FROM ai_models WHERE available=1 GROUP BY provider"), all(c.env, "SELECT * FROM integration_health")]);
  const list = SERVICES.map((s) => { const r = rows.find((x) => x.id === s.id)!, u = use.find((x) => x.provider === s.id), late = r.expires_at && r.expires_at < c.now; return { id: s.id, group: s.method === "oauth" ? "social" : s.id === "brave" ? "research" : "models", method: s.method, capabilities: s.capabilities, permissions: s.method === "oauth" ? json<string[]>(r.scopes, []) : s.permissions, wants: s.permissions, docs: s.docs, account: r.account || null, external_id: r.external_id, credential_hint: r.credential_hint, app_configured: !!(r.client_id && r.client_credential), client_id: r.client_id, status: late ? "expired" : r.status === "connected" && !r.enabled ? "disabled" : r.status, enabled: !!r.enabled, expires_at: r.expires_at, last_tested_at: r.last_tested_at, last_error: r.last_error, models: models.find((x) => x.provider === s.id)?.n ?? 0, calls: u?.calls ?? 0, failed: u?.failed ?? 0, cost_micros: u?.cost_micros ?? 0, binding: s.method === "binding" ? !!c.env.AI : undefined }; });
  // image, video and voice come from the providers above; the rest is set up outside this screen
  const media = (["image", "video", "voice"] as const).map((k) => { const from = list.filter((x) => x.capabilities.includes(k) && x.status === "connected").map((x) => x.id); return { id: `cap_${k}`, group: "media", method: "builtin", capabilities: [k], permissions: [], status: from.length ? "connected" : "not_connected", via: from, enabled: true }; });
  const env = integrations(c.env).filter((x) => ["whatsapp", "routing"].includes(x.key)).map((x) => { const h = checks.find((y) => y.key === x.key); return { id: x.key, group: "operations", method: "environment", capabilities: x.key === "whatsapp" ? ["messages", "templates", "receipts"] : ["travel_time"], permissions: [], status: x.state === "live" ? (h?.status === "error" ? "error" : "connected") : x.state === "development" ? "development" : "not_connected", adapter: x.adapter, account: x.key === "whatsapp" ? (c.env.WHATSAPP_PHONE_NUMBER_ID ?? null) : null, missing: x.missing, last_tested_at: h?.checked_at ?? null, last_error: h?.last_error ?? null, enabled: true }; });
  return [...list, ...media, ...env, { id: "map", group: "operations", method: "environment", capabilities: ["map_tiles"], permissions: [], status: (await mapSet(c.env)) ? "connected" : "not_connected", enabled: true }];
}
const mapSet = async (env: Env) => !!(await one(env, "SELECT 1 x FROM settings WHERE key='map_style_url' AND length(value)>4"));

export async function saveKey(c: Ctx, id: string, key: string) {
  owner(c); const s = svc(id); if (s.method !== "key") throw bad("connection_method"); const k = key.trim(); if (!/^[\x21-\x7e]{16,400}$/.test(k)) throw bad("key_format");
  const found = await tryKey(c, id, k), sealed = await seal(c.env, k, id), before = await row(c, id); // a key that does not work is not stored
  await batch(c.env, [st(c.env, "UPDATE ai_connections SET credential=?,credential_hint=?,status='connected',enabled=1,last_tested_at=?,last_error=NULL,connected_by=?,scopes=?,updated_at=? WHERE id=?", sealed, hint(k), c.now, c.actor.id, JSON.stringify(s.permissions), c.now, id), event(c, "connection", before.credential ? "key_rotated" : "connected", { connection: id }), audit(c, before.credential ? "ai.connection.rotate" : "ai.connection.connect", "ai_connection", id)]);
  await discover(c, id, found); return { models: found.length };
}
async function tryKey(c: Ctx, id: string, key: string) {
  if (id !== "brave") return listModels(c.env, id, key);
  // the search service has no free check, so the owner's click pays for one search
  const use = await reserve(c, { key: `test:${uid("k")}`, provider: "brave", model: "web-search", feature: "research", est_micros: 5000, cap: 5000 }); let r: Response;
  try { r = await fetcher("https://api.search.brave.com/res/v1/web/search?q=Al+Ain&count=1", { headers: { accept: "application/json", "x-subscription-token": key }, signal: AbortSignal.timeout(15_000) }); } catch { await release(c, use); throw new ApiError(502, "provider_unreachable", { provider: id }); }
  if (!r.ok) { await release(c, use); throw fail(id, r.status, await r.text().catch(() => "")); } await settle(c, use, { cost_micros: 5000, units: 1 }); await r.body?.cancel(); return [];
}
const KIND: [RegExp, string | null][] = [[/embed|moderation|whisper|transcri|realtime|search|rerank|guard|aqa|live/i, null], [/tts|audio|speech/i, "voice"], [/image|imagen|nano-banana|dall|flux/i, "image"], [/veo|omni|sora|video/i, "video"], [/^(gpt|o\d|chatgpt|claude|gemini|@cf)/i, "text"]];
/** The provider's own list decides what is available. New models arrive switched off and without a price, so none is used by surprise. */
async function discover(c: Ctx, id: string, found: { model: string; label: string }[]) {
  if (!found.length) return; const known = new Set((await all(c.env, "SELECT model FROM ai_models WHERE provider=?", id)).map((x) => x.model)), names = JSON.stringify(found.map((f) => f.model));
  await run(c.env, "UPDATE ai_models SET available=EXISTS (SELECT 1 FROM json_each(?1) x WHERE x.value=ai_models.model OR x.value LIKE ai_models.model||'-2%'),discovered_at=?2,updated_at=?2 WHERE provider=?3", names, c.now, id);
  const fresh = found.filter((f) => !known.has(f.model)).map((f) => ({ ...f, kind: KIND.find(([r]) => r.test(f.model))?.[1] ?? null })).filter((f) => f.kind).slice(0, 200);
  if (fresh.length) await st(c.env, "INSERT INTO ai_models (id,provider,model,label,kind,caps,enabled,available,discovered_at) SELECT ?1||':'||json_extract(value,'$.model'),?1,json_extract(value,'$.model'),json_extract(value,'$.label'),json_extract(value,'$.kind'),'{}',0,1,?2 FROM json_each(?3) WHERE 1 ON CONFLICT(id) DO UPDATE SET available=1,discovered_at=excluded.discovered_at", id, c.now, JSON.stringify(fresh)).run();
}
export async function test(c: Ctx, id: string): Promise<{ ok: boolean; error?: string; models?: number }> {
  owner(c); const s = svc(id), r = await row(c, id); let n = 0;
  try {
    if (s.method === "binding") { if (!c.env.AI) throw new ApiError(409, "binding_missing"); await discover(c, id, await listModels(c.env, id, "")); await run(c.env, "UPDATE ai_connections SET scopes=? WHERE id=?", JSON.stringify(s.permissions), id); }
    else { if (!r.credential) throw new ApiError(409, "provider_not_connected", { provider: id }); const key = await open(c.env, r.credential, id); if (s.method === "key") { const f = await tryKey(c, id, key); n = f.length; await discover(c, id, f); } else { const { whoAmI, freshToken } = await import("./social"), me = await whoAmI(r.provider, await freshToken(c, id)); if (me.username.toLowerCase() !== s.handle) throw new ApiError(409, "wrong_account", { expected: s.handle, got: me.username }); } }
    await batch(c.env, [st(c.env, "UPDATE ai_connections SET status='connected',enabled=1,last_tested_at=?,last_error=NULL,updated_at=? WHERE id=?", Date.now(), Date.now(), id), event(c, "connection", "test_ok", { connection: id })]); return { ok: true, models: n };
  } catch (e) {
    if (!(e instanceof ApiError)) throw e; const why = code(e), gone = ["provider_auth", "wrong_account", "credential_unreadable"].includes(why);
    await batch(c.env, [st(c.env, "UPDATE ai_connections SET status=CASE WHEN ? THEN 'error' ELSE status END,last_tested_at=?,last_error=?,updated_at=? WHERE id=?", gone ? 1 : 0, Date.now(), why, Date.now(), id), event(c, "connection", "test_failed", { connection: id, code: why }, "warning")]); return { ok: false, error: why };
  }
}
export async function setEnabled(c: Ctx, id: string, on: boolean) { owner(c); svc(id); await batch(c.env, [st(c.env, "UPDATE ai_connections SET enabled=?,updated_at=? WHERE id=?", on ? 1 : 0, c.now, id), event(c, "connection", on ? "enabled" : "disabled", { connection: id }), audit(c, "ai.connection.enable", "ai_connection", id, { enabled: on })]); }
export async function disconnect(c: Ctx, id: string) {
  owner(c); const s = svc(id); await row(c, id);
  await batch(c.env, [st(c.env, `UPDATE ai_connections SET credential=NULL,credential_hint=NULL,refresh_credential=NULL,external_id=NULL,scopes=NULL,expires_at=NULL,status='not_connected',last_error=NULL,updated_at=?${s.method === "oauth" ? "" : ",client_id=NULL,client_credential=NULL"} WHERE id=?`, c.now, id), st(c.env, "UPDATE ai_models SET available=0 WHERE provider=?", id), st(c.env, "DELETE FROM ai_oauth_states WHERE connection_id=?", id), event(c, "connection", "disconnected", { connection: id }), audit(c, "ai.connection.disconnect", "ai_connection", id)]);
}

/* ── Signing in to a social account on the network's own page ── */
export async function saveApp(c: Ctx, id: string, a: { client_id: string; client_secret: string }) {
  owner(c); if (svc(id).method !== "oauth") throw bad("connection_method"); const s = a.client_secret.trim(), k = a.client_id.trim(); if (!/^[\w.-]{4,100}$/.test(k) || !/^[\x21-\x7e]{8,200}$/.test(s)) throw bad("key_format");
  await batch(c.env, [st(c.env, "UPDATE ai_connections SET client_id=?,client_credential=?,updated_at=? WHERE id=?", k, await seal(c.env, s, `${id}:app`), c.now, id), event(c, "connection", "app_saved", { connection: id }), audit(c, "ai.connection.app", "ai_connection", id)]);
}
export async function startOAuth(c: Ctx, id: string, origin: string): Promise<{ url: string; redirect_uri: string }> {
  owner(c); const s = svc(id), r = await row(c, id); if (s.method !== "oauth") throw bad("connection_method"); if (!r.client_id || !r.client_credential) throw conflict("app_not_configured");
  const state = `${uid("ost")}${uid("")}`, redirect_uri = `${origin}/app/ai/oauth`, u = new URL(r.provider === "tiktok" ? "https://www.tiktok.com/v2/auth/authorize/" : "https://www.instagram.com/oauth/authorize");
  u.searchParams.set(r.provider === "tiktok" ? "client_key" : "client_id", r.client_id); u.searchParams.set("redirect_uri", redirect_uri); u.searchParams.set("response_type", "code"); u.searchParams.set("scope", s.permissions.join(",")); u.searchParams.set("state", state);
  await batch(c.env, [st(c.env, "DELETE FROM ai_oauth_states WHERE expires_at<?", c.now), st(c.env, "INSERT INTO ai_oauth_states (id,connection_id,user_id,redirect_uri,expires_at) VALUES (?,?,?,?,?)", await sha256(state), id, c.actor.id, redirect_uri, c.now + 600_000)]); return { url: u.toString(), redirect_uri };
}
/** The state is single-use, expires after ten minutes and works only for the person who started. */
export async function finishOAuth(c: Ctx, i: { state: string; code: string }): Promise<{ id: string; account: string }> {
  owner(c); const h = await sha256(i.state), s = await one(c.env, "SELECT * FROM ai_oauth_states WHERE id=?", h);
  if (!s || s.user_id !== c.actor.id || s.expires_at < c.now || !(await run(c.env, "UPDATE ai_oauth_states SET used_at=? WHERE id=? AND used_at IS NULL", c.now, h))) { await event(c, "security", "oauth_state_rejected", {}, "warning").run(); throw new ApiError(403, "oauth_state_invalid"); }
  const r = await row(c, s.connection_id), def = svc(r.id), { exchange, whoAmI } = await import("./social"), t = await exchange(r.provider, { client_id: r.client_id, client_secret: await open(c.env, r.client_credential, `${r.id}:app`), code: i.code.replace(/#_$/, ""), redirect_uri: s.redirect_uri }), me = await whoAmI(r.provider, t.access);
  if (me.username.toLowerCase() !== def.handle) { await event(c, "connection", "wrong_account", { connection: r.id }, "warning").run(); throw conflict("wrong_account", { expected: def.handle, got: me.username }); }
  const lack = def.permissions.filter((p) => !t.scopes.includes(p)); if (t.scopes.length && lack.length) throw conflict("scope_missing", { missing: lack });
  await batch(c.env, [st(c.env, "UPDATE ai_connections SET credential=?,credential_hint=NULL,refresh_credential=?,external_id=?,scopes=?,expires_at=?,status='connected',enabled=1,last_tested_at=?,last_error=NULL,connected_by=?,updated_at=? WHERE id=?", await seal(c.env, t.access, r.id), t.refresh ? await seal(c.env, t.refresh, `${r.id}:refresh`) : null, me.id, JSON.stringify(t.scopes.length ? t.scopes : def.permissions), t.expires_at, c.now, c.actor.id, c.now, r.id), event(c, "connection", "connected", { connection: r.id }), audit(c, "ai.connection.connect", "ai_connection", r.id)]);
  return { id: r.id, account: me.username };
}
export async function models(c: Ctx) { return (await all(c.env, "SELECT m.*,(k.enabled=1 AND k.status='connected') connected FROM ai_models m JOIN ai_connections k ON k.id=m.provider ORDER BY m.kind,m.provider,m.available DESC,m.label")).map((m) => ({ ...m, caps: json(m.caps, {}), price: json(m.price, null), usable: !!(m.connected && m.enabled && m.available) })); }
export async function setModel(c: Ctx, id: string, p: { enabled?: boolean; tier?: string; price?: { in: number; cached?: number; out: number } | null }) {
  owner(c); await must(c.env, "SELECT id FROM ai_models WHERE id=?", id); const set: Row = { updated_at: c.now }; if (p.enabled !== undefined) set.enabled = p.enabled ? 1 : 0; if (p.tier) set.tier = p.tier; if (p.price !== undefined) { set.price = p.price ? JSON.stringify(p.price) : null; set.price_source = "owner"; set.price_checked_on = new Date(c.now).toISOString().slice(0, 10); }
  const k = Object.keys(set); await batch(c.env, [st(c.env, `UPDATE ai_models SET ${k.map((x) => `${x}=?`).join(",")} WHERE id=?`, ...k.map((x) => set[x]), id), audit(c, "ai.model.update", "ai_model", id, { enabled: p.enabled, tier: p.tier })]);
}
