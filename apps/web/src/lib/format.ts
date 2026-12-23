import type { Lang } from "@easyswift/shared/i18n";
type N = number | null | undefined;
export interface Format { money: (minor: N) => string; num: (n: N, digits?: number) => string; pct: (n: N) => string; date: (ms: number | string | null | undefined, style?: "short" | "long" | "month") => string; time: (ms: N) => string; dateTime: (ms: N) => string; ago: (ms: N) => string; mins: (n: N) => string; km: (m: N) => string; compact: (n: number) => string; weekday: (d: number, short?: boolean) => string }
/** Latin digits in both languages: phone numbers, references and invoices use them, so mixed digits would only slow reading. */
export function makeFormat(lang: Lang): Format {
  const L = lang === "ar" ? "ar-AE-u-nu-latn-ca-gregory" : "en-GB", tz = { timeZone: "Asia/Dubai" } as const;
  const n2 = new Intl.NumberFormat(L, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), comp = new Intl.NumberFormat(L, { notation: "compact", maximumFractionDigits: 1 });
  const short = new Intl.DateTimeFormat(L, { ...tz, day: "numeric", month: "short" }), long = new Intl.DateTimeFormat(L, { ...tz, weekday: "short", day: "numeric", month: "short", year: "numeric" }), month = new Intl.DateTimeFormat(L, { ...tz, month: "long", year: "numeric" });
  const time = new Intl.DateTimeFormat(L, { ...tz, hour: "numeric", minute: "2-digit", hour12: true }), rel = new Intl.RelativeTimeFormat(L, { numeric: "auto" });
  const wd = (s: boolean) => new Intl.DateTimeFormat(L, { weekday: s ? "short" : "long", timeZone: "UTC" }), wds = wd(true), wdl = wd(false);
  const D = "—", ms = (v: number | string) => (typeof v === "number" ? v : Date.parse(v.length === 7 ? v + "-01T08:00:00Z" : v + "T08:00:00Z"));
  const f: Format = {
    money: (v) => (v == null ? D : lang === "ar" ? `${n2.format(v / 100)} د.إ` : `AED ${n2.format(v / 100)}`),
    num: (v, d = 0) => (v == null ? D : new Intl.NumberFormat(L, { maximumFractionDigits: d }).format(v)),
    pct: (v) => (v == null ? D : new Intl.NumberFormat(L, { style: "percent", maximumFractionDigits: 1 }).format(v)),
    date: (v, s = "short") => (v == null || v === "" ? D : (s === "long" ? long : s === "month" ? month : short).format(ms(v))),
    time: (v) => (v == null ? D : time.format(v)), dateTime: (v) => (v == null ? D : `${short.format(v)}${lang === "ar" ? "، " : ", "}${time.format(v)}`),
    ago: (v) => { if (v == null) return D; const m = Math.round((v - Date.now()) / 60_000), a = Math.abs(m); return a < 60 ? rel.format(m, "minute") : a < 1440 ? rel.format(Math.round(m / 60), "hour") : a < 43_200 ? rel.format(Math.round(m / 1440), "day") : f.date(v); },
    mins: (v) => { if (v == null) return D; const h = Math.floor(v / 60), m = Math.round(v % 60); return h ? (lang === "ar" ? `${h} س ${m} د` : `${h}h ${m}m`) : lang === "ar" ? `${m} د` : `${m} min`; },
    km: (v) => (v == null ? D : `${new Intl.NumberFormat(L, { maximumFractionDigits: 1 }).format(v / 1000)} ${lang === "ar" ? "كم" : "km"}`),
    compact: (v) => comp.format(v), weekday: (d, s) => (s ? wds : wdl).format(Date.UTC(2026, 0, 4 + d)),
  };
  return f;
}
