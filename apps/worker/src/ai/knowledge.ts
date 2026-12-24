import { PERMISSIONS } from "@easyswift/shared/access";
import { foldText } from "@easyswift/shared/extract";
import { parseCsv } from "@easyswift/shared/insight";
import { readXlsx } from "@easyswift/shared/xlsx";
import { all, ApiError, audit, bad, batch, insert, one, run, sha256, st, uid, update, type Ctx, type Row } from "../lib";
import { event, must } from "./core";
import { keep } from "./files";

/* Uploaded documents are quoted, never obeyed: their text reaches a model only inside a marked block, and nothing in it can call a tool or grant a permission. */
export interface Piece { locator: string; body: string }
const MAX_CHARS = 1_500_000, CHUNK = 900;
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f​-‏‪-‮⁦-⁩﻿]/g, "").replace(/[ \t]+/g, " ").trim(); // hidden characters are a way to smuggle instructions
export async function extractText(bytes: Uint8Array, filename: string): Promise<{ mime: string; parts: Piece[]; sheets?: { name: string; rows: string[][] }[] }> {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (bytes[0] === 0x25 && bytes[1] === 0x50) {
    const { extractText: pdf, getDocumentProxy } = await import("unpdf"); let pages: string[];
    try { pages = (await pdf(await getDocumentProxy(bytes.slice()), { mergePages: false })).text; } catch { throw bad("file_unreadable"); }
    return { mime: "application/pdf", parts: pages.slice(0, 500).map((body, i) => ({ locator: `p. ${i + 1}`, body: clean(body) })).filter((p) => p.body) };
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) { let sheets; try { sheets = readXlsx(bytes); } catch { throw bad("file_unreadable"); } return { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", sheets, parts: sheets.flatMap((s) => rowsAsText(s.name, s.rows)) }; }
  if (!["csv", "txt", "md"].includes(ext)) throw bad("file_type_not_allowed");
  let text: string; try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { throw bad("file_not_utf8"); }
  if (ext === "csv") { let rows: string[][]; try { rows = parseCsv(text); } catch { throw bad("csv_invalid"); } return { mime: "text/csv", sheets: [{ name: filename, rows }], parts: rowsAsText(filename, rows) }; }
  return { mime: ext === "md" ? "text/markdown" : "text/plain", parts: clean(text).split(/\n{2,}/).map((body, i) => ({ locator: `§ ${i + 1}`, body: clean(body) })).filter((p) => p.body) };
}
const rowsAsText = (name: string, rows: string[][]): Piece[] => { const head = rows[0] ?? []; return rows.slice(1).map((r, i) => ({ locator: `${name} · ${i + 2}`, body: clean(r.map((v, k) => (v ? `${head[k] ?? k + 1}: ${v}` : "")).filter(Boolean).join(" | ")) })).filter((p) => p.body); };
export function chunk(parts: Piece[]): Piece[] {
  const out: Piece[] = []; let cur: Piece | null = null;
  for (const p of parts) for (let i = 0; i < p.body.length; i += CHUNK) { const body = p.body.slice(i, i + CHUNK); if (cur && cur.body.length + body.length < CHUNK && cur.locator.split(" ")[0] === p.locator.split(" ")[0] && !p.locator.startsWith("p.")) cur.body += "\n" + body; else { cur = { locator: p.locator, body }; out.push(cur); } }
  return out;
}
export async function addDocument(c: Ctx, bytes: Uint8Array, i: { filename: string; title?: string; permission?: string | null; retain_until?: string | null; replaces?: string | null }) {
  if (i.permission && !(PERMISSIONS as readonly string[]).includes(i.permission)) throw bad("permission_unknown"); if (i.permission && !c.actor.permissions.has(i.permission)) throw new ApiError(403, "forbidden", { permission: i.permission });
  const x = await extractText(bytes, i.filename), total = x.parts.reduce((s, p) => s + p.body.length, 0); if (!total) throw bad("file_no_text"); if (total > MAX_CHARS) throw bad("file_too_large");
  const hash = await sha256(bytes), old = i.replaces ? await must(c.env, "SELECT * FROM kb_documents WHERE id=? AND status='indexed'", i.replaces) : null, twin = await one(c.env, "SELECT id FROM kb_documents WHERE sha256=? AND status='indexed'", hash); if (twin) throw new ApiError(409, "document_exists", { id: twin.id });
  const m = await keep(c, bytes, "ai_document", x.mime.startsWith("text/") ? (x.mime as "text/csv") : undefined), id = uid("doc"), pieces = chunk(x.parts);
  await batch(c.env, [insert(c.env, "kb_documents", { id, created_at: c.now, updated_at: c.now, title: (i.title || i.filename).slice(0, 160), filename: i.filename.slice(0, 160), mime: x.mime, media_id: m.id, sha256: hash, version: old ? old.version + 1 : 1, replaces_id: old?.id, permission: i.permission ?? old?.permission, chunks: pieces.length, chars: total, retain_until: i.retain_until, uploaded_by: c.actor.id }), old ? st(c.env, "UPDATE kb_documents SET status='replaced',updated_at=? WHERE id=?", c.now, old.id) : null, event(c, "knowledge", "added", { document: id }), audit(c, "ai.document.add", "kb_document", id, { mime: x.mime, chunks: pieces.length })]);
  // one statement per block of rows keeps large documents under the parameter limit
  for (let k = 0; k < pieces.length; k += 100) await st(c.env, "INSERT INTO kb_chunks (id,document_id,seq,locator,body,folded) SELECT json_extract(value,'$[0]'),?1,json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]') FROM json_each(?2)", id, JSON.stringify(pieces.slice(k, k + 100).map((p, n) => [uid("kch"), k + n, p.locator, p.body, foldText(p.body)]))).run();
  return { id, chunks: pieces.length, version: old ? old.version + 1 : 1 };
}
const allowed = (c: Ctx, alias = "d") => `(${alias}.permission IS NULL OR ${alias}.permission IN (${[...c.actor.permissions].filter((p) => (PERMISSIONS as readonly string[]).includes(p)).map((p) => `'${p}'`).join(",") || "''"}))`; // names come from the fixed catalogue
export const documents = (c: Ctx) => all(c.env, `SELECT d.*,u.name uploader FROM kb_documents d LEFT JOIN users u ON u.id=d.uploaded_by WHERE d.status IN ('indexed','replaced') AND ${allowed(c)} ORDER BY d.status,d.updated_at DESC LIMIT 200`);
export interface Hit { document_id: string; title: string; version: number; locator: string; body: string }
export async function search(c: Ctx, q: string, limit = 6): Promise<Hit[]> {
  const words = [...new Set(foldText(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).map((w) => (w.length > 4 && w.startsWith("ال") ? w.slice(2) : w)))].slice(0, 12); if (!words.length) return [];
  const rows = await all(c.env, `SELECT k.document_id,d.title,d.version,k.locator,k.body,k.folded FROM kb_chunks k JOIN kb_documents d ON d.id=k.document_id WHERE d.status='indexed' AND ${allowed(c)} AND EXISTS (SELECT 1 FROM json_each(?) w WHERE instr(k.folded,w.value)>0) LIMIT 2000`, JSON.stringify(words)), df = new Map(words.map((w) => [w, rows.filter((r) => r.folded.includes(w)).length || 1]));
  return rows.map((r) => ({ r, s: words.reduce((n, w) => n + (r.folded.includes(w) ? Math.log(1 + rows.length / df.get(w)!) + 0.1 * Math.min(4, r.folded.split(w).length - 1) : 0), 0) })).sort((a, b) => b.s - a.s).slice(0, limit).map(({ r }) => ({ document_id: r.document_id, title: r.title, version: r.version, locator: r.locator, body: r.body }));
}
export async function removeDocument(c: Ctx, id: string) {
  const d = await must(c.env, `SELECT d.*,m.r2_key FROM kb_documents d LEFT JOIN media_assets m ON m.id=d.media_id WHERE d.id=? AND d.status<>'deleted' AND ${allowed(c)}`, id);
  if (d.r2_key) await c.env.MEDIA.delete(d.r2_key);
  await batch(c.env, [st(c.env, "DELETE FROM kb_chunks WHERE document_id=?", id), update(c.env, "kb_documents", id, { status: "deleted", updated_at: Date.now() }), d.media_id && st(c.env, "UPDATE media_assets SET deleted_at=? WHERE id=?", Date.now(), d.media_id), event(c, "knowledge", "deleted", { document: id }), audit(c, "ai.document.delete", "kb_document", id)]);
}
export async function editDocument(c: Ctx, id: string, p: { title?: string; permission?: string | null; retain_until?: string | null }) {
  const d = await must(c.env, `SELECT d.id FROM kb_documents d WHERE d.id=? AND d.status='indexed' AND ${allowed(c)}`, id), set: Row = { updated_at: Date.now() }; if (p.title) set.title = p.title; if (p.permission !== undefined) { if (p.permission && !c.actor.permissions.has(p.permission)) throw new ApiError(403, "forbidden"); set.permission = p.permission; } if (p.retain_until !== undefined) set.retain_until = p.retain_until;
  await batch(c.env, [update(c.env, "kb_documents", d.id, set), audit(c, "ai.document.update", "kb_document", id)]);
}
export async function expireDocuments(c: Ctx, today: string) { for (const d of await all(c.env, "SELECT d.id,m.r2_key,m.id media FROM kb_documents d LEFT JOIN media_assets m ON m.id=d.media_id WHERE d.status<>'deleted' AND d.retain_until IS NOT NULL AND d.retain_until<? LIMIT 50", today)) { if (d.r2_key) await c.env.MEDIA.delete(d.r2_key); await run(c.env, "DELETE FROM kb_chunks WHERE document_id=?", d.id); await run(c.env, "UPDATE kb_documents SET status='deleted',updated_at=? WHERE id=?", c.now, d.id); if (d.media) await run(c.env, "UPDATE media_assets SET deleted_at=? WHERE id=?", c.now, d.media); } }
