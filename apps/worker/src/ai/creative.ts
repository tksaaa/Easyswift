import { initWasm, Resvg } from "@resvg/resvg-wasm";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";
import jpeg from "jpeg-js";
import { z } from "zod";
import { FORMATS, LIMITS, mediaProblems, srt, type Problem, type Scene } from "@easyswift/shared/ai";
import { foldText } from "@easyswift/shared/extract";
import { dayOf } from "@easyswift/shared/time";
import { all, ApiError, audit, bad, batch, conflict, insert, one, run, uid, update, type Ctx, type Row } from "../lib";
import { getSettings } from "../services/settings";
import type { Env } from "../env";
import regular from "../../../../assets/fonts/IBMPlexSansArabic-Regular.ttf";
import semibold from "../../../../assets/fonts/IBMPlexSansArabic-SemiBold.ttf";
import logoAr from "../../../../assets/branding/logo-512.png.bin";
import { json, must } from "./core";
import { keep, read, wrap } from "./files";

const line = (n: number) => z.string().trim().max(n).default("");
export const sceneSchema = z.object({ seconds: z.number().min(1).max(15), visual: line(300), text_ar: line(90), text_en: line(90), voice_ar: line(300) });
export const contentSchema = z.object({
  headline_ar: line(80), headline_en: line(80), sub_ar: line(160), sub_en: line(160), points_ar: z.array(z.string().max(70)).max(4).default([]), points_en: z.array(z.string().max(70)).max(4).default([]), cta_ar: line(60), cta_en: line(60),
  offer_id: z.string().max(60).nullable().default(null), language: z.enum(["ar", "en", "both"]).default("ar"), look: z.enum(["blue", "white", "gold"]).default("blue"), caption_ar: line(1800), caption_en: line(1800), hashtags: z.array(z.string().regex(/^#?[\p{L}\p{N}_]{2,40}$/u)).max(25).default([]),
  audience: line(200), area: line(200), concept: line(600), script_ar: line(1500), script_en: line(1500), scenes: z.array(sceneSchema).max(12).default([]), background_id: z.string().max(60).nullable().default(null), notes: line(4000), items: z.array(z.object({ day: z.string().max(10), kind: line(20), idea_ar: line(300), idea_en: line(300) })).max(62).default([]),
});
export type Content = z.output<typeof contentSchema>;

/* ── Facts an advert may state ── */
export interface Offer { id: string; kind: "service" | "package" | "addon" | "plan"; name_en: string; name_ar: string; prices: { minor: number; category_en: string | null; category_ar: string | null }[]; from_minor: number | null; note_en: string; note_ar: string }
export async function offers(c: Ctx): Promise<Offer[]> {
  const today = dayOf(c.now), [services, prices, plans] = await Promise.all([all(c.env, "SELECT id,kind,name_en,name_ar,description_en,description_ar FROM services WHERE active=1 ORDER BY sort,name_en"), all(c.env, "SELECT p.service_id,p.vehicle_category_id,p.price_minor,v.name_en,v.name_ar FROM service_prices p LEFT JOIN vehicle_categories v ON v.id=p.vehicle_category_id WHERE p.effective_from<=?1 AND (p.effective_to IS NULL OR p.effective_to>=?1) ORDER BY p.effective_from DESC", today), all(c.env, "SELECT * FROM subscription_plans WHERE active=1 ORDER BY price_minor")]);
  const list = services.map((s): Offer => { const seen = new Set<string>(), p = prices.filter((x) => x.service_id === s.id && !seen.has(x.vehicle_category_id ?? "") && seen.add(x.vehicle_category_id ?? "")).map((x) => ({ minor: x.price_minor as number, category_en: x.name_en, category_ar: x.name_ar })); return { id: s.id, kind: s.kind, name_en: s.name_en, name_ar: s.name_ar, prices: p, from_minor: p.length ? Math.min(...p.map((x) => x.minor)) : null, note_en: s.description_en ?? "", note_ar: s.description_ar ?? "" }; });
  return [...list, ...plans.map((p): Offer => ({ id: p.id, kind: "plan", name_en: p.name_en, name_ar: p.name_ar, prices: [{ minor: p.price_minor, category_en: null, category_ar: null }], from_minor: p.price_minor, note_en: `${p.credits} washes for ${p.max_vehicles === 1 ? "one car" : `up to ${p.max_vehicles} cars`}, valid ${p.valid_days} days from the first wash`, note_ar: `${p.credits} غسلات ${p.max_vehicles === 1 ? "لسيارة واحدة" : `لحد ${p.max_vehicles} سيارات`}، صالحة ${p.valid_days} يوماً من أول غسلة` }))];
}
const CURRENCY = "(?:aed|dhs?|dirhams?|درهم|دراهم|د\\.?\\s?إ)", MONEY = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*${CURRENCY}|${CURRENCY}\\s*(\\d[\\d,]*(?:\\.\\d+)?)`, "giu"), digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
export interface Claim { code: "price_unverified" | "discount_unverified" | "testimonial" | "area_claim" | "guarantee"; text: string }
/** Amounts must be on the price list, and offers must exist as an active promotion. */
export async function claimProblems(c: Ctx, text: string): Promise<Claim[]> {
  const t = digits(text), out: Claim[] = [], ok = new Set((await offers(c)).flatMap((o) => o.prices.map((p) => p.minor)));
  for (const m of t.matchAll(MONEY)) { const v = Math.round(Number((m[1] ?? m[2])!.replace(/,/g, "")) * 100); if (!ok.has(v)) out.push({ code: "price_unverified", text: m[0].trim() }); }
  if (/\d+\s*[%٪]|خصم|تخفيض|عرض خاص|مجان|discount|\bsale\b|\boff\b|\bfree\b/iu.test(t)) { const live = await all(c.env, "SELECT kind,value,code FROM promotions WHERE active=1 AND (starts_on IS NULL OR starts_on<=?1) AND (ends_on IS NULL OR ends_on>=?1)", dayOf(c.now)), pct = [...t.matchAll(/(\d+(?:\.\d+)?)\s*[%٪]/g)].map((m) => Math.round(Number(m[1]) * 100)); if (!live.length || pct.some((p) => !live.some((x) => x.kind === "percent" && x.value === p))) out.push({ code: "discount_unverified", text: t.match(/[^\n.]*?(?:\d+\s*[%٪]|خصم|تخفيض|عرض خاص|مجان|discount|\bsale\b|\boff\b|\bfree\b)[^\n.]*/iu)?.[0].trim().slice(0, 80) ?? "" }); }
  if (/عملاؤنا يقولون|رأي (عميل|زبون)|customers? (say|said)|review from|5 stars|★|⭐/iu.test(t)) out.push({ code: "testimonial", text: "" });
  if (/خزنة|khazn/iu.test(t)) out.push({ code: "area_claim", text: "" }); // the published wording is "the city of Al Ain"
  if (/100\s*%|نضمن|guarantee|الأفضل في|best in/iu.test(t)) out.push({ code: "guarantee", text: "" });
  return out;
}
export const allText = (x: Content) => [x.headline_ar, x.headline_en, x.sub_ar, x.sub_en, ...x.points_ar, ...x.points_en, x.cta_ar, x.cta_en, x.caption_ar, x.caption_en, x.script_ar, x.script_en, ...x.scenes.flatMap((s) => [s.text_ar, s.text_en, s.voice_ar])].filter(Boolean).join("\n");
const TAGS = ["#ايزي_سويفت", "#غسيل_سيارات", "#غسيل_متنقل", "#العين", "#EasySwift", "#MobileCarWash", "#AlAin"];

/** A complete, honest first version from the price list and settings. A model may rewrite it; without one it is ready to edit. */
export async function starter(c: Ctx, kind: string, o: { offer?: string | null; seconds?: number; topic?: string }): Promise<Partial<Content>> {
  const [list, s] = await Promise.all([offers(c), getSettings(c.env)]), q = foldText(o.offer ?? o.topic ?? ""), hit = list.find((x) => x.id === o.offer) ?? list.find((x) => q && [x.name_en, x.name_ar].some((n) => q.includes(foldText(n)))) ?? (/اشتراك|subscri|monthly|شهري/iu.test(q) ? list.find((x) => x.kind === "plan") : undefined), min = s.standard_wash_min as number;
  const price = hit?.from_minor != null ? { ar: `${hit.prices.length > 1 ? "ابتداءً من " : ""}${hit.from_minor / 100} درهم`, en: `${hit.prices.length > 1 ? "from " : ""}AED ${hit.from_minor / 100}` } : null, terms = hit?.kind === "plan" ? { ar: hit.note_ar, en: hit.note_en } : null;
  const head = hit ? { ar: hit.name_ar, en: hit.name_en } : { ar: "سيارتك تلمع وأنت في مكانك", en: "A clean car without leaving home" };
  const base: Partial<Content> = { headline_ar: head.ar, headline_en: head.en, sub_ar: terms?.ar ?? "نوصل لعندك في مدينة العين", sub_en: terms?.en ?? "We come to you in the city of Al Ain", points_ar: [...(price ? [price.ar] : []), `حوالي ${min} دقيقة لكل سيارة`, "الأسعار شاملة الضريبة"].slice(0, 3), points_en: [...(price ? [price.en] : []), `About ${min} minutes per car`, "Prices include VAT"].slice(0, 3), cta_ar: "احجز عبر واتساب", cta_en: "Book on WhatsApp", offer_id: hit?.id ?? null, hashtags: TAGS,
    caption_ar: [`${head.ar} من إيزي سويفت.`, terms ? `${terms.ar}.` : "نجيك لعند البيت أو الدوام في مدينة العين.", price ? `السعر ${price.ar} شامل الضريبة.` : "", `كل سيارة تاخذ حوالي ${min} دقيقة.`, "للحجز راسلنا على واتساب."].filter(Boolean).join("\n"), caption_en: [`${head.en} by EasySwift.`, terms ? `${terms.en}.` : "We come to your home or work in the city of Al Ain.", price ? `Price ${price.en}, VAT included.` : "", `Each car takes about ${min} minutes.`, "Message us on WhatsApp to book."].filter(Boolean).join("\n") };
  if (kind !== "video") return base;
  const total = Math.min(60, Math.max(6, o.seconds ?? 15)), parts: Omit<Scene, "seconds">[] = [{ visual: "سيارة مغبرة أمام البيت / A dusty car outside a home", text_ar: "سيارتك محتاجة غسيل؟", text_en: "Car needs a wash?", voice_ar: "سيارتك محتاجة غسيل؟" }, { visual: "وصول سيارة الخدمة / The service vehicle arrives", text_ar: "نوصل لعندك في مدينة العين", text_en: "We come to you in Al Ain", voice_ar: "إيزي سويفت توصل لعندك في مدينة العين." }, { visual: "الفريق يغسل السيارة / The crew washes the car", text_ar: `حوالي ${min} دقيقة لكل سيارة`, text_en: `About ${min} minutes per car`, voice_ar: `حوالي ${min} دقيقة وتكون سيارتك جاهزة.` }, { visual: "لقطة قريبة للطلاء النظيف / Close shot of clean paint", text_ar: hit ? `${hit.name_ar}${price ? ` ${price.ar}` : ""}` : "داخل وخارج", text_en: hit ? `${hit.name_en}${price ? ` ${price.en}` : ""}` : "Inside and out", voice_ar: hit ? `${hit.name_ar}${price ? ` ${price.ar}` : ""}.` : "داخل وخارج." }, { visual: "الشعار وزر واتساب / Logo and WhatsApp", text_ar: "إيزي سويفت", text_en: "EasySwift", voice_ar: "احجز الحين عبر واتساب." }], each = Math.round((total / parts.length) * 2) / 2, scenes = parts.map((p, i) => ({ seconds: i === parts.length - 1 ? total - each * (parts.length - 1) : each, ...p }));
  return { ...base, concept: "من سيارة مغبرة إلى سيارة نظيفة بدون ما تتحرك من مكانك.", scenes, script_ar: scenes.map((x) => x.voice_ar).join(" "), script_en: [...scenes.slice(0, -1).map((x) => x.text_en), "Book on WhatsApp"].map((s) => (/[?!.]$/.test(s) ? s : s + ".")).join(" ") };
}

/* ── Projects and versions ── */
export async function createProject(c: Ctx, p: { kind: "image" | "video" | "caption" | "calendar" | "brief"; title: string; format?: string; content: Partial<Content>; conversation_id?: string | null; task_id?: string | null }): Promise<string> {
  const r = contentSchema.safeParse(p.content); if (!r.success) throw bad("validation", r.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })));
  const id = uid("crp"); if (p.format && !FORMATS[p.format]) throw bad("format_unknown");
  await batch(c.env, [insert(c.env, "creative_projects", { id, created_at: c.now, updated_at: c.now, user_id: c.actor.id, conversation_id: p.conversation_id, task_id: p.task_id, kind: p.kind, title: p.title.slice(0, 160), format: p.format ?? (p.kind === "video" ? "reel" : "post"), content: JSON.stringify(r.data) }), audit(c, "ai.creative.create", "creative_project", id, { kind: p.kind })]); return id;
}
export const project = (c: Ctx, id: string) => must(c.env, "SELECT * FROM creative_projects WHERE id=?", id);
export const contentOf = (p: Row): Content => contentSchema.parse(json(p.content, {}));
/** Every edit is a new version; pictures made for an older version stay marked with theirs. */
export async function editProject(c: Ctx, id: string, patch: Partial<Content> & { title?: string; format?: string }, version?: number) {
  const p = await project(c, id), { title, format, ...x } = patch; if (format && !FORMATS[format]) throw bad("format_unknown");
  const r = contentSchema.safeParse({ ...contentOf(p), ...x }); if (!r.success) throw bad("validation", r.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })));
  if (!(await run(c.env, "UPDATE creative_projects SET content=?,title=COALESCE(?,title),format=COALESCE(?,format),version=version+1,updated_at=? WHERE id=? AND version=?", JSON.stringify(r.data), title, format, Date.now(), id, version ?? p.version))) throw conflict("stale_record");
}
export const addAsset = async (c: Ctx, p: Row, a: { kind: string; media_id: string; origin: string; provider?: string; model?: string; prompt?: string; width?: number | null; height?: number | null; duration_ms?: number | null; checks?: unknown }) => {
  const id = uid("cra"); await batch(c.env, [insert(c.env, "creative_assets", { id, created_at: Date.now(), project_id: p.id, project_version: p.version, kind: a.kind, media_id: a.media_id, origin: a.origin, provider: a.provider, model: a.model, prompt: a.prompt?.slice(0, 2000), width: a.width, height: a.height, duration_ms: a.duration_ms, checks: a.checks ? JSON.stringify(a.checks) : null, created_by: c.actor.id }), ["image", "video"].includes(a.kind) ? update(c.env, "creative_projects", p.id, { current_asset_id: id, updated_at: Date.now() }) : null]); return id;
};

/* ── Poster: the logo file is placed as it is, and every word is set by us, not drawn by a model ── */
// A request must not wait for another request's promise, so each one that arrives early loads the renderer itself.
let ready = false;
const load = async () => { if (ready) return; try { await initWasm(resvgWasm as unknown as WebAssembly.Module); } catch (e) { if (!/already initialized/i.test(String(e))) throw e; } ready = true; };
const esc = (s: string) => s.replace(/[<>&"]/g, (x) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[x]!), b64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const LOOK = { blue: { bg: "#35559E", bg2: "#24407F", ink: "#FFFFFF", soft: "#DCE5F7", chip: "#EDBF69", chipInk: "#172F59" }, white: { bg: "#FFFFFF", bg2: "#E9EEF8", ink: "#172F59", soft: "#44536F", chip: "#EDBF69", chipInk: "#172F59" }, gold: { bg: "#EDBF69", bg2: "#E2AC45", ink: "#172F59", soft: "#2E3F63", chip: "#35559E", chipInk: "#FFFFFF" } } as const;
export function posterSvg(x: Content, format: string, o: { logo: Uint8Array; background?: { bytes: Uint8Array; mime: string } | null }): string {
  const f = FORMATS[format] ?? FORMATS.post!, { w, h } = f, k = LOOK[x.look], tall = h > 1500, ar = x.language !== "en", both = x.language === "both", mid = w / 2, out: string[] = [], safe = tall ? 250 : 80; // stories hide their top and bottom edges
  // the renderer takes the reading direction from the first letter, so a line that starts with a number needs the mark
  const text = (s: string, y: number, size: number, fill: string, bold = false, rtl = true) => `<text x="${mid}" y="${y}" font-family="IBM Plex Sans Arabic" font-weight="${bold ? 600 : 400}" font-size="${size}" fill="${fill}" text-anchor="middle"${rtl ? ' direction="rtl"' : ""}>${rtl ? "\u200f" : ""}${esc(s)}</text>`;
  out.push(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${k.bg}"/><stop offset="1" stop-color="${k.bg2}"/></linearGradient><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${k.bg2}" stop-opacity="0.55"/><stop offset="0.45" stop-color="${k.bg2}" stop-opacity="0.72"/><stop offset="1" stop-color="${k.bg2}" stop-opacity="0.96"/></linearGradient></defs>`);
  if (o.background) out.push(`<image x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" href="data:${o.background.mime};base64,${b64(o.background.bytes)}"/><rect width="${w}" height="${h}" fill="url(#v)"/>`); else out.push(`<rect width="${w}" height="${h}" fill="url(#g)"/><path d="M0 ${h * 0.62} C ${w * 0.3} ${h * 0.54}, ${w * 0.62} ${h * 0.72}, ${w} ${h * 0.58} L ${w} ${h} L 0 ${h} Z" fill="${k.ink}" fill-opacity="0.06"/>`);
  const L = tall ? 300 : 230, top = safe; out.push(`<rect x="${mid - L / 2 - 22}" y="${top}" width="${L + 44}" height="${L + 44}" rx="36" fill="#FFFFFF"/><image x="${mid - L / 2}" y="${top + 22}" width="${L}" height="${L}" href="data:image/png;base64,${b64(o.logo)}"/>`);
  const H = ar ? x.headline_ar || x.headline_en : x.headline_en || x.headline_ar, sub = ar ? x.sub_ar || x.sub_en : x.sub_en || x.sub_ar, pts = ar && x.points_ar.length ? x.points_ar : x.points_en.length ? x.points_en : x.points_ar, cta = ar ? x.cta_ar || x.cta_en : x.cta_en || x.cta_ar, big = H.length > 34 ? 72 : 88; let y = top + L + 44 + (tall ? 170 : 125);
  for (const l of wrap(H, big === 88 ? 22 : 28).slice(0, 3)) { out.push(text(l, y, big, k.ink, true, ar)); y += big * 1.28; }
  if (both && x.headline_en) { out.push(text(wrap(x.headline_en, 40)[0]!, y - 14, 44, k.soft, false, false)); y += 58; }
  y += 6; for (const l of wrap(sub, 40).slice(0, 2)) { out.push(text(l, y, 42, k.soft, false, ar)); y += 60; }
  const foot = h - safe - 40, space = foot - 130 - y, step = Math.min(96, space / Math.max(1, pts.length)); y += Math.max(10, (space - step * pts.length) / 2) + 34;
  if (step >= 58) for (const p of pts) { const width = Math.min(w - 160, 120 + [...p].length * 21); out.push(`<rect x="${mid - width / 2}" y="${y - 44}" width="${width}" height="64" rx="32" fill="${k.ink}" fill-opacity="0.12"/>`, text(p, y, 36, k.ink, true, /[؀-ۿ]/.test(p))); y += step; }
  if (cta) { const width = 200 + [...cta].length * 24; out.push(`<rect x="${mid - width / 2}" y="${foot - 96}" width="${width}" height="96" rx="48" fill="${k.chip}"/>`, text(cta, foot - 34, 42, k.chipInk, true, ar)); }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${out.join("")}</svg>`;
}
export async function renderJpeg(svg: string, width: number): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  await load(); const r = new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { fontBuffers: [new Uint8Array(regular), new Uint8Array(semibold)], defaultFontFamily: "IBM Plex Sans Arabic", loadSystemFonts: false } as never }), img = r.render();
  try { return { bytes: new Uint8Array(jpeg.encode({ data: img.pixels, width: img.width, height: img.height }, 90).data), width: img.width, height: img.height }; } finally { img.free(); r.free(); }
}
/** The English logo only if the owner uploaded the real file; otherwise the Arabic one is used in both languages. */
export async function logoFor(env: Env, language: string): Promise<Uint8Array> { const en = language === "en" ? await env.MEDIA.get("brand/logo-en.png") : null; return en ? new Uint8Array(await en.arrayBuffer()) : new Uint8Array(logoAr); }
export async function compose(c: Ctx, id: string): Promise<{ asset: string; media: string; problems: Problem[] }> {
  const p = await project(c, id), x = contentOf(p); if (p.kind !== "image") throw bad("not_an_image_project"); if (!x.headline_ar && !x.headline_en) throw bad("headline_missing");
  const bg = x.background_id ? await one(c.env, "SELECT media_id FROM creative_assets WHERE id=? AND project_id=? AND kind='background'", x.background_id, id) : null, back = bg ? await read(c, bg.media_id) : null, f = FORMATS[p.format] ?? FORMATS.post!;
  const img = await renderJpeg(posterSvg(x, p.format, { logo: await logoFor(c.env, x.language), background: back && /^image\/(png|jpeg)$/.test(back.mime) ? back : null }), f.w), m = await keep(c, img.bytes, "ai_creative"), problems = f.targets.includes("instagram_feed") ? mediaProblems("instagram_image", { mime: m.mime, size: m.size, width: img.width, height: img.height }, captionOf(x)) : [];
  return { asset: await addAsset(c, p, { kind: "image", media_id: m.id, origin: "composed", width: img.width, height: img.height, checks: problems }), media: m.id, problems };
}
export const captionOf = (x: Content) => [x.language === "en" ? "" : x.caption_ar, x.language === "ar" ? "" : x.caption_en, [...new Set(x.hashtags.map((t) => (t.startsWith("#") ? t : `#${t}`)))].join(" ")].filter(Boolean).join("\n\n");
export async function subtitles(c: Ctx, id: string, lang: "ar" | "en"): Promise<string> { const p = await project(c, id), x = contentOf(p); if (!x.scenes.length) throw bad("scenes_missing"); const m = await keep(c, new TextEncoder().encode(srt(x.scenes, lang)), "ai_creative", "application/x-subrip"); return addAsset(c, p, { kind: "subtitles", media_id: m.id, origin: "composed", duration_ms: Math.round(x.scenes.reduce((s, y) => s + y.seconds, 0) * 1000) }); }
/** A finished file made elsewhere: the browser's recorder, a phone, or another editor. */
export async function uploadAsset(c: Ctx, id: string, bytes: Uint8Array, a: { kind: "image" | "background" | "video" | "voice"; origin: "browser" | "upload"; width?: number; height?: number; duration_ms?: number }) {
  const p = await project(c, id), m = await keep(c, bytes, "ai_creative"), type = m.mime.split("/")[0], want = a.kind === "background" ? "image" : a.kind === "voice" ? "audio" : a.kind;
  if (type !== want) { await run(c.env, "UPDATE media_assets SET deleted_at=? WHERE id=?", c.now, m.id); await c.env.MEDIA.delete((await one(c.env, "SELECT r2_key FROM media_assets WHERE id=?", m.id))!.r2_key); throw new ApiError(422, "file_type_not_allowed"); }
  const facts = { mime: m.mime, size: m.size, width: a.width, height: a.height, duration_ms: a.duration_ms }, cap = captionOf(contentOf(p));
  return { asset: await addAsset(c, p, { kind: a.kind, media_id: m.id, origin: a.origin, width: a.width, height: a.height, duration_ms: a.duration_ms, checks: a.kind === "video" ? { instagram_reel: mediaProblems("instagram_reel", facts, cap), tiktok_video: mediaProblems("tiktok_video", facts, cap) } : undefined }), media: m.id };
}
export { LIMITS };
