import { Banknote, BarChart3, Car, CircleCheckBig, CircleX, ClipboardList, Clock3, HandCoins, Table2, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Row } from "../lib/api";
import { useI18n, type Key } from "../lib/i18n";
import { DataTable } from "./data-table";
import { cn, Empty, IconBtn, Panel } from "./ui";

export interface Series { key: string; label: string; kind?: "bar" | "line" | "band"; color?: number; fmt?: (n: number) => string }
const color = (s: Series, k: number) => `var(--c${s.color ?? k + 1})`;
/** Every chart carries its own numbers as a table, one press away. */
export function ChartPanel({ title, note, table, children, className, actions, empty }: { title: ReactNode; note?: ReactNode; table?: { head: string[]; rows: ReactNode[][] }; children: ReactNode; className?: string; actions?: ReactNode; empty?: boolean }) {
  const i = useI18n(), [t, set] = useState(false);
  return <Panel title={title} note={note} className={className} actions={<>{actions}{table && !empty && <IconBtn small label={i.t(t ? "u.show_chart" : "u.show_table")} aria-pressed={t} onClick={() => set(!t)} icon={t ? <BarChart3 size={16} /> : <Table2 size={16} />} />}</>}>
    {empty ? <Empty title={i.t("u.no_data_period")} /> : t && table ? <div className="-mx-4 max-h-80 overflow-y-auto"><DataTable dense cols={table.head.map((h, k) => ({ key: String(k), label: h, num: k > 0 }))} rows={table.rows.map((r, id) => ({ id, ...Object.fromEntries(r.entries()) }))} /></div> : children}</Panel>;
}
interface TipProps { active?: boolean; payload?: readonly { payload?: Row }[]; series: Series[]; x: (r: Row) => string }
function Tip({ active, payload, series, x }: TipProps) {
  const r = payload?.[0]?.payload; if (!active || !r) return null;
  return <div className="rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink shadow-md"><p className="mb-1 font-semibold">{x(r)}</p>{series.map((s, k) => { const v = r[s.key] as number | number[] | null; return v == null ? null : <p key={s.key} className="flex items-center justify-between gap-4"><span className="flex items-center gap-1.5 text-mute"><i className="size-2.5 rounded-[3px]" style={{ background: color(s, k), opacity: s.kind === "band" ? 0.35 : 1 }} />{s.label}</span><b>{Array.isArray(v) ? v.map((n) => s.fmt?.(n) ?? n).join(" – ") : (s.fmt?.(v) ?? v)}</b></p>; })}</div>;
}
/** Trend over time. One axis only: series with different units belong in separate charts. */
export function Trend({ rows, series, x, axis, height = 240, title, note, className, actions }: { rows: Row[]; series: Series[]; x: (r: Row) => string; axis?: (n: number) => string; height?: number; title: ReactNode; note?: ReactNode; className?: string; actions?: ReactNode }) {
  const i = useI18n(), none = !rows.some((r) => series.some((s) => r[s.key]));
  return <ChartPanel title={title} note={note} className={className} actions={actions} empty={none} table={{ head: [i.t("f.day"), ...series.map((s) => s.label)], rows: rows.map((r) => [x(r), ...series.map((s) => { const v = r[s.key]; return v == null ? "—" : Array.isArray(v) ? v.join(" – ") : (s.fmt?.(v) ?? v); })]) }}>
    {series.length > 1 && <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">{series.map((s, k) => <li key={s.key} className="flex items-center gap-1.5"><i aria-hidden className={cn("w-3 rounded-[3px]", s.kind === "line" ? "h-1" : "h-3")} style={{ background: color(s, k), opacity: s.kind === "band" ? 0.35 : 1 }} />{s.label}</li>)}</ul>}
    <div dir="ltr" style={{ height }} role="img" aria-label={typeof title === "string" ? title : undefined}><ResponsiveContainer width="100%" height="100%"><ComposedChart data={rows} margin={{ top: 6, right: 4, bottom: 0, left: 4 }} barGap={2} accessibilityLayer={false}>
      <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey={x as unknown as string} reversed={i.rtl} tickLine={false} axisLine={{ stroke: "var(--line)" }} tick={{ fill: "var(--mute)", fontSize: 12 }} minTickGap={28} /><YAxis orientation={i.rtl ? "right" : "left"} width={52} tickLine={false} axisLine={false} tick={{ fill: "var(--mute)", fontSize: 12 }} tickFormatter={axis ?? ((n: number) => i.compact(n))} allowDecimals={false} />
      <Tooltip cursor={{ fill: "var(--sunk)", stroke: "var(--mute)", strokeWidth: 1, fillOpacity: 0.6 }} isAnimationActive={false} content={(p) => <Tip active={p.active} payload={p.payload as TipProps["payload"]} series={series} x={x} />} />
      {series.map((s, k) => s.kind === "bar" ? <Bar key={s.key} dataKey={s.key} fill={color(s, k)} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} /> : s.kind === "band" ? <Area key={s.key} dataKey={s.key} stroke="none" fill={color(s, k)} fillOpacity={0.22} isAnimationActive={false} connectNulls={false} /> : <Line key={s.key} dataKey={s.key} stroke={color(s, k)} strokeWidth={2} dot={rows.length < 3 ? { r: 4, fill: color(s, k) } : false} activeDot={{ r: 5, stroke: "var(--panel)", strokeWidth: 2 }} isAnimationActive={false} type="linear" />)}
    </ComposedChart></ResponsiveContainer></div></ChartPanel>;
}
/** Ranked comparison. Plain HTML bars read correctly in both directions and always show their value. */
export function Bars({ title, note, rows, fmt, className, max = 8, actions, onPick }: { title: ReactNode; note?: ReactNode; rows: { id?: string; label: string; value: number; sub?: ReactNode }[]; fmt?: (n: number) => string; className?: string; max?: number; actions?: ReactNode; onPick?: (id: string) => void }) {
  const i = useI18n(), [all, set] = useState(false), f = fmt ?? ((n: number) => i.num(n)), shown = all ? rows : rows.slice(0, max), top = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return <Panel title={title} note={note} className={className} actions={actions}>{rows.some((r) => r.value) ? <ol className="grid gap-3">{shown.map((r, k) => <li key={r.id ?? k}><div className="mb-1 flex items-baseline justify-between gap-3">{onPick && r.id ? <button type="button" className="lnk min-w-0 truncate text-start" onClick={() => onPick(r.id!)}>{r.label}</button> : <span className="min-w-0 truncate" title={r.label}>{r.label}</span>}<span className="shrink-0 font-semibold">{f(r.value)}{r.sub && <span className="ms-2 font-normal text-mute">{r.sub}</span>}</span></div><div className="h-2 rounded-[3px] bg-sunk"><div className="h-full rounded-[3px]" style={{ width: `${Math.max(1, (Math.abs(r.value) / top) * 100)}%`, background: r.value < 0 ? "var(--bad)" : "var(--c1)" }} /></div></li>)}</ol> : <Empty title={i.t("u.no_data_period")} />}
    {rows.length > max && <button type="button" className="lnk mt-3 text-sm font-semibold" onClick={() => set(!all)}>{i.t(all ? "u.show_less" : "u.show_all", { n: rows.length })}</button>}</Panel>;
}
/** One hue, light to dark. The number is printed in the cell, so colour is never the only carrier. */
const shade = (v: number, max: number) => (v ? { background: `rgba(var(--seq), ${0.1 + 0.45 * (v / max)})`, color: "var(--ink)" } : {});
export function HourGrid({ rows, title }: { rows: { weekday: number; hour: number; orders: number }[]; title: string }) {
  const i = useI18n(), max = Math.max(1, ...rows.map((r) => r.orders)), hrs = rows.map((r) => r.hour), a = Math.min(8, ...hrs), b = Math.max(21, ...hrs), hours = Array.from({ length: b - a + 1 }, (_, k) => a + k), get = (d: number, h: number) => rows.find((r) => r.weekday === d && r.hour === h)?.orders ?? 0;
  return <Panel title={title}>{rows.length ? <div className="overflow-x-auto" tabIndex={0} role="group"><table className="w-full border-separate border-spacing-0.5 text-center text-xs"><thead><tr><td />{hours.map((h) => <th key={h} scope="col" className="min-w-7 font-normal text-mute"><Ltr2 h={h} /></th>)}</tr></thead><tbody>{[0, 1, 2, 3, 4, 5, 6].map((d) => <tr key={d}><th scope="row" className="pe-2 text-start font-normal whitespace-nowrap text-mute">{i.weekday(d, true)}</th>{hours.map((h) => { const v = get(d, h); return <td key={h} className="h-7 rounded-[3px] bg-sunk/60" style={shade(v, max)}>{v || ""}</td>; })}</tr>)}</tbody></table></div> : <Empty title={i.t("u.no_data_period")} />}</Panel>;
}
const Ltr2 = ({ h }: { h: number }) => <bdi dir="ltr">{h}:00</bdi>;
export function Cohorts({ rows }: { rows: { cohort: string; month: number; customers: number }[] }) {
  const i = useI18n(), months = [...new Set(rows.map((r) => r.cohort))], width = Math.max(0, ...rows.map((r) => r.month));
  if (!rows.length) return <Empty title={i.t("u.no_data_period")} />;
  return <div className="overflow-x-auto" tabIndex={0} role="group"><table className="w-full border-separate border-spacing-0.5 text-center text-sm"><thead><tr><th scope="col" className="text-start font-normal text-mute">{i.t("c.cohort")}</th><th scope="col" className="font-normal text-mute">{i.t("k.customers")}</th>{Array.from({ length: width }, (_, k) => <th key={k} scope="col" className="font-normal text-mute">{i.t("c.month_n", { n: k + 1 })}</th>)}</tr></thead><tbody>{months.map((m) => { const at = (k: number) => rows.find((r) => r.cohort === m && r.month === k)?.customers ?? 0, base = at(0); return <tr key={m}><th scope="row" className="pe-3 text-start font-normal whitespace-nowrap">{i.date(m, "month")}</th><td>{base}</td>{Array.from({ length: width }, (_, k) => { const v = base ? at(k + 1) / base : 0; return <td key={k} className="h-8 rounded-[3px]" style={shade(v, 1)}>{at(k + 1) ? i.pct(v) : ""}</td>; })}</tr>; })}</tbody></table></div>;
}

/* ── Figures ── */
const ICONS: Record<string, LucideIcon> = { revenue_minor: Banknote, collected_minor: Wallet, net_profit_minor: TrendingUp, outstanding_minor: HandCoins, cars_washed: Car, orders: ClipboardList, completed: CircleCheckBig, cancelled: CircleX, on_time_rate: Clock3 };
export interface Fig { k: string; label?: string; value: string; now?: number | null; before?: number | null; good?: "up" | "down"; hint?: string }
export function Delta({ now, before, good = "up" }: { now?: number | null; before?: number | null; good?: "up" | "down" }) {
  const i = useI18n(); if (now == null || !before) return null; const d = (now - before) / Math.abs(before); if (Math.abs(d) < 0.0005) return <span className="text-sm text-mute">{i.t("u.no_change")}</span>;
  return <span className={cn("text-sm font-semibold", d > 0 === (good === "up") ? "text-good" : "text-bad")}><span aria-hidden>{d > 0 ? "▲" : "▼"}</span> <span className="sr-only">{i.t(d > 0 ? "u.up" : "u.down")}</span>{i.pct(Math.abs(d))}</span>;
}
/** Figures sit in one ruled sheet instead of a wall of separate cards. */
export const Figures = ({ items, big, className }: { items: Fig[]; big?: boolean; className?: string }) => { const i = useI18n(); return <dl className={cn("grid gap-px overflow-hidden rounded-lg border border-line bg-panel", big ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5", className)}>{items.map((f) => { const Icon = big ? ICONS[f.k] : undefined; return <div key={f.k} className={cn("flex min-w-0 flex-col justify-between gap-1 shadow-[0_0_0_1px_var(--line)]", big ? "px-4 py-4 sm:px-5" : "px-4 py-3")} title={f.hint}><dt className="flex items-center gap-2.5 text-sm text-mute">{Icon && <i aria-hidden className="raised hidden size-9 shrink-0 place-items-center rounded-md text-brand-ink sm:grid"><Icon size={18} /></i>}{f.label ?? i.t(`k.${f.k}` as Key)}</dt><dd className="flex flex-wrap items-baseline gap-x-2"><span className={cn("font-semibold", big ? "text-[1.35rem] sm:text-[1.7rem] leading-tight" : "text-lg")}><bdi>{f.value}</bdi></span><Delta now={f.now} before={f.before} good={f.good} /></dd></div>; })}</dl>; };
