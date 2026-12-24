import { FORMATS, mediaProblems } from "@easyswift/shared/ai";
import { all, ApiError, bad, batch, insert, one, run, uid, update, type Ctx, type Row } from "../lib";
import { loadActor } from "../auth";
import type { Env } from "../env";
import { propose, register } from "./approvals";
import { lost, NeedsApproval, priceOf, release, reserve, settle, tokenCost, type Price } from "./budget";
import { canonical, code, event, json } from "./core";
import { addAsset, captionOf, compose, contentOf, editProject, project } from "./creative";
import { keep } from "./files";
import { makeMedia } from "./providers";

export type MediaKind = "image" | "video" | "voice";
export interface MediaRequest { project_id: string; kind: MediaKind; prompt: string; model?: string | null; seconds?: number; voice?: string }
const SAFE = " No text, letters, numbers, logos, number plates or recognisable people anywhere in the picture.";
/** Only models whose provider is connected and switched on. Image models may not be able to make video, and the reverse. */
export async function mediaModel(c: Ctx, kind: MediaKind, wanted?: string | null): Promise<Row> {
  const list = await all(c.env, "SELECT m.* FROM ai_models m JOIN ai_connections k ON k.id=m.provider WHERE m.kind=? AND m.enabled=1 AND m.available=1 AND k.enabled=1 AND k.status='connected' ORDER BY CASE m.tier WHEN 'balanced' THEN 0 WHEN 'economy' THEN 1 ELSE 2 END", kind);
  const m = wanted ? list.find((x) => x.id === wanted) : list[0]; if (!m) throw new ApiError(409, kind === "image" ? "no_image_provider" : kind === "video" ? "no_video_provider" : "no_voice_provider"); return m;
}
export function estimate(p: Price | null, kind: MediaKind, r: { prompt: string; seconds?: number }): number | null {
  if (!p) return null; if (kind === "image") return p.image ?? null; if (kind === "video") return p.second == null ? null : p.second * Math.min(15, Math.max(3, Math.round(r.seconds ?? 8)));
  // about 25 audio tokens a second and 13 Arabic letters a second; replaced by the reported usage afterwards
  return p.out == null ? null : Math.ceil((r.prompt.length / 13) * 25 * p.out + (r.prompt.length / 2) * (p.in ?? 0));
}
async function plan(c: Ctx, r: MediaRequest) {
  const p = await project(c, r.project_id), m = await mediaModel(c, r.kind, r.model), prompt = r.prompt.trim().slice(0, 2000); if (prompt.length < 3) throw bad("prompt_missing");
  return { p, m, prompt: r.kind === "voice" ? prompt : prompt + SAFE, est: estimate(priceOf(m.price, c.now), r.kind, r) };
}
/** Pictures inside an approved budget start at once. Video and voice always show their price and wait for a yes. */
export async function requestMedia(c: Ctx, r: MediaRequest, o: { task_id?: string | null; conversation_id?: string | null } = {}): Promise<{ job?: string; approval?: string; est_micros: number | null; provider: string; model: string }> {
  const { m, est, prompt, p } = await plan(c, r), base = { est_micros: est, provider: m.provider as string, model: m.model as string };
  if (r.kind === "image") { const key = `media:${uid("k")}`; try { const usage = await reserve(c, { key, provider: m.provider, model: m.model, feature: "image", est_micros: est, task_id: o.task_id, conversation_id: o.conversation_id }); return { ...base, job: await queue(c, p, r, m, prompt, usage, null) }; } catch (e) { if (!(e instanceof NeedsApproval)) throw e; } }
  return { ...base, approval: (await propose(c, "media.generate", { ...r, model: m.id }, { ...o, reason: r.kind === "video" ? "costly_media" : "budget_not_set" })).id };
}
async function queue(c: Ctx, p: Row, r: MediaRequest, m: Row, prompt: string, usage: string, approval: string | null) {
  const id = uid("mjb"); await batch(c.env, [insert(c.env, "media_jobs", { id, created_at: Date.now(), updated_at: Date.now(), project_id: p.id, user_id: c.actor.id, approval_id: approval, kind: r.kind, provider: m.provider, model: m.model, request: JSON.stringify({ prompt, seconds: r.seconds, voice: r.voice, aspect: p.format === "square" ? "1:1" : p.format === "post" ? "4:5" : "9:16" }), usage_key: usage })]);
  await c.env.AI_JOBS.send({ kind: "ai_media", id }); return id;
}
register("media.generate", {
  needs: ["ai.use"], editable: ["prompt", "seconds", "model", "voice"],
  async prepare(c, i) { const r = i as unknown as MediaRequest, { p, m, prompt, est } = await plan(c, r); return { payload: { project: p.id, version: p.version, kind: r.kind, provider: m.provider, model: m.model, prompt, seconds: r.seconds ?? null, voice: r.voice ?? null, est_micros: est }, preview: { title_en: r.kind === "video" ? "Generate a video" : r.kind === "voice" ? "Generate a voiceover" : "Generate a picture", title_ar: r.kind === "video" ? "إنشاء فيديو" : r.kind === "voice" ? "إنشاء تعليق صوتي" : "إنشاء صورة", content: [{ label: `${m.label}${r.seconds ? ` · ${r.seconds}s` : ""}`, text: prompt }], account: m.provider, cost_micros: est, cost_note: est == null ? "price_unknown" : undefined, affects: [{ type: "creative_project", id: p.id, label: p.title }], checks: [{ code: "provider_connected", ok: true }, { code: "nothing_published", ok: true }], impact_en: "The provider charges the owner's account for this one file. Nothing is published.", impact_ar: "سيخصم المزود تكلفة هذا الملف من حساب المالك. لا يُنشر أي شيء." } }; },
  async execute(c, x, a) { const requester = { ...c, actor: (await loadActor(c.env, a.requested_by))! }, p = await project(c, x.project), usage = await reserve(requester, { key: `approval:${a.id}`, provider: x.provider, model: x.model, feature: x.kind, est_micros: x.est_micros, task_id: a.task_id, conversation_id: a.conversation_id, approval_id: a.id }); return { queued: true, job: await queue(requester, p, { project_id: p.id, kind: x.kind, prompt: x.prompt, seconds: x.seconds ?? undefined, voice: x.voice ?? undefined }, { provider: x.provider, model: x.model }, x.prompt, usage, a.id) }; },
});
/** One provider call per job. If the answer is lost after sending, the job is marked unknown and never repeated by itself, because the provider may already have charged for it. */
export async function runMedia(env: Env, id: string): Promise<void> {
  if (!(await run(env, "UPDATE media_jobs SET status='submitted',attempts=attempts+1,updated_at=? WHERE id=? AND status='queued'", Date.now(), id))) return;
  const j = (await one(env, "SELECT * FROM media_jobs WHERE id=?", id))!, actor = await loadActor(env, j.user_id), c: Ctx = { env, actor: actor ?? { id: j.user_id, name: "", permissions: new Set(), employee_id: null, roles: [] }, cid: id, now: Date.now() }, end = (status: string, x: Row = {}) => update(env, "media_jobs", id, { status, updated_at: Date.now(), finished_at: Date.now(), ...x }).run();
  if (!actor?.permissions.has("ai.use")) { await release(c, j.usage_key); await end("cancelled", { error: "permission_changed" }); return; }
  try {
    const q = json<Row>(j.request, {}), made = await makeMedia(env, j.kind, j.provider, j.model, { prompt: q.prompt, seconds: q.seconds, voice: q.voice, aspect: q.aspect }), price = priceOf((await one(env, "SELECT price FROM ai_models WHERE provider=? AND model=?", j.provider, j.model))?.price ?? null, c.now), est = (await one(env, "SELECT est_micros FROM ai_usage WHERE id=?", j.usage_key))?.est_micros ?? null;
    const actual = made.tokens && price?.out != null ? tokenCost(price, made.tokens) : null; await settle(c, j.usage_key, { cost_micros: actual ?? est, estimated: actual == null, tokens: made.tokens ?? undefined, units: j.kind === "video" ? q.seconds : 1 });
    const p = await project(c, j.project_id), m = await keep(c, made.bytes, "ai_creative"), secs = j.kind === "video" ? Math.round((q.seconds ?? 8) * 1000) : null, f = FORMATS[p.format] ?? FORMATS.reel!, facts = { mime: m.mime, size: m.size, width: j.kind === "video" ? 720 : f.w, height: j.kind === "video" ? 1280 : f.h, duration_ms: secs }, cap = captionOf(contentOf(p));
    const asset = await addAsset(c, p, { kind: j.kind === "image" ? "background" : j.kind === "video" ? "clip" : "voice", media_id: m.id, origin: "provider", provider: j.provider, model: j.model, prompt: q.prompt, duration_ms: secs, checks: j.kind === "video" ? { instagram_reel: mediaProblems("instagram_reel", facts, cap), tiktok_video: mediaProblems("tiktok_video", facts, cap) } : undefined });
    let final = asset; if (j.kind === "image" && p.kind === "image") { await editProject(c, p.id, { background_id: asset }); final = (await compose(c, p.id)).asset; }
    await end("done", { asset_id: final, provider_job_id: made.ref });
  } catch (e) {
    const why = code(e), st = e instanceof ApiError ? ((e.detail as Row)?.status as number | undefined) : undefined, unknown = why === "provider_timeout" || why === "provider_unreachable" || (st != null && st >= 500);
    if (unknown) await lost(c, j.usage_key); else await release(c, j.usage_key);
    await end(unknown ? "unknown" : "failed", { error: why }); await event(c, "task", "media_failed", { job: id, code: why }, "warning").run();
  }
}
export async function cancelMedia(c: Ctx, id: string) { const j = await one(c.env, "SELECT * FROM media_jobs WHERE id=?", id); if (!j || !(await run(c.env, "UPDATE media_jobs SET status='cancelled',updated_at=?,finished_at=? WHERE id=? AND status='queued'", Date.now(), Date.now(), id))) throw bad("already_started"); await release(c, j.usage_key); }
export { canonical };
