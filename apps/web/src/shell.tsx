import { Command } from "cmdk";
import { Bell, ExternalLink, Languages, LayoutGrid, LogOut, Menu as MenuIcon, Plus, Search, UserRound, X } from "lucide-react";
import { Dialog as RD, Popover as RP } from "radix-ui";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import type { Permission } from "@easyswift/shared/access";
import { api, useAction, useApi, type Row } from "./lib/api";
import { useDebounced, useMedia, useOnline } from "./lib/hooks";
import { ThemeMenu } from "./components/theme";
import { useI18n, type Key } from "./lib/i18n";
import { MAIN, NAV, type NavGroup, type NavItem } from "./lib/nav";
import { useCan, useSession } from "./lib/session";
import { Btn, cn, Empty, IconBtn, Load, Ltr, Menu, Note, Page, Status } from "./components/ui";
import { OrderForm } from "./components/order-form";

export function useNav() { const s = useSession(), can = useCan(); return NAV.map((g) => ({ ...g, items: g.items.filter((x) => (x.perm === null || can(x.perm)) && (!x.flag || s.flags[x.flag])) })).filter((g) => g.items.length); }
interface MainNav { k: Key; icon: NavItem["icon"]; tabs: NavItem[] }
/** The short menu for this person, and which entry the open page belongs to. */
export function useMain(): { main: MainNav[]; current?: MainNav; rest: NavGroup[] } {
  const nav = useNav(), owner = useSession().user.roles.includes("owner"), { pathname } = useLocation(), all = nav.flatMap((g) => g.items);
  const main = MAIN.filter((m) => !(m.staff && owner)).map((m) => ({ k: m.k, icon: m.icon, tabs: m.tabs.flatMap((to) => all.find((x) => x.to === to) ?? []) })).filter((m) => m.tabs.length), used = new Set(main.flatMap((m) => m.tabs.map((x) => x.to)));
  // the closest page wins, so the calendar is not mistaken for the order list it sits under
  const near = all.filter((x) => pathname === x.to || pathname.startsWith(x.to + "/")).sort((x, y) => y.to.length - x.to.length)[0];
  return { main, current: near && main.find((m) => m.tabs.includes(near)), rest: nav.map((g) => ({ ...g, items: g.items.filter((x) => !used.has(x.to)) })).filter((g) => g.items.length) };
}
function Side({ onGo }: { onGo?: () => void }) {
  const i = useI18n(), { main, current, rest } = useMain(), { pathname } = useLocation(), more = !current && pathname !== "/account" && pathname !== "/notifications";
  const row = (to: string, k: Key, Icon: NavItem["icon"], on: boolean) => <li key={to}><Link to={to} onClick={onGo} aria-current={on ? "page" : undefined} className="side-link"><i aria-hidden><Icon size={18} /></i>{i.t(k)}</Link></li>;
  return <nav aria-label={i.t("u.main_menu")} className="flex flex-1 flex-col overflow-y-auto px-3 pt-3 pb-4"><ul className="grid gap-1.5">{main.map((m) => row(m.tabs[0]!.to, m.k, m.icon, m === current))}</ul>{rest.length > 0 && <ul className="mt-auto border-t border-white/15 pt-3">{row("/more", "nav.more", LayoutGrid, more)}</ul>}</nav>;
}
/** Pages that belong together, one press apart. */
function SectionTabs() {
  const i = useI18n(), { current } = useMain(), { pathname } = useLocation(), tabs = current?.tabs ?? [];
  if (tabs.length < 2 || !tabs.some((x) => x.to === pathname)) return null;
  return <nav aria-label={i.t(current!.k)} className="no-print mx-auto flex w-full max-w-[1500px] gap-1.5 overflow-x-auto px-4 pt-4 sm:px-6">{tabs.map((x) => { const on = x.to === pathname; return <Link key={x.to} to={x.to} aria-current={on ? "page" : undefined} className={cn("inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap pointer-coarse:min-h-11", on ? "solid" : "text-mute hover:bg-sunk hover:text-ink")}>{i.t(x.k)}</Link>; })}</nav>;
}
/** The four main places and a new booking, within reach of the thumb. */
function Dock({ onNew }: { onNew?: () => void }) {
  const i = useI18n(), { main, current } = useMain(), links = main.slice(0, 4).map((m) => { const Icon = m.icon; return <li key={m.k}><Link to={m.tabs[0]!.to} aria-current={m === current ? "page" : undefined}><Icon size={20} aria-hidden />{i.t(m.k)}</Link></li>; });
  return <nav aria-label={i.t("u.dock")} className="dock side no-print"><ul className={onNew ? undefined : "is-plain"}>{links.slice(0, 2)}{onNew && <li><button type="button" className="press" aria-label={i.t("u.new_order")} onClick={onNew}><Plus size={24} aria-hidden /></button></li>}{links.slice(2)}</ul></nav>;
}
/** Everything that is not in the short menu, in one place. */
export function More() {
  const i = useI18n(), { rest } = useMain();
  return <Page title={i.t("nav.more")} intro={i.t("office.more_intro")}><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{rest.map((g) => { const Icon = g.icon; return <section key={g.k} className="panel p-4"><h2 className="mb-2 flex items-center gap-2.5 text-base"><Icon size={18} aria-hidden className="text-brand-ink" />{i.t(g.k)}</h2><ul>{g.items.map((x) => <li key={x.to}><Link to={x.to} className="-mx-2 flex min-h-9 items-center rounded-md px-2 text-mute hover:bg-sunk hover:text-ink pointer-coarse:min-h-11">{i.t(x.k)}</Link></li>)}</ul></section>; })}</div></Page>;
}
const Brand = () => { const i = useI18n(); return <div className="flex h-23 shrink-0 items-center gap-3 px-5"><img src={i.rtl ? "/brand/logo-180.png" : "/api/public/brand/logo-en.png"} alt={i.t("brand")} width={52} height={52} className="rounded-full shadow-[0_8px_16px_-6px_rgb(0_0_0/0.6)] ring-2 ring-white/30" /><span className="leading-tight font-semibold text-white">{i.t("brand")}<span className="block text-sm font-normal text-white/75">{i.t("u.office")}</span></span></div>; };

export function Shell({ children }: { children: ReactNode }) {
  const i = useI18n(), s = useSession(), dev = !["production", "staging"].includes(s.environment), can = useCan(), wide = useMedia("(min-width: 1024px)"), [drawer, setDrawer] = useState(false), [find, setFind] = useState(false), [add, setAdd] = useState(false), online = useOnline(), nav = useNavigate(), { pathname } = useLocation();
  const out = useAction(() => api.post("/auth/logout"), { done: () => location.assign("/app") });
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setFind((x) => !x); } }; addEventListener("keydown", h); return () => removeEventListener("keydown", h); }, []);
  useEffect(() => { document.getElementById("main")?.scrollTo?.(0, 0); scrollTo(0, 0); }, [pathname]);
  return <div className="flex min-h-dvh" style={{ "--top": dev ? "5.75rem" : "4rem" } as CSSProperties}><a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-panel focus:px-4 focus:py-2">{i.t("u.skip")}</a>
    {wide && <aside className="no-print side sticky top-3 my-3 ms-3 flex h-[calc(100dvh-1.5rem)] w-61 shrink-0 flex-col overflow-hidden rounded-[1.6rem]"><Brand /><Side /></aside>}
    {!wide && <RD.Root open={drawer} onOpenChange={setDrawer}><RD.Portal><RD.Overlay className="fixed inset-0 z-40 bg-black/45" /><RD.Content dir={i.rtl ? "rtl" : "ltr"} aria-describedby={undefined} className="fixed inset-y-0 start-0 z-50 flex side w-[min(19rem,86vw)] flex-col rounded-e-[1.6rem]"><RD.Title className="sr-only">{i.t("u.main_menu")}</RD.Title><div className="flex items-center justify-between"><Brand /><RD.Close aria-label={i.t("u.close")} className="me-3 grid size-11 place-items-center text-white"><X size={20} /></RD.Close></div><Side onGo={() => setDrawer(false)} /></RD.Content></RD.Portal></RD.Root>}
    <div className="flex min-w-0 flex-1 flex-col"><header className="no-print sticky top-0 bar z-30 flex h-16 items-center gap-1 px-2 sm:gap-2 sm:px-6">
      {!wide && <IconBtn label={i.t("u.main_menu")} icon={<MenuIcon size={20} />} onClick={() => setDrawer(true)} />}
      <button type="button" onClick={() => setFind(true)} className="me-auto flex min-h-10 min-w-10 items-center gap-2 rounded-xl border border-line bg-panel px-3 text-mute shadow-[inset_0_2px_3px_rgba(var(--cast),0.06)] hover:text-ink pointer-coarse:min-h-11 sm:w-80"><Search size={16} aria-hidden /><span className="sr-only flex-1 text-start sm:not-sr-only">{i.t("u.search_all")}</span><kbd aria-hidden className="hidden rounded border border-line px-1.5 text-xs sm:inline" dir="ltr">Ctrl K</kbd></button>
      {wide && can("orders.write") && <Btn className="rounded-xl" kind="primary" icon={<Plus size={17} />} onClick={() => setAdd(true)} >{i.t("u.new_order")}</Btn>}
      <Bellbox /><ThemeMenu />
      <Menu trigger={<button type="button" aria-label={i.t("u.account")} className="raised press grid size-9 place-items-center rounded-full font-semibold text-brand-ink pointer-coarse:size-11">{s.user.name.trim()[0]}</button>} header={<div className="border-b border-line px-2.5 pt-1 pb-2"><p className="font-semibold">{s.user.name}</p><Ltr className="text-sm text-mute">{s.user.email}</Ltr></div>}
        items={[{ label: i.t("u.account"), icon: <UserRound size={16} />, to: "/account" }, { label: i.lang === "ar" ? "English" : "العربية", icon: <Languages size={16} />, onClick: () => i.setLang(i.lang === "ar" ? "en" : "ar") }, { label: i.t("u.open_team"), icon: <ExternalLink size={16} />, href: "/team", hide: !s.user.employee_id }, { label: i.t("u.sign_out"), icon: <LogOut size={16} />, onClick: () => out.run() }]} />
    </header>{!online && <Note tone="warn" className="rounded-none text-center">{i.t("u.offline_banner")}</Note>}{dev && <p className="no-print bg-warn-tint h-7 truncate px-4 text-center text-sm leading-7 text-warn">{i.t("u.dev_banner")}</p>}<main id="main" tabIndex={-1} className={cn("flex-1 outline-none", !wide && "pb-20")}><SectionTabs />{children}</main></div>{!wide && <Dock onNew={can("orders.write") ? () => setAdd(true) : undefined} />}
    <Palette open={find} onClose={() => setFind(false)} onNew={() => setAdd(true)} />{add && <OrderForm onClose={() => setAdd(false)} onSaved={(id) => nav(`/orders/${id}`)} />}</div>;
}
function Palette({ open, onClose, onNew }: { open: boolean; onClose: () => void; onNew: () => void }) {
  const i = useI18n(), nav = useNav(), go = useNavigate(), can = useCan(), [q, set] = useState(""), d = useDebounced(q.trim(), 200), r = useApi<{ orders: Row[]; customers: Row[]; invoices: Row[] }>(open && d.length > 1 ? "/search" : null, { q: d });
  const to = (p: string) => { go(p); set(""); onClose(); }, low = q.trim().toLowerCase(), pages = nav.flatMap((g) => g.items.map((x) => ({ x, g: i.t(g.k), l: i.t(x.k) }))).filter((y) => !low || `${y.g} ${y.l} ${y.x.to}`.toLowerCase().includes(low));
  const row = "flex min-h-10 cursor-pointer items-center gap-3 rounded px-3 data-[selected=true]:bg-sunk", head = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-sm [&_[cmdk-group-heading]]:text-mute";
  return <RD.Root open={open} onOpenChange={(o) => { if (!o) { set(""); onClose(); } }}><RD.Portal><RD.Overlay className="fixed inset-0 z-40 bg-black/45" /><RD.Content dir={i.rtl ? "rtl" : "ltr"} aria-describedby={undefined} className="fixed inset-x-3 top-[10vh] z-50 mx-auto max-w-xl overflow-hidden rounded-xl border border-line bg-panel text-ink shadow-2xl"><RD.Title className="sr-only">{i.t("u.search_all")}</RD.Title><Command shouldFilter={false} label={i.t("u.search_all")}><Command.Input autoFocus value={q} onValueChange={set} placeholder={i.t("u.search_hint")} className="min-h-13 w-full border-b border-line bg-transparent px-4 text-base outline-none" /><Command.List className="max-h-[60vh] overflow-y-auto p-2"><Command.Empty className="p-6 text-center text-mute">{r.isFetching ? i.t("u.loading") : i.t("u.no_match")}</Command.Empty>
    {!!r.data?.orders.length && <Command.Group className={head} heading={i.t("nav.orders")}>{r.data.orders.map((o) => <Command.Item key={o.id} value={o.id} className={row} onSelect={() => to(`/orders/${o.id}`)}><Ltr className="font-semibold">{o.label}</Ltr><span className="flex-1 truncate">{o.hint}</span><Status s={o.status} /></Command.Item>)}</Command.Group>}
    {!!r.data?.customers.length && <Command.Group className={head} heading={i.t("nav.customers")}>{r.data.customers.map((o) => <Command.Item key={o.id} value={o.id} className={row} onSelect={() => to(`/customers/${o.id}`)}><span className="flex-1 truncate">{o.label}</span><Ltr className="text-mute">{o.hint}</Ltr></Command.Item>)}</Command.Group>}
    {!!r.data?.invoices.length && <Command.Group className={head} heading={i.t("nav.invoices")}>{r.data.invoices.map((o) => <Command.Item key={o.id} value={o.id} className={row} onSelect={() => { open_(`/api/files/${o.id}`); onClose(); }}><Ltr>{o.label}</Ltr></Command.Item>)}</Command.Group>}
    {can("orders.write") && !low && <Command.Group className={head} heading={i.t("u.actions")}><Command.Item value="new" className={row} onSelect={() => { onClose(); onNew(); }}><Plus size={16} aria-hidden />{i.t("u.new_order")}</Command.Item></Command.Group>}
    {!!pages.length && <Command.Group className={head} heading={i.t("u.go_to")}>{pages.slice(0, low ? 12 : 60).map(({ x, g, l }) => { const Icon = x.icon; return <Command.Item key={x.to} value={x.to} className={row} onSelect={() => to(x.to)}><Icon size={16} aria-hidden className="text-mute" /><span className="flex-1">{l}</span><span className="text-sm text-mute">{g}</span></Command.Item>; })}</Command.Group>}
  </Command.List></Command></RD.Content></RD.Portal></RD.Root>;
}
const open_ = (u: string) => window.open(u, "_blank", "noopener");
export function noteText(i: ReturnType<typeof useI18n>, n: Row) { const p = n.params as Row, k = `n.${["incident", "message_failed", "wa_unlinked", "wa_ready", "ai_approval", "ai_budget"].includes(p.kind) ? p.kind : n.category === "security" && p.kind ? "security" : n.category}` as Key; return i.t(k, { ...p, item: p[`item_${i.lang}`] ?? p.item ?? "", ref: p.ref ?? "" }); }
export function NoteRow({ n, onGo }: { n: Row; onGo?: () => void }) {
  const i = useI18n(), go = useNavigate(), read = useAction(() => api.post("/notifications/read", { id: n.id }), { quiet: true });
  return <button type="button" onClick={() => { if (!n.read) read.run(); if (n.link) { if (String(n.link).startsWith("/team")) location.assign(n.link); else go(n.link); onGo?.(); } }} className="flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-sunk/70"><i aria-hidden className={cn("mt-2 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : n.severity === "critical" ? "bg-bad" : n.severity === "warning" ? "bg-gold" : "bg-brand")} /><span className="min-w-0 flex-1"><span className={cn("block", !n.read && "font-semibold")}>{noteText(i, n)}</span><span className="text-sm text-mute">{i.t(`nc.${n.category}` as Key)} · {i.ago(n.at)}</span></span></button>;
}
function Bellbox() {
  const i = useI18n(), [open, set] = useState(false), q = useApi<{ rows: Row[]; unread: number }>("/notifications", { limit: 12 }, { refetchInterval: 30_000 }), all = useAction(() => api.post("/notifications/read", { id: null })), go = useNavigate(), n = q.data?.unread ?? 0;
  return <RP.Root open={open} onOpenChange={set}><RP.Trigger asChild><button type="button" aria-label={n ? i.t("u.unread_n", { n }) : i.t("nav.notifications")} className="relative grid size-10 place-items-center rounded-md hover:bg-sunk pointer-coarse:size-11"><Bell size={18} aria-hidden />{n > 0 && <span aria-hidden className="absolute end-0.5 top-0.5 min-w-4.5 rounded-full bg-[#b92f2f] px-1 text-center text-[0.7rem] leading-4.5 font-bold text-white">{n > 99 ? "99+" : n}</span>}</button></RP.Trigger><RP.Portal><RP.Content align="end" sideOffset={8} dir={i.rtl ? "rtl" : "ltr"} className="z-50 w-[min(24rem,94vw)] overflow-hidden rounded-xl border border-line bg-panel text-ink shadow-xl"><header className="flex items-center justify-between border-b border-line px-4 py-2"><b>{i.t("nav.notifications")}</b>{n > 0 && <Btn small kind="quiet" busy={all.busy} onClick={() => all.run()}>{i.t("u.read_all")}</Btn>}</header><div className="max-h-[60vh] divide-y divide-line overflow-y-auto"><Load q={q}>{(d) => d.rows.length ? <>{d.rows.map((x) => <NoteRow key={x.id} n={x} onGo={() => set(false)} />)}</> : <Empty title={i.t("u.no_notifications")} />}</Load></div><button type="button" className="lnk w-full border-t border-line py-2.5 font-semibold" onClick={() => { go("/notifications"); set(false); }}>{i.t("u.see_all")}</button></RP.Content></RP.Portal></RP.Root>;
}
export type { Permission };
