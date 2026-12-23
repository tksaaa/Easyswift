/* Segmentation, forecasting, batching and CSV: pure functions shared by API, jobs and tests. */
import { approxTravel, type LatLng } from "./geo";
import { addDays, DAY, daysBetween, weekday } from "./time";

export const SEGMENTS = ["new", "returning", "regular", "vip", "high_value", "inactive", "subscription"] as const;
export type Segment = (typeof SEGMENTS)[number];
export interface CustomerFacts { created_at: number; completed: number; spent_minor: number; last_completed_at: number | null; vip: number; has_subscription: number }
export interface SegmentRules { new_days: number; regular_orders: number; inactive_days: number; high_value_minor: number }
export const DEFAULT_SEGMENT_RULES: SegmentRules = { new_days: 30, regular_orders: 5, inactive_days: 60, high_value_minor: 100_000 };
export function segmentsOf(c: CustomerFacts, now: number, r: SegmentRules = DEFAULT_SEGMENT_RULES): Segment[] {
  const s: Segment[] = [];
  if (c.completed <= 1 && now - c.created_at <= r.new_days * DAY) s.push("new");
  if (c.completed >= 2) s.push("returning");
  if (c.completed >= r.regular_orders) s.push("regular");
  if (c.vip) s.push("vip");
  if (c.spent_minor >= r.high_value_minor) s.push("high_value");
  if (c.last_completed_at != null && now - c.last_completed_at > r.inactive_days * DAY) s.push("inactive");
  if (c.has_subscription) s.push("subscription");
  return s;
}

export interface ForecastPoint { day: string; mean: number; low: number; high: number }
export interface Forecast { ok: boolean; reason?: "insufficient_data"; history_days: number; required_days: number; method: string; points: ForecastPoint[]; backtest_mae: number | null }
export const MIN_HISTORY = 28;
const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a: number[]) => { if (a.length < 2) return 0; const m = avg(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
/** Weekday means over the last 8 weeks, scaled by recent level. The band is ±1.28 sd (about 80%), never narrower than Poisson noise. */
export function forecastDaily(series: { day: string; value: number }[], horizon: number): Forecast {
  const base = { history_days: series.length, required_days: MIN_HISTORY, method: "weekday_mean_level_adjusted" };
  if (series.length < MIN_HISTORY || series.reduce((s, x) => s + x.value, 0) < 20) return { ...base, ok: false, reason: "insufficient_data", points: [], backtest_mae: null };
  const predict = (hist: typeof series, h: number): ForecastPoint[] => {
    const recent = hist.slice(-56), overall = avg(recent.map((x) => x.value)), last14 = avg(hist.slice(-14).map((x) => x.value));
    const level = overall ? Math.min(1.5, Math.max(0.5, 0.5 + 0.5 * (last14 / overall))) : 1;
    const last = hist[hist.length - 1]!.day;
    return Array.from({ length: h }, (_, i) => {
      const day = addDays(last, i + 1), same = recent.filter((x) => weekday(x.day) === weekday(day)).map((x) => x.value);
      const mean = avg(same) * level, spread = 1.28 * Math.max(sd(same), Math.sqrt(mean));
      return { day, mean: Math.round(mean * 10) / 10, low: Math.max(0, Math.round((mean - spread) * 10) / 10), high: Math.round((mean + spread) * 10) / 10 };
    });
  };
  let mae: number | null = null;
  if (series.length >= MIN_HISTORY + 7) { const p = predict(series.slice(0, -7), 7), actual = series.slice(-7); mae = Math.round(avg(p.map((x, i) => Math.abs(x.mean - actual[i]!.value))) * 10) / 10; }
  return { ...base, ok: true, points: predict(series, horizon), backtest_mae: mae };
}
/** Fill missing days with zero so quiet days count. */
export function fillDays(rows: { day: string; value: number }[], from: string, to: string) {
  const m = new Map(rows.map((r) => [r.day, r.value]));
  return Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => { const day = addDays(from, i); return { day, value: m.get(day) ?? 0 }; });
}

export interface BatchOrder extends LatLng { id: string; start: number; end: number }
export interface Batch { ids: string[]; radius_m: number; start: number; end: number }
/** Greedy batching: walk the day in time order and add an order to a batch when it is near its last stop and reachable in time. */
export function batchOrders(orders: BatchOrder[], maxLegM = 9000, maxGapMs = 90 * 60_000, maxSize = 6): Batch[] {
  const batches: BatchOrder[][] = [];
  for (const o of [...orders].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))) {
    let best: { b: BatchOrder[]; d: number } | null = null;
    for (const b of batches) {
      const last = b[b.length - 1]!; if (b.length >= maxSize) continue;
      const t = approxTravel(last, o), gap = o.start - last.end;
      if (t.distance_m <= maxLegM && gap >= t.duration_s * 1000 && gap <= maxGapMs + t.duration_s * 1000 && (!best || t.distance_m < best.d)) best = { b, d: t.distance_m };
    }
    if (best) best.b.push(o); else batches.push([o]);
  }
  return batches.filter((b) => b.length > 1).map((b) => ({ ids: b.map((o) => o.id), start: b[0]!.start, end: b[b.length - 1]!.end, radius_m: Math.max(...b.map((o) => approxTravel(b[0]!, o).distance_m)) }));
}

/** RFC 4180 CSV with quoted fields, CRLF and BOM. */
export function parseCsv(src: string): string[][] {
  const s = src.replace(/^\ufeff/, ""), rows: string[][] = []; let row: string[] = [], f = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"' && f === "") q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(f); f = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else f += c;
  }
  if (q) throw new Error("csv_unclosed_quote");
  row.push(f); if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}
/** Cells that a spreadsheet would run as a formula are neutralised. */
export const csvCell = (v: unknown) => { let s = v == null ? "" : String(v); if (/^[=@\t\r]|^[+-](?![\d.]+$)/.test(s) && !/^\+\d+$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (cols: string[], rows: Record<string, unknown>[]) => "\ufeff" + [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\r\n");
/** "12.50" or "١٢٫٥" AED to 1250 fils; null if it is not a clean amount. */
export function parseAed(s: string): number | null {
  const t = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace("٫", ".").replace(/[,\s٬]|AED|د\.إ/gi, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  const [a, b = ""] = t.split("."); return Number(a) * 100 + Number(b.padEnd(2, "0"));
}
