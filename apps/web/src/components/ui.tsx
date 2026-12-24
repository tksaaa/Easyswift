import { clsx, type ClassValue } from "clsx";
import { ChevronDown, CircleAlert, CircleCheck, Inbox, LoaderCircle, RefreshCw, X } from "lucide-react";
import { AlertDialog as RA, Dialog as RD, DropdownMenu as RM, Tabs as RT } from "radix-ui";
import { Component, useId, useState, useSyncExternalStore, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Link } from "react-router";
import { twMerge } from "tailwind-merge";
import { STATUS_COLOR, type OrderStatus } from "@easyswift/shared/orders";
import { t as tr } from "@easyswift/shared/i18n";
import type { ApiErr } from "../lib/api";
import { errorText } from "../lib/errors";
import { useI18n, type Key } from "../lib/i18n";
import { dismiss, toasts } from "./toast";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

/* ── Buttons ── */
type Kind = "primary" | "plain" | "quiet" | "danger";
const KIND: Record<Kind, string> = { primary: "bg-brand text-white hover:brightness-110 border-transparent", plain: "bg-panel border-line text-ink hover:bg-sunk", quiet: "border-transparent text-ink hover:bg-sunk", danger: "border-transparent bg-[#b92f2f] text-white hover:brightness-110" };
export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { kind?: Kind; busy?: boolean; small?: boolean; icon?: ReactNode }
export const btn = (kind: Kind = "plain", small = false) => cn("inline-flex items-center justify-center gap-2 rounded-md border font-semibold whitespace-nowrap transition-colors disabled:opacity-55 pointer-coarse:min-h-11", small ? "min-h-8 px-2.5 text-sm" : "min-h-10 px-4", KIND[kind]);
export function Btn({ kind = "plain", busy, small, icon, className, children, ...p }: BtnProps) { return <button type="button" {...p} disabled={p.disabled || busy} className={cn(btn(kind, small), !children && (small ? "w-8 px-0 pointer-coarse:w-11" : "w-10 px-0 pointer-coarse:w-11"), className)}>{busy ? <LoaderCircle size={17} className="animate-spin" aria-hidden /> : icon}{children}</button>; }
export const IconBtn = ({ label, icon, ...p }: BtnProps & { label: string; icon: ReactNode }) => <Btn kind="quiet" {...p} icon={icon} aria-label={label} title={label} />;

/* ── Fields ── */
export function Field({ label, error, hint, required, children, className }: { label: ReactNode; error?: string; hint?: ReactNode; required?: boolean; children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode; className?: string }) {
  const id = useId(); return <div className={cn("grid content-start gap-1", className)}><label htmlFor={id} className="text-sm font-semibold">{label}{required && <span aria-hidden className="text-bad"> *</span>}</label>{children({ id, ...(error ? { "aria-invalid": true as const } : {}), ...(error || hint ? { "aria-describedby": id + "-d" } : {}) })}{(error || hint) && <p id={id + "-d"} className={cn("text-sm", error ? "text-bad" : "text-mute")}>{error || hint}</p>}</div>;
}
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn("field", className)} />;
export const Area = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cn("field", className)} />;
export const Select = ({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <span className="relative block"><select {...p} className={cn("field appearance-none pe-9", className)}>{children}</select><ChevronDown size={16} aria-hidden className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-mute" /></span>;
export function Check({ label, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) { return <label className={cn("flex min-h-9 items-center gap-2.5 pointer-coarse:min-h-11", className)}><input type="checkbox" {...p} className="size-[1.1rem] shrink-0 accent-(--brand)" /><span>{label}</span></label>; }

/* ── Status ── */
export function Status({ s, className }: { s: string; className?: string }) { const i = useI18n(); return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold", className)}><i aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: STATUS_COLOR[s as OrderStatus] ?? "var(--mute)" }} />{i.o(s)}</span>; }
type Tone = "good" | "warn" | "bad" | "mute" | "brand";
const TONE: Record<Tone, string> = { good: "bg-good-tint text-good", warn: "bg-warn-tint text-warn", bad: "bg-bad-tint text-bad", mute: "bg-sunk text-mute", brand: "bg-tint text-brand-ink" };
const TONES: Record<string, Tone> = { paid: "good", partial: "warn", unpaid: "bad", refunded: "mute", ok: "good", done: "good", live: "good", active: "good", approved: "good", verified: "good", inside: "good", sent: "good", delivered: "good", read: "good", resolved: "good", available: "good", error: "bad", failed: "bad", dead: "bad", rejected: "bad", missing: "bad", outside: "bad", critical: "bad", high: "bad", blocked: "bad", warning: "warn", development: "warn", unverified: "warn", pending: "warn", open: "warn", medium: "warn", queued: "warn", maintenance: "warn", submitted: "warn", expired: "warn", processing: "warn" };
export const Tag = ({ v, tone, children }: { v?: string | number | null; tone?: Tone; children?: ReactNode }) => { const i = useI18n(); return <span className={cn("inline-block rounded px-1.5 py-0.5 text-[0.8125rem] leading-5 font-semibold whitespace-nowrap", TONE[tone ?? TONES[String(v)] ?? "mute"])}>{children ?? i.o(v)}</span>; };
export const Ltr = ({ children, className }: { children: ReactNode; className?: string }) => <bdi dir="ltr" className={cn("inline-block", className)}>{children}</bdi>;

/* ── States ── */
export const Skel = ({ className }: { className?: string }) => <div aria-hidden className={cn("h-4 animate-pulse rounded bg-sunk", className)} />;
export const Rows = ({ n = 6 }: { n?: number }) => <div className="grid gap-3 p-4" role="status"><SrOnly k="u.loading" />{Array.from({ length: n }, (_, i) => <Skel key={i} className={i % 3 === 2 ? "w-2/3" : ""} />)}</div>;
export const SrOnly = ({ k }: { k: Key }) => { const i = useI18n(); return <span className="sr-only">{i.t(k)}</span>; };
export const Empty = ({ title, children }: { title?: string; children?: ReactNode }) => { const i = useI18n(); return <div className="grid justify-items-center gap-2 px-6 py-10 text-center text-mute"><Inbox size={26} strokeWidth={1.5} aria-hidden /><p>{title ?? i.t("u.empty")}</p>{children}</div>; };
export const Failed = ({ e, retry }: { e: ApiErr; retry?: () => void }) => { const i = useI18n(); return <div role="alert" className="grid justify-items-center gap-3 px-6 py-10 text-center"><CircleAlert size={26} strokeWidth={1.5} className="text-bad" aria-hidden /><p>{errorText(i, e)}</p>{e.cid && <Ltr className="text-xs text-mute">{e.cid}</Ltr>}{retry && <Btn small icon={<RefreshCw size={15} />} onClick={retry}>{i.t("u.retry")}</Btn>}</div>; };
interface Q<T> { data?: T; error: ApiErr | null; refetch: () => unknown }
/** Loading, failure and success for one request. Data already on screen stays there if a refresh fails. */
export function Load<T>({ q, children, skeleton }: { q: Q<T>; children: (d: T) => ReactNode; skeleton?: ReactNode }) { return q.data !== undefined ? <>{children(q.data)}</> : q.error ? <Failed e={q.error} retry={() => void q.refetch()} /> : <>{skeleton ?? <Rows />}</>; }
export const Note = ({ tone = "brand", children, className }: { tone?: Tone; children: ReactNode; className?: string }) => <div className={cn("note rounded-md px-3.5 py-2.5 text-sm", TONE[tone], className)}>{children}</div>;
export const Boot = () => <div className="grid min-h-dvh place-items-center" role="status"><img src="/brand/logo-180.png" alt="" width={96} height={96} className="animate-pulse rounded-full" /></div>;
export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }; static getDerivedStateFromError() { return { failed: true }; }
  override render() { if (!this.state.failed) return this.props.children; const l = document.documentElement.lang === "en" ? "en" : "ar"; return <div role="alert" className="grid min-h-60 place-content-center justify-items-center gap-4 p-6 text-center"><p>{tr(l, "u.crash")}</p><button className={btn("primary")} onClick={() => location.reload()}>{tr(l, "u.reload")}</button></div>; }
}

/* ── Dialogs ── */
export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const i = useI18n(); return <RD.Root open={open} onOpenChange={(o) => !o && onClose()}><RD.Portal><RD.Overlay className="fixed inset-0 z-40 bg-black/45" /><RD.Content dir={i.rtl ? "rtl" : "ltr"} aria-describedby={undefined} className={cn("fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-xl bg-panel text-ink shadow-xl sm:inset-0 sm:m-auto sm:h-fit sm:w-[min(94vw,34rem)] sm:rounded-xl", wide && "sm:w-[min(96vw,60rem)]")}>
    <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-3"><RD.Title className="text-lg">{title}</RD.Title><RD.Close asChild><IconBtn label={i.t("u.close")} icon={<X size={18} />} /></RD.Close></header>
    <div className="overflow-y-auto p-5">{children}</div>{footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}</RD.Content></RD.Portal></RD.Root>;
}
/** Confirmation that names the consequence. `reason` asks for text that is stored with the action. */
export function Confirm({ open, onClose, title, body, action, danger, reason, busy, onYes }: { open: boolean; onClose: () => void; title: string; body?: ReactNode; action: string; danger?: boolean; reason?: boolean; busy?: boolean; onYes: (reason: string) => void }) {
  const i = useI18n(), [r, set] = useState("");
  return <RA.Root open={open} onOpenChange={(o) => { if (!o) { set(""); onClose(); } }}><RA.Portal><RA.Overlay className="fixed inset-0 z-50 bg-black/45" /><RA.Content dir={i.rtl ? "rtl" : "ltr"} className="fixed inset-x-4 top-1/2 z-50 mx-auto grid max-w-md -translate-y-1/2 gap-4 rounded-xl bg-panel p-5 text-ink shadow-xl">
    <RA.Title className="text-lg">{title}</RA.Title><RA.Description asChild><div className="text-mute">{body}</div></RA.Description>{reason && <Field label={i.t("f.reason")} required>{(p) => <Area {...p} value={r} onChange={(e) => set(e.target.value)} />}</Field>}
    <div className="flex flex-wrap justify-end gap-2"><RA.Cancel asChild><Btn>{i.t("u.cancel")}</Btn></RA.Cancel><Btn kind={danger ? "danger" : "primary"} busy={busy} disabled={reason && r.trim().length < 3} onClick={() => onYes(r.trim())}>{action}</Btn></div></RA.Content></RA.Portal></RA.Root>;
}
export interface MenuItem { label: ReactNode; icon?: ReactNode; to?: string; href?: string; onClick?: () => void; danger?: boolean; hide?: boolean }
export function Menu({ trigger, items, header }: { trigger: ReactNode; items: MenuItem[]; header?: ReactNode }) {
  const i = useI18n(), cls = (d?: boolean) => cn("flex min-h-9 cursor-pointer items-center gap-2.5 rounded px-2.5 outline-none data-highlighted:bg-sunk pointer-coarse:min-h-11", d && "text-bad");
  return <RM.Root dir={i.rtl ? "rtl" : "ltr"}><RM.Trigger asChild>{trigger}</RM.Trigger><RM.Portal><RM.Content align="end" sideOffset={6} className="z-50 min-w-48 rounded-lg border border-line bg-panel p-1.5 text-ink shadow-lg">{header}{items.filter((x) => !x.hide).map((x, k) => x.to ? <RM.Item key={k} asChild><Link to={x.to} className={cls(x.danger)}>{x.icon}{x.label}</Link></RM.Item> : x.href ? <RM.Item key={k} asChild><a href={x.href} target="_blank" rel="noreferrer" className={cls(x.danger)}>{x.icon}{x.label}</a></RM.Item> : <RM.Item key={k} onSelect={x.onClick} className={cls(x.danger)}>{x.icon}{x.label}</RM.Item>)}</RM.Content></RM.Portal></RM.Root>;
}
export function Tabs({ value, onChange, items, children }: { value: string; onChange: (v: string) => void; items: [string, ReactNode][]; children?: ReactNode }) {
  const i = useI18n(); return <RT.Root value={value} onValueChange={onChange} dir={i.rtl ? "rtl" : "ltr"}><RT.List className="mb-4 flex gap-1 overflow-x-auto border-b border-line">{items.map(([k, l]) => <RT.Trigger key={k} value={k} className="-mb-px min-h-10 border-b-2 border-transparent px-3 whitespace-nowrap text-mute hover:text-ink data-[state=active]:border-brand data-[state=active]:font-semibold data-[state=active]:text-ink">{l}</RT.Trigger>)}</RT.List><RT.Content value={value} className="outline-none">{children}</RT.Content></RT.Root>;
}
export function Segmented<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, ReactNode, string?][]; label: string }) { return <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-md border border-line bg-panel p-0.5">{items.map(([k, l, title]) => <button key={k} type="button" title={title} aria-label={title} aria-pressed={value === k} onClick={() => onChange(k)} className={cn("inline-flex min-h-8 items-center gap-1.5 rounded px-2.5 text-sm font-semibold whitespace-nowrap pointer-coarse:min-h-10", value === k ? "bg-tint text-brand-ink" : "text-mute hover:text-ink")}>{l}</button>)}</div>; }

/* ── Page frame ── */
export function Page({ title, crumbs = [], actions, children, intro }: { title: ReactNode; crumbs?: [string, string?][]; actions?: ReactNode; children: ReactNode; intro?: ReactNode }) {
  const i = useI18n(), trail = crumbs.filter(([, to]) => to); return <div className="mx-auto w-full max-w-[1500px] px-4 pt-4 pb-12 sm:px-6"><header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div className="min-w-0">
    {trail.length > 0 && <nav aria-label={i.t("u.breadcrumbs")} className="mb-0.5 text-sm text-mute"><ol className="flex flex-wrap gap-1.5">{trail.map(([l, to], k) => <li key={k} className="flex gap-1.5"><Link className="hover:underline" to={to!}>{l}</Link><span aria-hidden>/</span></li>)}</ol></nav>}
    <h1 className="text-[1.6rem] leading-tight">{title}</h1>{intro && <p className="mt-1 max-w-[75ch] text-mute">{intro}</p>}</div>{actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}</header>{children}</div>;
}
export const Panel = ({ title, actions, children, className, flush, note }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean; note?: ReactNode }) => <section className={cn("panel min-w-0", className)}>{(title || actions) && <header className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-4 pt-2"><div><h2 className="text-base">{title}</h2>{note && <p className="text-sm text-mute">{note}</p>}</div><div className="flex flex-wrap items-center gap-2">{actions}</div></header>}<div className={flush ? "" : "p-4"}>{children}</div></section>;
export const Dl = ({ rows, className }: { rows: (false | null | undefined | [ReactNode, ReactNode])[]; className?: string }) => <dl className={cn("grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-2", className)}>{rows.filter((r): r is [ReactNode, ReactNode] => !!r).map(([a, b], i) => <div key={i} className="contents"><dt className="text-mute">{a}</dt><dd className="min-w-0 break-words">{b ?? "—"}</dd></div>)}</dl>;

export function Toaster() {
  const l = useSyncExternalStore(toasts.subscribe, toasts.get), i = useI18n();
  return <div role="region" aria-live="polite" aria-label={i.t("u.messages")} className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] grid justify-items-center gap-2 sm:justify-items-end">{l.map((x) => <div key={x.id} role={x.tone === "bad" ? "alert" : "status"} className="pointer-events-auto flex max-w-md items-start gap-3 rounded-lg bg-[#172f59] px-4 py-3 text-white shadow-lg">{x.tone === "bad" ? <CircleAlert size={19} className="mt-0.5 shrink-0 text-[#ffb4ae]" aria-hidden /> : <CircleCheck size={19} className="mt-0.5 shrink-0 text-gold" aria-hidden />}<p>{x.text}</p><button type="button" aria-label={i.t("u.close")} onClick={() => dismiss(x.id)} className="mt-0.5 opacity-80 hover:opacity-100"><X size={17} /></button></div>)}</div>;
}
