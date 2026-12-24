/** Shared vocabulary of the AI agent. The server enforces it; the interface only names it. */
export const TASK_STATUSES = ["created", "planning", "running", "waiting_approval", "executing", "verifying", "completed", "failed", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_OPEN: readonly TaskStatus[] = ["created", "planning", "running", "waiting_approval", "executing", "verifying"];
export const APPROVAL_STATUSES = ["pending", "approved", "executing", "executed", "failed", "rejected", "cancelled", "expired", "superseded", "invalidated"] as const;
export const BUDGET_SCOPES = ["monthly", "daily", "provider", "model", "user", "task", "image", "video", "voice", "whatsapp", "research"] as const;
export type BudgetScope = (typeof BUDGET_SCOPES)[number];
export const MEMORY_CATEGORIES = ["identity", "hours", "coverage", "area_rule", "duration", "services", "pricing", "subscriptions", "vat", "fleet", "brand", "marketing", "owner_preferences", "policies", "decisions", "summaries"] as const;
/** Categories whose truth lives in settings and price lists; a memory may explain them but never replaces them. */
export const AUTHORITATIVE: readonly string[] = ["identity", "hours", "coverage", "area_rule", "duration", "services", "pricing", "subscriptions", "vat", "fleet"];
export const ROUTING_MODES = ["economy", "balanced", "quality"] as const;
export const LOCAL_MODEL = "local:analyst";

export interface Format { id: string; w: number; h: number; targets: readonly string[] }
export const FORMATS: Record<string, Format> = {
  square: { id: "square", w: 1080, h: 1080, targets: ["instagram_feed"] },
  post: { id: "post", w: 1080, h: 1350, targets: ["instagram_feed"] },
  story: { id: "story", w: 1080, h: 1920, targets: ["instagram_story", "tiktok_photo"] },
  reel: { id: "reel", w: 1080, h: 1920, targets: ["instagram_reel", "tiktok_video"] },
};
/** What each network accepts, from its own publishing documentation (read 24 December 2026). */
export const LIMITS = {
  instagram_image: { mimes: ["image/jpeg"], minRatio: 0.8, maxRatio: 1.91, bytes: 8_000_000, caption: 2200, hashtags: 30 },
  instagram_reel: { mimes: ["video/mp4", "video/quicktime"], minS: 3, maxS: 900, bytes: 300_000_000, caption: 2200, hashtags: 30 },
  tiktok_video: { mimes: ["video/mp4", "video/quicktime", "video/webm"], minS: 3, maxS: 600, bytes: 64_000_000, caption: 2200, hashtags: 100 },
} as const;
export interface MediaFacts { mime: string; size: number; width?: number | null; height?: number | null; duration_ms?: number | null }
export type Problem = "media_type" | "media_ratio" | "media_size" | "media_length" | "media_length_unknown" | "caption_long" | "too_many_hashtags";
export function mediaProblems(target: keyof typeof LIMITS, m: MediaFacts, caption: string): Problem[] {
  const l = LIMITS[target], out: Problem[] = [];
  if (!(l.mimes as readonly string[]).includes(m.mime)) out.push("media_type");
  if (m.size > l.bytes) out.push("media_size");
  if ("minRatio" in l && m.width && m.height) { const r = m.width / m.height; if (r < l.minRatio - 0.005 || r > l.maxRatio) out.push("media_ratio"); }
  if ("minS" in l) { if (!m.duration_ms) out.push("media_length_unknown"); else if (m.duration_ms < l.minS * 1000 - 200 || m.duration_ms > l.maxS * 1000) out.push("media_length"); if (m.width && m.height && m.width >= m.height) out.push("media_ratio"); }
  if ([...caption].length > l.caption) out.push("caption_long");
  if ((caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > l.hashtags) out.push("too_many_hashtags");
  return out;
}

export interface Scene { seconds: number; visual: string; text_ar: string; text_en: string; voice_ar: string }
const two = (n: number, w = 2) => String(n).padStart(w, "0");
/** Subtitles follow the scene lengths, so they are exact for the script rather than guessed from audio. */
export function srt(scenes: Pick<Scene, "seconds" | "voice_ar" | "text_en">[], lang: "ar" | "en"): string {
  let t = 0; const at = (s: number) => { const ms = Math.round(s * 1000); return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${two(ms % 1000, 3)}`; };
  return scenes.map((s, i) => { const a = t; t += s.seconds; return `${i + 1}\n${at(a)} --> ${at(t)}\n${lang === "ar" ? s.voice_ar : s.text_en}\n`; }).join("\n");
}
/** A visible block of an answer. Numbers come from tools, never from the model's own text. */
export type Block =
  | { type: "table"; title?: string; title_key?: string; basis: string; columns: { key: string; label_en: string; label_ar: string; format?: "money" | "number" | "percent" | "date" | "minutes" | "km" }[]; rows: Record<string, unknown>[]; note_en?: string; note_ar?: string }
  | { type: "chart"; title_en: string; title_ar: string; kind: "bar" | "line"; basis: string; x: string; series: { key: string; label_en: string; label_ar: string; format?: "money" | "number" | "percent" }[]; rows: Record<string, unknown>[] }
  | { type: "sources"; items: { title: string; url: string; retrieved_at: number; published?: string | null }[] }
  | { type: "citations"; items: { document_id: string; title: string; locator: string }[] }
  | { type: "artifact"; id: string; title: string; kind: string; media_id?: string | null }
  | { type: "project"; id: string; title: string; kind: string }
  | { type: "approval"; id: string }
  | { type: "assumptions"; fields: { key: string; unit: "money" | "number"; label_en: string; label_ar: string }[] }
  | { type: "map"; path: string }
  | { type: "links"; items: { path: string; label_en: string; label_ar: string }[] };
/** Names of the tables tools return, used on screen and in files alike. */
const TITLES: Record<string, [string, string]> = { summary: ["Summary", "الملخص"], today: ["Today by area", "اليوم حسب المنطقة"], addons: ["Extras", "الإضافات"], outside: ["Outside Al Amrah", "خارج العامرة"], services: ["Services", "الخدمات"], areas: ["Areas", "المناطق"], team: ["Team", "الفريق"], renewals: ["Renewals", "التجديدات"], scenarios: ["Vehicle scenarios", "سيناريوهات السيارات"], rule_groups: ["Inside and outside Al Amrah", "داخل وخارج العامرة"], rule_alternatives: ["Other minimums", "حدود بديلة"], districts: ["Districts", "الأحياء"], prices: ["Price margins", "هوامش الأسعار"], capacity: ["Capacity", "الطاقة"], fleet: ["Service vehicles", "سيارات الخدمة"], segments: ["Customer groups", "فئات العملاء"], offers: ["Services and prices", "الخدمات والأسعار"], calendar: ["Content calendar", "جدول المحتوى"], recipients: ["Recipients", "المستلمون"], excluded: ["Left out", "المستبعدون"], sheet: ["File contents", "محتوى الملف"], suggestions: ["Suggestions", "الاقتراحات"], plan: ["Plan", "الخطة"], vat: ["VAT", "ضريبة القيمة المضافة"], expenses: ["Expenses", "المصروفات"] };
export const titleOf = (t: string | undefined, l: "ar" | "en") => TITLES[t ?? ""]?.[l === "en" ? 0 : 1] ?? t ?? "";
export const BASIS: Record<string, [string, string]> = { recorded: ["Recorded", "مسجل"], calculated: ["Calculated from records", "محسوب من السجلات"], projected: ["Projection", "توقع"], external: ["From public sources", "من مصادر عامة"], draft: ["Draft", "مسودة"] };
