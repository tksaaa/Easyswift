/** Business time is Asia/Dubai: UTC+4 all year, no daylight saving. */
export const TZ_OFFSET = 4 * 3600_000;
export const DAY = 86400_000;
const pad = (n: number) => String(n).padStart(2, "0");
export const dayOf = (ms: number) => new Date(ms + TZ_OFFSET).toISOString().slice(0, 10);
export const timeOf = (ms: number) => new Date(ms + TZ_OFFSET).toISOString().slice(11, 16);
export const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d;
export const dayStart = (d: string) => { if (!isDay(d)) throw new RangeError("invalid day " + d); return Date.parse(d + "T00:00:00Z") - TZ_OFFSET; };
export const at = (d: string, hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return dayStart(d) + ((h ?? 0) * 60 + (m ?? 0)) * 60_000; };
export const addDays = (d: string, n: number) => dayOf(dayStart(d) + n * DAY);
/** Minutes after the start of the Dubai day. As a closing time "00:00" means midnight at the end of the day. */
export const minutesOf = (hhmm: string, closing = false) => { const [h, m] = hhmm.split(":").map(Number), v = (h ?? 0) * 60 + (m ?? 0); return closing && v === 0 ? 1440 : v; };
/** 0 = Sunday */
export const weekday = (d: string) => new Date(d + "T00:00:00Z").getUTCDay();
export const daysBetween = (a: string, b: string) => Math.round((dayStart(b) - dayStart(a)) / DAY);

export const PRESETS = ["today", "yesterday", "last7", "last30", "month", "prev_month", "quarter", "year", "custom"] as const;
export type Preset = (typeof PRESETS)[number];
export interface Range { from: string; to: string }
/** Inclusive day range for a preset, plus the previous period of equal length for comparison. */
export function resolveRange(preset: Preset, now: number, custom?: Range): { range: Range; previous: Range } {
  const t = dayOf(now), [y, m] = t.split("-").map(Number) as [number, number];
  const monthStart = `${y}-${pad(m)}-01`;
  let r: Range;
  switch (preset) {
    case "today": r = { from: t, to: t }; break;
    case "yesterday": r = { from: addDays(t, -1), to: addDays(t, -1) }; break;
    case "last7": r = { from: addDays(t, -6), to: t }; break;
    case "last30": r = { from: addDays(t, -29), to: t }; break;
    case "month": r = { from: monthStart, to: t }; break;
    case "prev_month": { const e = addDays(monthStart, -1); r = { from: e.slice(0, 8) + "01", to: e }; break; }
    case "quarter": r = { from: `${y}-${pad(Math.floor((m - 1) / 3) * 3 + 1)}-01`, to: t }; break;
    case "year": r = { from: `${y}-01-01`, to: t }; break;
    case "custom": if (!custom || !isDay(custom.from) || !isDay(custom.to) || custom.from > custom.to) throw new RangeError("invalid custom range"); r = custom; break;
  }
  const len = daysBetween(r.from, r.to) + 1;
  return { range: r, previous: { from: addDays(r.from, -len), to: addDays(r.from, -1) } };
}
export const rangeMs = (r: Range) => ({ start: dayStart(r.from), end: dayStart(r.to) + DAY });
