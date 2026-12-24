import { t, type Key, type Lang } from "@easyswift/shared/i18n";
import { toCsv } from "@easyswift/shared/insight";
import { dayOf, resolveRange, type Range } from "@easyswift/shared/time";
import { all, audit, batch, insert, log, notFound, one, uid, type Ctx, type Row } from "../lib";
import { breakdowns, byArea, kpis, marketing, recommendations, workforce } from "./analytics";
import { businessKpis } from "./capacity";
import { notice } from "./notify";
import { aed, reportPdf } from "./pdf";
import { flagOn } from "./settings";

export type ReportKind = "daily" | "weekly" | "monthly";
export const reportRange = (k: ReportKind, now: number): { range: Range; previous: Range } => (k === "daily" ? resolveRange("today", now) : k === "weekly" ? resolveRange("last7", now) : resolveRange(dayOf(now).endsWith("-01") ? "prev_month" : "month", now));
interface Cell { k: Key | null; label?: [string, string]; v: number | string | null; f: "n" | "aed" | "pct" | "min" | "dec"; prev?: number | null }
interface Section { title: Key; rows: Cell[] }

export async function buildReport(c: Ctx, kind: ReportKind, r: { range: Range; previous: Range }): Promise<{ kind: ReportKind; range: Range; sections: Section[] }> {
  const full = async (x: Range) => ({ ...(await kpis(c, x)), ...(await businessKpis(c, x)) }) as Row, [now, before, zones] = await Promise.all([full(r.range), full(r.previous), byArea(c, "zone", r.range, r.previous)]);
  const row = (k: string, f: Cell["f"]): Cell => ({ k: `k.${k}` as Key, v: now[k] ?? null, f, prev: before[k] ?? null }), label = (x: Row): [string, string] => [x.name_en ?? x.name, x.name_ar ?? x.name];
  const areas: Section = { title: "report.areas", rows: zones.filter((z) => z.orders).slice(0, 8).map((z) => ({ k: null, label: label(z), v: z.revenue_minor ?? z.orders, f: z.revenue_minor === undefined ? "n" : "aed", prev: null })) };
  const s: Section[] = [
    { title: "report.operations", rows: [row("orders", "n"), row("completed", "n"), row("cars_washed", "n"), row("multi_vehicle_visits", "n"), row("rule_exceptions", "n"), row("cancelled", "n"), row("active_teams", "n"), row("on_time_rate", "pct")] },
    { title: "report.money", rows: [row("revenue_minor", "aed"), row("vat_minor", "aed"), row("travel_fee_minor", "aed"), row("collected_minor", "aed"), row("expenses_minor", "aed"), row("net_profit_minor", "aed"), row("outstanding_minor", "aed")] },
    areas, { title: "report.issues", rows: [row("delayed", "n"), row("unassigned", "n"), { k: "k.missing_location", v: (await one(c.env, "SELECT COUNT(*) n FROM orders WHERE lat IS NULL AND status IN ('confirmed','scheduled','assigned')"))!.n, f: "n" }, { k: "k.failed_messages", v: (await one(c.env, "SELECT COUNT(*) n FROM messages WHERE status='failed' AND created_at>=?", c.now - 86400_000))!.n, f: "n" }] }];
  if (kind !== "daily") {
    const [w, b, rec, m] = await Promise.all([workforce(c, r.range), breakdowns(c, r.range), recommendations(c, r.range, r.previous), marketing(c, r.range)]);
    s.push({ title: "report.customers", rows: [row("new_customers", "n"), row("returning_customers", "n"), row("retention_rate", "pct"), row("repeat_rate", "pct"), row("satisfaction", "dec")] }, { title: "report.team", rows: w.teams.slice(0, 8).map((x) => ({ k: null, label: label(x), v: x.completed, f: "n" })) },
      { title: "report.services", rows: b.services.slice(0, 8).map((x: Row) => ({ k: null, label: label(x), v: x.revenue_minor ?? x.orders, f: x.revenue_minor === undefined ? "n" : "aed" })) }, { title: "report.costs", rows: b.expenses.map((x) => ({ k: null, label: label(x), v: x.amount_minor, f: "aed" })) },
      { title: "report.suggestions", rows: rec.slice(0, 8).map((x) => ({ k: null, label: [`${x.name_en}: ${t("en", `rec.${x.reason}` as Key)}`, `${x.name_ar}: ${t("ar", `rec.${x.reason}` as Key)}`], v: "", f: "n" })) });
    if (kind === "monthly") s.push({ title: "report.marketing", rows: m.campaigns.filter((x: Row) => x.bookings).map((x: Row) => ({ k: null, label: [x.name, x.name], v: x.bookings, f: "n" })) });
  }
  return { kind, range: r.range, sections: s.map((x) => ({ ...x, rows: x.rows.filter((y) => y.v !== undefined) })) };
}
export const fmt = (v: Cell["v"], f: Cell["f"], l: Lang) => (v == null ? "—" : typeof v === "string" ? v : f === "aed" ? aed(v, l) : f === "pct" ? `${Math.round(v * 1000) / 10}%` : f === "n" ? String(v) : v.toFixed(1));
const flat = (d: Awaited<ReturnType<typeof buildReport>>, l: Lang) => d.sections.map((s) => ({ title: t(l, s.title), rows: s.rows.map((r) => [r.k ? t(l, r.k) : r.label![l === "en" ? 0 : 1], fmt(r.v, r.f, l), r.prev == null ? "" : `${t(l, "report.previous")} ${fmt(r.prev, r.f, l)}`]) }));
export const toReportCsv = (d: Awaited<ReturnType<typeof buildReport>>, l: Lang) => toCsv([t(l, "report.section"), t(l, "report.item"), t(l, "report.value"), t(l, "report.previous")], flat(d, l).flatMap((s) => s.rows.map(([a, b, p]) => ({ [t(l, "report.section")]: s.title, [t(l, "report.item")]: a, [t(l, "report.value")]: b, [t(l, "report.previous")]: p }))));

export async function generateReport(c: Ctx, kind: ReportKind, l: Lang, o: { definition_id?: string; dedupe?: string } = {}) {
  if (o.dedupe) { const e = await one<{ id: string }>(c.env, "SELECT id FROM generated_reports WHERE dedupe_key=?", o.dedupe); if (e) return e.id; }
  const r = reportRange(kind, c.now), d = await buildReport(c, kind, r), title = t(l, `report.${kind}`), pdf = await reportPdf(l, title, r.range.from === r.range.to ? r.range.from : `${r.range.from} - ${r.range.to}`, flat(d, l), c.env), id = uid("rep"), media = uid("med"), key = `reports/${r.range.to}/${id}.pdf`;
  await c.env.MEDIA.put(key, pdf, { httpMetadata: { contentType: "application/pdf" } });
  await batch(c.env, [insert(c.env, "media_assets", { id: media, r2_key: key, mime: "application/pdf", size: pdf.byteLength, kind: "report", uploaded_by: c.actor.id }), insert(c.env, "generated_reports", { id, created_at: c.now, definition_id: o.definition_id, kind, language: l, period_from: r.range.from, period_to: r.range.to, data: JSON.stringify(d), media_id: media, dedupe_key: o.dedupe }), notice(c, { category: "summary", permission: "reports.read", params: { kind }, link: `/finance/reports`, dedupe: `rep:${id}` }), audit(c, "report.generate", "report", id, { kind })]);
  return id;
}
/** Hourly: anything whose Dubai hour has come and has not been produced for this period yet. */
export async function runSchedules(c: Ctx) {
  if (!(await flagOn(c.env, "scheduled_reports"))) return 0;
  const today = dayOf(c.now), hour = Math.floor(((c.now + 4 * 3600_000) % 86400_000) / 3600_000), dow = new Date(today + "T00:00:00Z").getUTCDay(); let n = 0;
  for (const d of await all(c.env, "SELECT * FROM report_definitions WHERE active=1 AND hour<=?", hour)) {
    if ((d.kind === "weekly" && dow !== 0) || (d.kind === "monthly" && !today.endsWith("-01"))) continue;
    await generateReport(c, d.kind, d.language, { definition_id: d.id, dedupe: `${d.id}:${today}` }); n++;
    // Sending outside the system stays off until the owner turns it on and an email provider exists.
    if (d.recipients && (await flagOn(c.env, "report_delivery"))) log("warn", "report_delivery_not_configured", { definition: d.id });
  }
  return n;
}
export const getReport = async (c: Ctx, id: string) => { const r = await one(c.env, "SELECT * FROM generated_reports WHERE id=?", id); if (!r) throw notFound(); return { ...r, data: JSON.parse(r.data) as Awaited<ReturnType<typeof buildReport>> }; };
