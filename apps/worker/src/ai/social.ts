import { mediaProblems } from "@easyswift/shared/ai";
import { all, ApiError, bad, batch, insert, one, run, timingSafeEqual, uid, update, type Ctx, type Row } from "../lib";
import type { Env } from "../env";
import { loadActor } from "../auth";
import { register, type Check } from "./approvals";
import { canonical, code, event, fetcher, json, must } from "./core";
import { captionOf, claimProblems, contentOf, project } from "./creative";
import { open, seal, signLink } from "./vault";

/* Official publishing APIs only. Endpoints and limits: docs/SOCIAL_MEDIA_INTEGRATIONS.md. */
const IG = "https://graph.instagram.com", IGV = `${IG}/v27.0`, TT = "https://open.tiktokapis.com/v2", FORM = { "content-type": "application/x-www-form-urlencoded" };
async function api(provider: string, url: string, init: RequestInit = {}): Promise<Row> {
  let r: Response; try { r = await fetcher(url, { ...init, signal: AbortSignal.timeout(30_000) }); } catch { throw new ApiError(502, "provider_unreachable", { provider }); }
  const d = (await r.json().catch(() => ({}))) as Row, bad_ = d.error && d.error.code !== "ok" && d.error.code !== undefined ? d.error : typeof d.error === "string" ? { message: d.error_description ?? d.error, code: d.error } : null;
  if (!r.ok || bad_) { const c = r.status === 401 || r.status === 403 || bad_?.code === 190 || bad_?.code === "access_token_invalid" ? "provider_auth" : r.status === 429 ? "provider_rate_limited" : r.status >= 500 ? "provider_unavailable" : "provider_rejected"; throw new ApiError(502, c, { provider, status: r.status, reason: String(bad_?.code ?? "").slice(0, 60), message: String(bad_?.message ?? "").slice(0, 200) }); }
  return d;
}
export interface Token { access: string; refresh: string | null; expires_at: number | null; scopes: string[] }
const scopesOf = (s: unknown) => (Array.isArray(s) ? s.map(String) : typeof s === "string" ? s.split(/[ ,]+/).filter(Boolean) : []);
export async function exchange(provider: string, a: { client_id: string; client_secret: string; code: string; redirect_uri: string }): Promise<Token> {
  if (provider === "tiktok") { const d = await api(provider, `${TT}/oauth/token/`, { method: "POST", headers: FORM, body: new URLSearchParams({ client_key: a.client_id, client_secret: a.client_secret, code: a.code, grant_type: "authorization_code", redirect_uri: a.redirect_uri }) }); return { access: d.access_token, refresh: d.refresh_token ?? null, expires_at: Date.now() + d.expires_in * 1000, scopes: scopesOf(d.scope) }; }
  const d = await api(provider, "https://api.instagram.com/oauth/access_token", { method: "POST", headers: FORM, body: new URLSearchParams({ client_id: a.client_id, client_secret: a.client_secret, grant_type: "authorization_code", redirect_uri: a.redirect_uri, code: a.code }) }), short = d.data?.[0] ?? d;
  const l = await api(provider, `${IG}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: a.client_secret, access_token: short.access_token })}`); return { access: l.access_token, refresh: null, expires_at: Date.now() + l.expires_in * 1000, scopes: scopesOf(short.permissions) };
}
export async function whoAmI(provider: string, token: string): Promise<{ id: string; username: string }> {
  if (provider === "tiktok") { const u = (await api(provider, `${TT}/user/info/?fields=open_id,username,display_name`, { headers: { authorization: `Bearer ${token}` } })).data.user; return { id: u.open_id, username: u.username ?? "" }; }
  const d = await api(provider, `${IGV}/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`), me = d.data?.[0] ?? d; return { id: String(me.user_id ?? me.id), username: me.username ?? "" };
}
/** Renews a token shortly before it runs out. A network that refuses marks the connection as expired, and nothing is published. */
export async function freshToken(c: Ctx, id: string): Promise<string> {
  const r = await must(c.env, "SELECT * FROM ai_connections WHERE id=?", id); if (!r.credential || !r.enabled) throw new ApiError(409, "provider_not_connected", { provider: id });
  const now = Date.now(), access = await open(c.env, r.credential, id), soon = r.provider === "tiktok" ? 600_000 : 10 * 86400_000; if (!r.expires_at || r.expires_at - now > soon) return access;
  try {
    let t: Token; if (r.provider === "tiktok") { const d = await api("tiktok", `${TT}/oauth/token/`, { method: "POST", headers: FORM, body: new URLSearchParams({ client_key: r.client_id, client_secret: await open(c.env, r.client_credential, `${id}:app`), grant_type: "refresh_token", refresh_token: await open(c.env, r.refresh_credential, `${id}:refresh`) }) }); t = { access: d.access_token, refresh: d.refresh_token, expires_at: now + d.expires_in * 1000, scopes: [] }; }
    else { if (r.expires_at < now) throw new ApiError(409, "provider_auth"); const d = await api("instagram", `${IG}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: access })}`); t = { access: d.access_token, refresh: null, expires_at: now + d.expires_in * 1000, scopes: [] }; }
    await run(c.env, "UPDATE ai_connections SET credential=?,refresh_credential=COALESCE(?,refresh_credential),expires_at=?,updated_at=? WHERE id=?", await seal(c.env, t.access, id), t.refresh ? await seal(c.env, t.refresh, `${id}:refresh`) : null, t.expires_at, now, id); return t.access;
  } catch (e) { if (r.expires_at > now) return access; await run(c.env, "UPDATE ai_connections SET status='expired',last_error=?,updated_at=? WHERE id=?", code(e), now, id); throw new ApiError(409, "provider_needs_attention", { provider: id }); }
}
/** Who can see a TikTok post is chosen by a person from the list TikTok returns for the account; there is no default. */
export async function tiktokOptions(c: Ctx, id: string): Promise<Row> { const t = await freshToken(c, id), d = (await api("tiktok", `${TT}/post/publish/creator_info/query/`, { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json; charset=UTF-8" }, body: "{}" })).data; return { nickname: d.creator_nickname, username: d.creator_username, privacy: d.privacy_level_options ?? [], comment_off: !!d.comment_disabled, duet_off: !!d.duet_disabled, stitch_off: !!d.stitch_disabled, max_seconds: d.max_video_post_duration_sec ?? null }; }

const target = (provider: string, kind: string) => (provider === "tiktok" ? (kind === "video" ? "tiktok_video" : null) : kind === "video" ? "instagram_reel" : "instagram_image") as "tiktok_video" | "instagram_reel" | "instagram_image" | null;
register("social.publish", {
  needs: ["ai.use"], editable: ["connection_id", "caption", "privacy", "allow_comment", "allow_duet", "allow_stitch", "brand_content"],
  async prepare(c, i) {
    const p = await project(c, i.project_id), k = await must(c.env, "SELECT * FROM ai_connections WHERE id=? AND provider IN ('instagram','tiktok')", i.connection_id), a = await one(c.env, "SELECT a.*,m.mime,m.size,m.sha256 FROM creative_assets a JOIN media_assets m ON m.id=a.media_id WHERE a.id=? AND a.project_id=? AND a.kind IN ('image','video')", i.asset_id ?? p.current_asset_id, p.id); if (!a) throw bad("asset_missing");
    const caption = String(i.caption ?? captionOf(contentOf(p))).trim(), t = target(k.provider, a.kind), problems = t ? mediaProblems(t, a as Parameters<typeof mediaProblems>[1], caption) : ["media_type"], claims = await claimProblems(c, `${caption}\n${a.origin === "composed" ? JSON.stringify(contentOf(p)) : ""}`), dup = await one(c.env, "SELECT 1 x FROM social_publications WHERE connection_id=? AND asset_id=? AND status IN ('queued','processing','published','unknown')", k.id, a.id), tt = k.provider === "tiktok", live = k.status === "connected" && !!k.enabled && !!k.credential;
    const options = tt ? { privacy: i.privacy ?? null, comment: !!i.allow_comment, duet: !!i.allow_duet, stitch: !!i.allow_stitch, brand: !!i.brand_content } : {}, checks: Check[] = [{ code: "account_connected", ok: live, detail: k.account }, { code: "publish_permission", ok: json<string[]>(k.scopes, []).includes(tt ? "video.publish" : "instagram_business_content_publish") }, { code: "media_accepted", ok: !problems.length, detail: problems.join(", ") || null }, { code: "claims_verified", ok: !claims.length, detail: claims.map((x) => x.text || x.code).join(", ") || null }, { code: "current_version", ok: a.project_version === p.version || !!i.asset_id }, { code: "not_published_before", ok: !dup }];
    if (tt) checks.push({ code: "privacy_chosen", ok: !!i.privacy }); else checks.push({ code: "public_media_link", ok: !!c.env.PUBLIC_HOST });
    return { payload: { project_id: p.id, asset_id: a.id, sha256: a.sha256, connection_id: k.id, account: k.account, external_id: k.external_id, caption, options }, preview: { title_en: `Publish on ${tt ? "TikTok" : "Instagram"} @${k.account}`, title_ar: `نشر على ${tt ? "تيك توك" : "إنستغرام"} @${k.account}`, content: [{ label: "caption", text: caption }, ...(tt ? [{ label: "privacy", text: String(i.privacy ?? "—") }] : [])], media_id: a.media_id, mime: a.mime, account: `@${k.account}`, cost_micros: 0, affects: [{ type: "creative_project", id: p.id, label: p.title }], checks, impact_en: "The post becomes visible to the public on this account.", impact_ar: "سيظهر المنشور للعامة على هذا الحساب." } };
  },
  async execute(c, x, a) { const id = uid("pub"); await insert(c.env, "social_publications", { id, created_at: c.now, updated_at: c.now, approval_id: a.id, connection_id: x.connection_id, asset_id: x.asset_id, project_id: x.project_id, caption: x.caption, options: JSON.stringify(x.options) }).run(); await c.env.AI_JOBS.send({ kind: "ai_publish", id }); return { publication: id, queued: true }; },
});
const link = async (env: Env, media: string) => `https://${env.PUBLIC_HOST}/api/public/media/${await signLink(env, media, Date.now() + 3600_000)}`;
/** Opens a signed link. Anything wrong looks the same as a missing file. */
export async function openLink(env: Env, token: string): Promise<{ bytes: R2ObjectBody; mime: string } | null> {
  const [media, exp] = token.split("."); if (!media || !exp || !env.CREDENTIALS_KEY || Number(exp) < Date.now() || !timingSafeEqual(await signLink(env, media, Number(exp)), token)) return null;
  const m = await one(env, "SELECT r2_key,mime FROM media_assets WHERE id=? AND kind='ai_creative' AND deleted_at IS NULL", media), o = m && (await env.MEDIA.get(m.r2_key)); return o ? { bytes: o, mime: m!.mime } : null;
}
let sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const setSleep = (f: typeof sleep) => { sleep = f; };
/**
 * One publication, one post. The step that makes it public is sent once; if its answer is lost the record says "unknown" and a person looks at the account.
 */
export async function runPublication(env: Env, id: string): Promise<void> {
  const now = Date.now(), p = await one(env, "SELECT * FROM social_publications WHERE id=?", id); if (!p || !["queued", "processing"].includes(p.status)) return;
  const ap = (await one(env, "SELECT * FROM ai_approvals WHERE id=?", p.approval_id))!, actor = await loadActor(env, ap.decided_by), c: Ctx = { env, actor: actor ?? { id: ap.decided_by, name: "", permissions: new Set(), employee_id: null, roles: [] }, cid: id, now }, set = (x: Row) => update(env, "social_publications", id, { ...x, updated_at: Date.now() }).run();
  const done = async (status: string, x: Row = {}) => { await batch(env, [update(env, "social_publications", id, { status, updated_at: Date.now(), ...x }), event(c, "publish", status, { publication: id, connection: p.connection_id, ...(x.error ? { code: x.error } : {}) }, status === "published" ? "info" : "warning", ap.task_id)]); if (told) await told(c, ap, { ...p, status, ...x }); };
  if (!actor?.permissions.has("ai.approve")) return done("failed", { error: "permission_changed" });
  if (!(await run(env, "UPDATE social_publications SET status='processing',attempts=attempts+1,updated_at=? WHERE id=? AND (status='queued' OR (status='processing' AND updated_at<?))", now, id, now - 300_000))) return;
  let live = false; // true from the moment the final request may have reached the network
  try {
    const k = await must(env, "SELECT * FROM ai_connections WHERE id=?", p.connection_id), a = await must(env, "SELECT a.*,m.mime,m.size,m.r2_key,m.sha256 FROM creative_assets a JOIN media_assets m ON m.id=a.media_id WHERE a.id=?", p.asset_id), saved = json<{ payload: Row }>(ap.payload, { payload: {} }).payload;
    if (a.sha256 !== saved.sha256 || k.external_id !== saved.external_id || p.caption !== saved.caption || canonical(json(p.options, {})) !== canonical(saved.options)) return done("failed", { error: "content_changed" });
    const token = await freshToken(c, k.id);
    if (k.provider === "instagram") {
      let box = p.container_id as string | null; const auth = { authorization: `Bearer ${token}`, "content-type": "application/json" };
      if (!box) { box = String((await api("instagram", `${IGV}/${k.external_id}/media`, { method: "POST", headers: auth, body: JSON.stringify({ caption: p.caption, ...(a.kind === "video" ? { media_type: "REELS", video_url: await link(env, a.media_id) } : { image_url: await link(env, a.media_id) }) }) })).id); await set({ container_id: box }); }
      for (let n = 0; ; n++) { const s = (await api("instagram", `${IGV}/${box}?fields=status_code`, { headers: auth })).status_code; if (s === "FINISHED") break; if (s === "PUBLISHED") return done("published", { provider_ref: box, published_at: Date.now() }); if (s === "ERROR" || s === "EXPIRED") return done("failed", { error: `container_${String(s).toLowerCase()}` }); if (n >= 40) return done("failed", { error: "processing_timeout" }); await sleep(5000); }
      live = true; const post = String((await api("instagram", `${IGV}/${k.external_id}/media_publish`, { method: "POST", headers: auth, body: JSON.stringify({ creation_id: box }) })).id); live = false;
      const url = await api("instagram", `${IGV}/${post}?fields=permalink`, { headers: auth }).then((d) => d.permalink as string).catch(() => null); return done("published", { provider_ref: post, permalink: url, published_at: Date.now(), response: JSON.stringify({ id: post }) });
    }
    const o = json<Row>(p.options, {}), auth = { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8" }; let ref = p.provider_ref as string | null;
    if (!ref) {
      const who = await tiktokOptions(c, k.id); if (!(who.privacy as string[]).includes(o.privacy)) return done("failed", { error: "privacy_not_allowed" }); if (who.max_seconds && a.duration_ms > who.max_seconds * 1000) return done("failed", { error: "media_length" });
      const f = await env.MEDIA.get(a.r2_key); if (!f) return done("failed", { error: "file_missing" }); const bytes = await f.arrayBuffer();
      const d = (await api("tiktok", `${TT}/post/publish/video/init/`, { method: "POST", headers: auth, body: JSON.stringify({ post_info: { title: p.caption, privacy_level: o.privacy, disable_comment: !o.comment, disable_duet: !o.duet, disable_stitch: !o.stitch, brand_organic_toggle: !!o.brand }, source_info: { source: "FILE_UPLOAD", video_size: bytes.byteLength, chunk_size: bytes.byteLength, total_chunk_count: 1 } }) })).data; ref = d.publish_id as string; await set({ provider_ref: ref });
      const up = new URL(d.upload_url); if (up.protocol !== "https:" || !/(^|\.)tiktokapis\.com$/.test(up.hostname)) return done("failed", { error: "upload_host" });
      live = true; const r = await fetcher(up.toString(), { method: "PUT", headers: { "content-type": a.mime, "content-range": `bytes 0-${bytes.byteLength - 1}/${bytes.byteLength}` }, body: bytes, signal: AbortSignal.timeout(180_000) }); if (!r.ok) { live = false; return done("failed", { error: "upload_refused" }); }
    }
    for (let n = 0; n < 60; n++) { const s = (await api("tiktok", `${TT}/post/publish/status/fetch/`, { method: "POST", headers: auth, body: JSON.stringify({ publish_id: ref }) })).data; if (s.status === "PUBLISH_COMPLETE") return done("published", { published_at: Date.now(), response: JSON.stringify({ status: s.status, ids: s.publicaly_available_post_id ?? [] }) }); if (s.status === "FAILED") return done("failed", { error: String(s.fail_reason ?? "failed").slice(0, 80) }); await sleep(5000); }
    return done("unknown", { error: "processing_timeout" });
  } catch (e) { if (!(e instanceof ApiError)) throw e; const st_ = (e.detail as Row)?.status as number | undefined; return done(live && (e.code === "provider_unreachable" || (st_ ?? 0) >= 500) ? "unknown" : "failed", { error: e.code, response: JSON.stringify(e.detail ?? {}).slice(0, 500) }); }
}
let told: ((c: Ctx, approval: Row, publication: Row) => Promise<void>) | null = null;
export const whenPublished = (f: typeof told) => { told = f; };
export const publications = (c: Ctx, q: { project?: string }) => all(c.env, "SELECT s.id,s.created_at,s.connection_id,s.project_id,s.asset_id,s.status,s.permalink,s.error,s.published_at,k.provider,k.account,p.title FROM social_publications s JOIN ai_connections k ON k.id=s.connection_id JOIN creative_projects p ON p.id=s.project_id WHERE (?1 IS NULL OR s.project_id=?1) ORDER BY s.created_at DESC LIMIT 100", q.project ?? null);
