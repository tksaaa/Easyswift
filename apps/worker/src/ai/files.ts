import { writeXlsx } from "@easyswift/shared/xlsx";
import { BASIS, titleOf, type Block } from "@easyswift/shared/ai";
import { toCsv } from "@easyswift/shared/insight";
import type { Lang } from "@easyswift/shared/i18n";
import { bad, can, insert, one, sha256, uid, type Ctx, type Row } from "../lib";
import { sniff } from "../services/media";
import { reportPdf } from "../services/pdf";

export type AiKind = "ai_artifact" | "ai_creative" | "ai_document" | "ai_attachment";
const MAX: Record<AiKind, number> = { ai_artifact: 20_000_000, ai_creative: 64_000_000, ai_document: 15_000_000, ai_attachment: 10_000_000 };
/** Everything the agent makes or receives is private in R2; the type is read from the bytes. */
export async function keep(c: Ctx, bytes: Uint8Array, kind: AiKind, text?: "text/csv" | "text/plain" | "text/markdown" | "application/x-subrip"): Promise<{ id: string; mime: string; size: number; sha256: string }> {
  const mime = text ?? sniff(bytes); if (!mime) throw bad("file_type_not_allowed"); if (!bytes.byteLength || bytes.byteLength > MAX[kind]) throw bad("file_too_large");
  const id = uid("med"), key = `${kind}/${new Date(c.now).toISOString().slice(0, 7)}/${id}`, hash = await sha256(bytes);
  await c.env.MEDIA.put(key, bytes, { httpMetadata: { contentType: mime } });
  try { await insert(c.env, "media_assets", { id, r2_key: key, mime, size: bytes.byteLength, kind, sha256: hash, uploaded_by: c.actor.id }).run(); } catch (e) { await c.env.MEDIA.delete(key); throw e; }
  return { id, mime, size: bytes.byteLength, sha256: hash };
}
/** Who may open an agent file. Reports and attachments belong to the person whose conversation they are in. */
export async function mayOpen(c: Ctx, m: Row): Promise<boolean> {
  if (!can(c, "ai.use")) return false;
  if (m.kind === "ai_creative") return true;
  if (m.kind === "ai_document") { const d = await one(c.env, "SELECT permission FROM kb_documents WHERE media_id=? AND status<>'deleted'", m.id); return !!d && (!d.permission || c.actor.permissions.has(d.permission)); }
  if (m.kind === "ai_artifact") { const a = await one(c.env, "SELECT user_id,permission FROM ai_artifacts WHERE media_id=?", m.id); return !!a && a.user_id === c.actor.id && (!a.permission || c.actor.permissions.has(a.permission)); }
  return m.uploaded_by === c.actor.id;
}
export async function read(c: Ctx, media: string): Promise<{ bytes: Uint8Array; mime: string; row: Row }> {
  const row = await one(c.env, "SELECT * FROM media_assets WHERE id=? AND deleted_at IS NULL", media), o = row && (await c.env.MEDIA.get(row.r2_key)); if (!row || !o) throw bad("file_missing"); return { bytes: new Uint8Array(await o.arrayBuffer()), mime: row.mime, row };
}

/* ── Reports built from the same blocks that are on screen, so a file never says something the answer did not ── */
const value = (v: unknown, f: string | undefined, l: Lang): string => { if (v == null || v === "") return "—"; if (typeof v !== "number") return String(v); const n = (x: number, d: number) => x.toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g, ","); return f === "money" ? `${n(v / 100, 2)} ${l === "ar" ? "د.إ" : "AED"}` : f === "percent" ? `${Math.round(v * 1000) / 10}%` : f === "minutes" ? `${Math.round(v)} ${l === "ar" ? "دقيقة" : "min"}` : f === "km" ? `${Math.round(v * 10) / 10} ${l === "ar" ? "كم" : "km"}` : n(v, Number.isInteger(v) ? 0 : 1); };
export const cell = (r: Row, k: string, f: string | undefined, l: Lang) => value(r[k] ?? r[`${k}_${l}`], f ?? (k === "value" || k === "previous" ? r._format : undefined), l);
type Table = Extract<Block, { type: "table" }>;
const tables = (b: Block[]) => b.filter((x): x is Table => x.type === "table" && x.rows.length > 0);

export async function saveArtifact(c: Ctx, a: { kind: string; title: string; conversation_id?: string | null; task_id?: string | null; permission?: string | null; body?: unknown; bytes?: Uint8Array; text?: "text/csv" | "text/plain" | "text/markdown" | "application/x-subrip" }): Promise<{ id: string; media_id: string | null }> {
  const m = a.bytes ? await keep(c, a.bytes, "ai_artifact", a.text) : null, id = uid("art");
  await insert(c.env, "ai_artifacts", { id, created_at: c.now, user_id: c.actor.id, conversation_id: a.conversation_id, task_id: a.task_id, kind: a.kind, title: a.title.slice(0, 160), media_id: m?.id, body: a.body === undefined ? null : JSON.stringify(a.body), permission: a.permission }).run();
  return { id, media_id: m?.id ?? null };
}
export async function reportFile(c: Ctx, format: "pdf" | "xlsx" | "csv", title: string, intro: string, blocks: Block[], l: Lang): Promise<{ bytes: Uint8Array; text?: "text/csv" }> {
  const list = tables(blocks);
  if (format === "xlsx") return { bytes: writeXlsx([{ name: l === "ar" ? "الملخص" : "Summary", rtl: l === "ar", rows: [[title], [intro]] }, ...list.map((t) => ({ name: titleOf(t.title, l), rtl: l === "ar", rows: [t.columns.map((k) => (l === "ar" ? k.label_ar : k.label_en) + (k.format === "money" ? (l === "ar" ? " (د.إ)" : " (AED)") : "")), ...t.rows.map((r) => t.columns.map((k) => { const v = (r as Row)[k.key] ?? (r as Row)[`${k.key}_${l}`], f = k.format ?? (k.key === "value" || k.key === "previous" ? (r as Row)._format : undefined); return typeof v === "number" ? (f === "money" ? v / 100 : v) : v == null ? null : String(v); }))] }))]) };
  if (format === "csv") { const t = list[0]; if (!t) throw bad("nothing_to_export"); const head = t.columns.map((k) => (l === "ar" ? k.label_ar : k.label_en)); return { bytes: new TextEncoder().encode(toCsv(head, t.rows.map((r) => Object.fromEntries(t.columns.map((k, i) => [head[i]!, cell(r as Row, k.key, k.format, l)]))))), text: "text/csv" }; }
  const sections = [{ title: l === "ar" ? "الخلاصة" : "In short", rows: wrap(intro, l === "ar" ? 88 : 96).map((x) => [x]) }, ...list.map((t) => ({ title: `${titleOf(t.title, l)} · ${BASIS[t.basis]?.[l === "en" ? 0 : 1] ?? ""}`, rows: t.rows.slice(0, 60).flatMap((r) => { const [k0, ...rest] = t.columns, first = cell(r as Row, k0!.key, k0!.format, l); return rest.length === 1 ? [[first, cell(r as Row, rest[0]!.key, rest[0]!.format, l)]] : [[first, ""], ...rest.map((k) => [`   ${l === "ar" ? k.label_ar : k.label_en}`, cell(r as Row, k.key, k.format, l)])]; }).concat(wrap((l === "ar" ? t.note_ar : t.note_en) ?? "", 96).map((x) => [x])) }))];
  return { bytes: await reportPdf(l, title, new Date(c.now + 4 * 3600_000).toISOString().slice(0, 10), sections, c.env) };
}
export function wrap(s: string, n: number): string[] { const out: string[] = []; let line = ""; for (const w of s.split(/\s+/).filter(Boolean)) { if (line && (line + " " + w).length > n) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w; } if (line) out.push(line); return out; }
