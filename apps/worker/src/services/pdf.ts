import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { dayOf, timeOf } from "@easyswift/shared/time";
import { t, type Lang, type Key } from "@easyswift/shared/i18n";
import type { Env } from "../env";
import regular from "../../../../assets/fonts/IBMPlexSansArabic-Regular.ttf";
import semibold from "../../../../assets/fonts/IBMPlexSansArabic-SemiBold.ttf";
import logo from "../../../../assets/branding/logo-pdf.png.bin";

const BLUE = rgb(0x35 / 255, 0x55 / 255, 0x9e / 255), INK = rgb(0.09, 0.13, 0.19), MUTE = rgb(0.38, 0.43, 0.5), RULE = rgb(0.86, 0.88, 0.92), GOLD = rgb(0xed / 255, 0xbf / 255, 0x69 / 255);
const AR = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
/**
 * Minimal bidi for invoice text: split into Arabic and non-Arabic runs and lay the runs out in visual order.
 * Each Arabic run is shaped (joined) by the font's own OpenType tables inside fontkit.
 */
export function runs(s: string, rtl: boolean): string[] {
  const parts: { ar: boolean; s: string }[] = [];
  for (const w of s.split(/(\s+)/)) {
    if (!w) continue;
    const last = parts.at(-1), ar = /^\s+$/.test(w) ? (last?.ar ?? rtl) : AR.test(w);
    if (last && last.ar === ar) last.s += w; else parts.push({ ar, s: w });
  }
  // a space that ends a run belongs between the runs, not on the far side of it
  const out = parts.flatMap((p) => { const m = p.s.match(/^(.*?)(\s*)$/s)!; return m[2] ? [m[1]!, m[2]!] : [m[1]!]; }).filter(Boolean);
  return rtl ? out.reverse() : out;
}
class Sheet {
  page!: PDFPage; y = 0;
  constructor(public doc: PDFDocument, public f: PDFFont, public b: PDFFont, public rtl: boolean) { this.next(); }
  next() { this.page = this.doc.addPage([595.28, 841.89]); this.y = 790; }
  need(h: number) { if (this.y - h < 60) this.next(); }
  width = (s: string, size: number, bold = false) => runs(s, this.rtl).reduce((w, r) => w + (bold ? this.b : this.f).widthOfTextAtSize(r, size), 0);
  /** x is measured from the reading edge (right in Arabic, left in English). */
  text(s: string, x: number, size: number, o: { bold?: boolean; color?: ReturnType<typeof rgb>; end?: boolean } = {}) {
    const w = this.width(s, size, o.bold), font = o.bold ? this.b : this.f; let px = this.rtl !== !!o.end ? 595.28 - x - w : x;
    if (o.end) px = this.rtl ? x : 595.28 - x - w;
    for (const r of runs(s, this.rtl)) { this.page.drawText(r, { x: px, y: this.y, size, font, color: o.color ?? INK }); px += font.widthOfTextAtSize(r, size); }
  }
  rule(color = RULE, h = 0.8) { this.page.drawRectangle({ x: 48, y: this.y, width: 499.28, height: h, color }); }
}
async function sheet(rtl: boolean, title: string, env?: Env) {
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit); doc.setTitle(title); doc.setProducer("EasySwift");
  const s = new Sheet(doc, await doc.embedFont(regular, { subset: true }), await doc.embedFont(semibold, { subset: true }), rtl);
  const en = rtl || !env ? null : await env.MEDIA.get("brand/logo-en.png"); let img = await doc.embedPng(logo); if (en) try { img = await doc.embedPng(await en.arrayBuffer()); } catch { /* the Arabic logo stays */ } const k = 62 / Math.max(img.width, img.height), w = img.width * k, h = img.height * k; s.page.drawImage(img, { x: rtl ? 595.28 - 48 - w : 48, y: 750 + (62 - h) / 2, width: w, height: h });
  return s;
}
export const aed = (m: number, l: Lang) => `${(m < 0 ? "-" : "") + (Math.abs(m) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} ${l === "ar" ? "د.إ" : "AED"}`;
const when = (ms: number) => `${dayOf(ms)} ${timeOf(ms)}`;

/* eslint-disable @typescript-eslint/no-explicit-any -- snapshot is the JSON we wrote ourselves in issueInvoice */
export async function invoicePdf(d: any, env?: Env): Promise<Uint8Array> {
  const l = d.language as Lang, T = (k: Key) => t(l, k), s = await sheet(l === "ar", d.number, env);
  s.y = 792; s.text(d.business.name, 122, 17, { bold: true, color: BLUE }); s.text(T(d.kind === "invoice" ? "pdf.invoice" : "pdf.receipt"), 48, 17, { bold: true, end: true });
  s.y = 774; if (d.business.legal_name) s.text(d.business.legal_name, 122, 9.5, { color: MUTE }); s.text(d.number, 48, 10.5, { end: true, color: MUTE });
  s.y = 760; s.text([d.business.address, d.business.phone].filter(Boolean).join("  "), 122, 9, { color: MUTE }); s.text(when(d.issued_at), 48, 9.5, { end: true, color: MUTE });
  if (d.business.trn) { s.y = 747; s.text(`${T("pdf.trn")} ${d.business.trn}`, 122, 9, { color: MUTE }); }
  s.y = 734; s.rule(GOLD, 2);
  const pair = (k: Key, v: string, k2?: Key, v2?: string) => { s.text(T(k), 48, 9, { color: MUTE }); if (k2) s.text(T(k2), 320, 9, { color: MUTE }); s.y -= 14; s.text(v || "—", 48, 11); if (k2) s.text(v2 || "—", 320, 11); s.y -= 22; };
  s.y = 708; pair("f.customer_id", d.customer.name, "pdf.order_ref", d.order_ref); pair("f.phone", d.customer.phone ?? "", "f.service_at", d.service_at ? when(d.service_at) : ""); if (d.cars > 1) pair("pdf.cars", String(d.cars)); else if (d.customer.vehicle) pair("f.vehicle_id", d.customer.vehicle);
  s.y -= 14; s.page.drawRectangle({ x: 48, y: s.y - 7, width: 499.28, height: 24, color: BLUE }); const W = rgb(1, 1, 1);
  s.text(T("f.service_id"), 58, 10, { bold: true, color: W }); s.text(T("f.qty"), 330, 10, { bold: true, color: W }); s.text(T("f.unit_minor"), 160, 10, { bold: true, color: W, end: true }); s.text(T("f.total_minor"), 58, 10, { bold: true, color: W, end: true });
  s.y -= 28;
  for (const i of d.items) { s.need(38); s.text(l === "ar" ? i.name_ar : i.name_en, 58, 10.5); s.text(String(i.qty), 330, 10.5); s.text(aed(i.unit_minor, l), 160, 10.5, { end: true }); s.text(aed(i.total_minor, l), 58, 10.5, { end: true }); if (d.cars > 1 && i.car) { s.y -= 13; s.text(i.car, 58, 9, { color: MUTE }); } s.y -= 9; s.rule(); s.y -= 16; }
  s.need(150); s.y -= 6;
  const line = (k: string, v: string, bold = false) => { s.text(k, 320, bold ? 12 : 10, { bold, color: bold ? INK : MUTE }); s.text(v, 58, bold ? 12 : 10, { bold, end: true }); s.y -= bold ? 22 : 17; };
  line(T("f.subtotal_minor"), aed(d.subtotal_minor, l)); if (d.travel_fee_minor) line(T("f.travel_fee_minor"), aed(d.travel_fee_minor, l)); if (d.discount_minor - (d.covered_minor ?? 0) > 0) line(T("f.discount_minor"), aed(-(d.discount_minor - (d.covered_minor ?? 0)), l)); if (d.covered_minor) line(T("pdf.covered"), aed(-d.covered_minor, l)); if (d.vat_bp && d.net_minor != null) line(T("pdf.net"), aed(d.net_minor, l)); if (d.vat_bp) line(`${T("f.tax_minor")} ${d.vat_bp / 100}%`, aed(d.tax_minor, l));
  s.y -= 4; line(T("f.total_minor"), aed(d.total_minor, l), true); line(T("pdf.paid"), aed(d.paid_minor, l)); line(T("pdf.balance"), aed(d.total_minor - d.paid_minor, l)); line(T("f.payment_status"), T(`o.${d.status}` as Key));
  if (d.payment) line(T("f.amount_minor"), `${aed(d.payment.amount_minor, l)} · ${T(`o.${d.payment.method}` as Key)}`);
  s.y = 52; s.text([d.business.trn ? d.business.email : T("pdf.not_tax_invoice"), d.vat_bp && d.inclusive ? T("pdf.inclusive") : ""].filter(Boolean).join("  "), 48, 8.5, { color: MUTE });
  return s.doc.save();
}
/** Tabular report: sections of label/value rows. */
export async function reportPdf(l: Lang, title: string, sub: string, sections: { title: string; rows: string[][] }[], env?: Env): Promise<Uint8Array> {
  const s = await sheet(l === "ar", title, env); s.y = 788; s.text(title, 122, 17, { bold: true, color: BLUE }); s.y = 768; s.text(sub, 122, 10, { color: MUTE }); s.y = 734; s.rule(GOLD, 2); s.y = 706;
  for (const sec of sections) {
    s.need(70); s.text(sec.title, 48, 12.5, { bold: true }); s.y -= 20;
    if (!sec.rows.length) { s.text(t(l, "empty.none"), 48, 10, { color: MUTE }); s.y -= 18; }
    for (const [k = "", v = "", x = ""] of sec.rows) { s.need(22); s.text(k, 48, 10); if (x) s.text(x, 200, 10, { end: true, color: MUTE }); s.text(v, 48, 10, { end: true, bold: true }); s.y -= 7; s.rule(); s.y -= 13; }
    s.y -= 14;
  }
  return s.doc.save();
}
