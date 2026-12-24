/**
 * A small reader and writer for Excel workbooks. It reads stored values only: formulas are never evaluated,
 * macros are never opened, and links to other files are ignored. Sizes are limited before anything is unpacked.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

export interface Sheet { name: string; rows: string[][] }
export const XLSX_LIMITS = { bytes: 8_000_000, unpacked: 30_000_000, sheets: 30, rows: 20_000, columns: 100 };
export class XlsxError extends Error { constructor(public code: "xlsx_invalid" | "file_too_large") { super(code); } }

const unesc = (s: string) => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e: string) => (e[0] === "#" ? String.fromCodePoint(Number(e[1]?.toLowerCase() === "x" ? "0" + e.slice(1) : e.slice(1)) || 32) : ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()]!)).replace(/_x([0-9A-F]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
const attr = (tag: string, k: string) => { const m = tag.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`)); return m ? unesc(m[1]!) : undefined; };
const texts = (xml: string) => [...xml.replace(/<(?:x:)?rPh\b[\s\S]*?<\/(?:x:)?rPh>/g, "").matchAll(/<(?:x:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:x:)?t>/g)].map((m) => unesc(m[1]!)).join("");
const column = (ref: string) => { let n = 0; for (const ch of ref.replace(/[^A-Z]/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const BUILT_IN_DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
const isDateFormat = (f: string) => /[dmyhs]/i.test(f.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")) && !/^general$/i.test(f);
/** Excel counts days from 30 December 1899 (or 1 January 1904 in old Mac files). */
function serial(n: number, epoch1904: boolean): string {
  const ms = Math.round((n + (epoch1904 ? 1462 : 0) - 25569) * 86400) * 1000, d = new Date(ms); if (Number.isNaN(+d)) return String(n);
  const iso = d.toISOString(), day = iso.slice(0, 10), time = iso.slice(11, 16); return n < 1 ? time : time === "00:00" ? day : `${day} ${time}`;
}

/** Anything a broken or hostile file throws becomes one clear answer. */
export function readXlsx(bytes: Uint8Array): Sheet[] { try { return parse(bytes); } catch (e) { throw e instanceof XlsxError ? e : new XlsxError("xlsx_invalid"); } }
function parse(bytes: Uint8Array): Sheet[] {
  if (bytes.byteLength > XLSX_LIMITS.bytes) throw new XlsxError("file_too_large");
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new XlsxError("xlsx_invalid");
  let total = 0;
  const files = unzipSync(bytes, { filter: (f) => { if (!/^xl\/(workbook\.xml|sharedStrings\.xml|styles\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/i.test(f.name)) return false; total += f.originalSize; if (total > XLSX_LIMITS.unpacked) throw new XlsxError("file_too_large"); return true; } });
  const xml = (p: string) => { const k = Object.keys(files).find((x) => x.toLowerCase() === p.toLowerCase()); return k ? strFromU8(files[k]!) : ""; }, book = xml("xl/workbook.xml"); if (!book) throw new XlsxError("xlsx_invalid");
  const shared = [...xml("xl/sharedStrings.xml").matchAll(/<(?:x:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:x:)?si>)/g)].map((m) => texts(m[1] ?? "")), styles = xml("xl/styles.xml");
  const custom = new Map([...styles.matchAll(/<(?:x:)?numFmt\b([^>]*)>/g)].map((m) => [Number(attr(m[1]!, "numFmtId")), attr(m[1]!, "formatCode") ?? ""])), xfs = styles.match(/<(?:x:)?cellXfs\b[\s\S]*?<\/(?:x:)?cellXfs>/)?.[0] ?? "";
  const dates = [...xfs.matchAll(/<(?:x:)?xf\b([^>]*)>/g)].map((m) => { const id = Number(attr(m[1]!, "numFmtId") ?? 0); return BUILT_IN_DATES.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!)); });
  const rels = new Map([...xml("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b([^>]*)>/g)].map((m) => [attr(m[1]!, "Id"), attr(m[1]!, "Target") ?? ""])), old = /date1904="(1|true)"/.test(book);
  return [...book.matchAll(/<(?:x:)?sheet\b([^>]*)>/g)].slice(0, XLSX_LIMITS.sheets).map((m) => {
    const target = rels.get(attr(m[1]!, "r:id")) ?? "", src = xml(target.startsWith("/") ? target.slice(1) : "xl/" + target), rows: string[][] = [];
    for (const r of src.matchAll(/<(?:x:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:x:)?row>)/g)) {
      const at = Number(attr(r[1]!, "r") ?? rows.length + 1) - 1; if (at >= XLSX_LIMITS.rows) break; const line: string[] = []; let next = 0;
      for (const k of (r[2] ?? "").matchAll(/<(?:x:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:x:)?c>)/g)) {
        const ref = attr(k[1]!, "r"), col = ref ? column(ref) : next; next = col + 1; if (col < 0 || col >= XLSX_LIMITS.columns) continue;
        const type = attr(k[1]!, "t") ?? "n", v = (k[2] ?? "").match(/<(?:x:)?v[^>]*>([\s\S]*?)<\/(?:x:)?v>/)?.[1]; let out = "";
        if (type === "inlineStr") out = texts(k[2] ?? ""); else if (v !== undefined) out = type === "s" ? (shared[Number(v)] ?? "") : type === "b" ? (v === "1" ? "yes" : "no") : type === "e" ? "" : type === "str" || type === "d" ? unesc(v) : dates[Number(attr(k[1]!, "s") ?? -1)] ? serial(Number(v), old) : String(Number(v)); // a formula cell holds its last saved result in <v>
        line[col] = out;
      }
      while (rows.length < at) rows.push([]); rows[at] = Array.from(line, (x) => x ?? "");
    }
    while (rows.length && !rows.at(-1)!.some((x) => x.trim())) rows.pop();
    return { name: attr(m[1]!, "name") ?? "", rows };
  });
}

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);  
const letters = (n: number): string => (n < 26 ? "" : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
/** Text is always written as text, so nothing in it can run as a formula when the file is opened. */
export function writeXlsx(sheets: { name: string; rtl?: boolean; rows: (string | number | null)[][] }[]): Uint8Array {
  const used = new Set<string>(), names = sheets.map((s, i) => { let n = s.name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || `Sheet ${i + 1}`; while (used.has(n.toLowerCase())) n = n.slice(0, 25) + ` ${i + 1}`; used.add(n.toLowerCase()); return n; });
  const cell = (v: string | number | null, r: number, c: number) => { if (v == null || v === "") return ""; const ref = `${letters(c)}${r + 1}`, s = r === 0 ? ' s="1"' : ""; return typeof v === "number" && Number.isFinite(v) ? `<c r="${ref}"${s}><v>${v}</v></c>` : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`; };
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", P = "http://schemas.openxmlformats.org/package/2006";
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`${head}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`),
    "_rels/.rels": strToU8(`${head}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`${head}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`${head}<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": strToU8(`${head}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`),
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`${head}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"${s.rtl ? ' rightToLeft="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="${Math.max(1, ...s.rows.map((r) => r.length))}" width="20" customWidth="1"/></cols><sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => cell(v, y, x)).join("")}</row>`).join("")}</sheetData></worksheet>`); });
  return zipSync(files, { level: 6 });
}
