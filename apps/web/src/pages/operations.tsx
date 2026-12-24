import { CircleAlert, Columns3, Flame, Map as MapIcon, Maximize2, Minimize2, Search, SlidersHorizontal } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { STAGE_COLOR, STAGES, type Issue, type Stage } from "@easyswift/shared/stages";
import { api, useAction, useApi, type Row } from "../lib/api";
import { useDebounced, useMedia, useParams2 } from "../lib/hooks";
import { useI18n, type Key } from "../lib/i18n";
import { useLive, type LiveState } from "../lib/live";
import { useCan } from "../lib/session";
import { BookingPanel, Card, owed, PayDialog, Question, serviceText, StageTag, timeText, tipLines } from "../components/booking";
import { Pick } from "../components/form";
import { LazyMap } from "../components/lazy-map";
import { useGeo } from "../components/place";
import { Sel } from "../components/resource";
import { toast } from "../components/toast";
import { Btn, cn, Empty, IconBtn, Input, Load, Ltr, Modal, Note, Segmented, Skel, Tabs, Tag } from "../components/ui";

interface BoardData { rows: Row[]; more: boolean; later: number; summary: Record<Stage | "cars_today" | "exceptions" | "issues", number> & { revenue_minor: number | null } }
const EXTRA = ["stage", "team", "employee", "zone", "district", "area"] as const;

/** The daily workspace: one map and one board showing the same bookings. */
export function Operations() {
  const i = useI18n(), [p, set] = useParams2(), tab = p.tab === "board" ? "board" : "map", [q, setQ] = useState(p.q ?? ""), dq = useDebounced(q), live = useLive(), past = !!(p.from || p.to), used = EXTRA.filter((k) => p[k]).length;
  const [more, setMore] = useState(used > 0), [open, setOpen] = useState<string | null>(null), [pay, setPay] = useState<Row | null>(null), [review, setReview] = useState(false);
  const d = useApi<BoardData>("/ops/board", { ...Object.fromEntries(EXTRA.map((k) => [k, p[k]])), from: p.from, to: p.to, q: dq }, { refetchInterval: live.state === "live" ? 60_000 : 10_000, placeholderData: (x) => x }), s = d.data?.summary, waiting = s ? s.exceptions + s.issues : 0;
  const totals: [string, ReactNode, ReactNode][] = [...STAGES.map((x): [string, ReactNode, ReactNode] => [x, <StageTag key={x} s={x} />, s && i.num(s[x])]), ["cars", i.t("ops.cars_today"), s && i.num(s.cars_today)], ...(s?.revenue_minor === null ? [] : [["money", i.t("ops.revenue_today"), s && i.money(s.revenue_minor)] as [string, ReactNode, ReactNode]])];
  return <div className="mx-auto grid w-full max-w-[1700px] grid-cols-1 gap-3 px-3 pt-3 pb-6 sm:px-5">
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2"><h1 className="text-[1.5rem] leading-tight">{i.t("nav.ops")}</h1><LiveMark state={live.state} delay={live.delay} />
      <Btn small className="ms-auto" icon={<CircleAlert size={16} className={waiting ? "text-warn" : ""} />} onClick={() => setReview(true)}>{waiting ? i.t("ops.review_n", { n: waiting }) : i.t("ops.review")}</Btn></header>
    <dl className="flex flex-wrap overflow-hidden rounded-xl border border-line bg-panel" aria-busy={!s}>{totals.map(([k, label, v]) => <div key={k} data-total={k} className="flex min-w-[30%] flex-1 flex-col-reverse justify-end gap-0.5 px-4 py-2.5 sm:min-w-0"><dt className="text-sm text-mute">{label}</dt><dd className="text-xl leading-tight font-semibold">{v ?? <Skel className="h-6 w-10" />}</dd></div>)}</dl>
    <div className="flex flex-wrap items-center gap-2"><label className="relative min-w-48 flex-1 sm:max-w-80"><Search size={16} aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-mute" /><Input type="search" className="ps-9" aria-label={i.t("ops.search")} placeholder={i.t("ops.search")} value={q} onChange={(e) => { setQ(e.target.value); set({ q: e.target.value }); }} /></label><Btn aria-expanded={more} icon={<SlidersHorizontal size={16} />} onClick={() => setMore(!more)}>{i.t("ops.filters")}{used + Number(past) ? ` (${used + Number(past)})` : ""}</Btn>{(used > 0 || past) && <Btn kind="quiet" onClick={() => set({ ...Object.fromEntries(EXTRA.map((k) => [k, null])), from: null, to: null })}>{i.t("u.clear")}</Btn>}</div>
    {more && <Filters p={p} set={set} />}
    {!!d.data?.more && <Note tone="warn">{i.t("ops.too_many")}</Note>}
    <Tabs value={tab} onChange={(v) => { setOpen(null); set({ tab: v === "board" ? "board" : null }); }} items={[["map", <span key="m" className="inline-flex items-center gap-2"><MapIcon size={17} aria-hidden />{i.t("ops.map")}</span>], ["board", <span key="b" className="inline-flex items-center gap-2"><Columns3 size={17} aria-hidden />{i.t("ops.board")}</span>]]}>
      <Load q={d} skeleton={<Skel className="h-[60dvh] rounded-xl" />}>{(b) => tab === "map" ? <OpsMap rows={b.rows} open={open} setOpen={setOpen} onPay={setPay} /> : <StageBoard rows={b.rows} stage={p.stage} onOpen={setOpen} onPay={setPay} />}</Load></Tabs>
    {!!d.data?.later && <Link className="lnk justify-self-start text-sm" to="/orders/calendar">{i.t("ops.later", { n: d.data.later })}</Link>}
    {tab === "board" && open && <Modal open onClose={() => setOpen(null)} title={i.t("ops.view")}><div className="-m-5"><BookingPanel id={open} onPay={setPay} /></div></Modal>}
    {review && <Review rows={d.data?.rows ?? []} onClose={() => setReview(false)} onOpen={(id) => { setReview(false); setOpen(id); }} onPay={setPay} />}
    {pay && <PayDialog o={pay} onClose={() => setPay(null)} />}
  </div>;
}
const LIVE: Record<LiveState, [Key, string]> = { live: ["ops.live", "bg-good"], connecting: ["ops.connecting", "bg-warn"], offline: ["ops.offline", "bg-bad"] };
const LiveMark = ({ state, delay }: { state: LiveState; delay: number | null }) => { const i = useI18n(); return <p role="status" data-live={state} data-delay={delay ?? ""} className="flex items-center gap-2 text-sm text-mute"><i aria-hidden className={cn("size-2 rounded-full", LIVE[state][1])} />{i.t(LIVE[state][0])}</p>; };
function Filters({ p, set }: { p: Record<string, string>; set: (x: Record<string, string | null>) => void }) {
  const i = useI18n(), can = useCan();
  return <div className="panel grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 xl:grid-cols-8"><Sel l={i.t("ops.stage")} v={p.stage} on={(stage) => set({ stage })} o={[...STAGES, "cancelled" as const].map((x): [string, string] => [x, i.t(`ops.${x}`)])} />
    {can("workforce.read") && <><Pick name="employees" value={p.employee} onChange={(employee) => set({ employee })} placeholder={i.t("f.employee_id")} aria-label={i.t("f.employee_id")} /><Pick name="teams" value={p.team} onChange={(team) => set({ team })} placeholder={i.t("f.team_id")} aria-label={i.t("f.team_id")} /></>}
    {can("geo.read") && <Pick name="districts" value={p.district} onChange={(district) => set({ district })} placeholder={i.t("f.district_id")} aria-label={i.t("f.district_id")} />}<Pick name="zones" value={p.zone} onChange={(zone) => set({ zone })} placeholder={i.t("f.zone_id")} aria-label={i.t("f.zone_id")} />
    <Sel l={i.t("f.area_status")} v={p.area} on={(area) => set({ area })} o={[["inside", i.t("ord.area_inside")], ["outside", i.o("outside_rule")], ["review", i.o("review")], ["out_of_coverage", i.o("out_of_coverage")]]} />
    <Input type="date" aria-label={i.t("f.date_from")} title={i.t("f.date_from")} value={p.from ?? ""} max={p.to} onChange={(e) => set({ from: e.target.value })} /><Input type="date" aria-label={i.t("f.date_to")} title={i.t("f.date_to")} value={p.to ?? ""} min={p.from} onChange={(e) => set({ to: e.target.value })} /></div>;
}

/* ── Live map ── */
type Heat = "off" | "demand" | "revenue";
function OpsMap({ rows, open, setOpen, onPay }: { rows: Row[]; open: string | null; setOpen: (id: string | null) => void; onPay: (o: Row) => void }) {
  const i = useI18n(), can = useCan(), geo = useGeo(), wide = useMedia("(min-width: 1024px)"), [heat, setHeat] = useState<Heat>("off"), [full, setFull] = useState(false), [same, setSame] = useState<string[]>([]), [zones, setZones] = useState(true);
  const placed = useMemo(() => { const l = rows.filter((o) => o.lat != null), net = (o: Row) => Math.max(0, o.paid_minor - o.refunded_minor), top = Math.max(1, ...l.map(net)); return l.map((o): Row => ({ ...o, flag: o.issues.length > 0 || o.exceptions.length > 0, weight: heat === "revenue" ? net(o) / top : 1 })); }, [rows, heat]), missing = rows.length - placed.length, by = useMemo(() => new Map(rows.map((o) => [o.id as string, o])), [rows]);
  const choose = (ids: string[]) => { setSame(ids.length > 1 ? ids : []); setOpen(ids.length === 1 ? ids[0]! : null); };
  const side = open ? <BookingPanel key={open} id={open} onClose={wide ? () => setOpen(null) : undefined} onPay={onPay} /> : same.length > 1 ? <div className="grid gap-2 p-3"><div className="flex items-center justify-between"><h2 className="text-base">{i.t("ops.same_place", { n: same.length })}</h2><Btn small kind="quiet" onClick={() => setSame([])}>{i.t("u.close")}</Btn></div>{same.flatMap((id) => (by.get(id) ? [<Card key={id} o={by.get(id)!} onOpen={() => setOpen(id)} />] : []))}</div> : null;
  const kinds: [Heat, string][] = [["off", i.t("ops.heat_off")], ["demand", i.t("ops.demand")], ...(can("finance.read") ? [["revenue", i.t("ops.revenue")] as [Heat, string]] : [])];
  return <div className={cn("overflow-hidden rounded-xl border border-line bg-panel", side && wide && "grid grid-cols-[1fr_24rem]", full ? "fixed inset-0 z-30 rounded-none" : "h-[max(24rem,calc(100dvh-21rem))]")}>
    <LazyMap className="h-full min-h-0" bounds={geo.data?.bounds} zones={geo.data?.zones} points={placed} selected={open} onSelect={choose} layers={{ zones, points: true, heatmap: heat !== "off" }} pointTip={(id) => { const o = by.get(id); return o ? tipLines(i, o) : null; }}>
      <div className="absolute start-3 top-3 z-10 flex flex-wrap items-start gap-2 pe-14"><div className="rounded-md border border-line bg-panel shadow"><IconBtn small label={i.t(full ? "m.exit_full" : "m.full")} icon={full ? <Minimize2 size={17} /> : <Maximize2 size={17} />} onClick={() => setFull(!full)} /></div><div className="flex items-center gap-1 rounded-md bg-panel shadow"><Flame size={16} aria-hidden className="ms-2 text-mute" /><Segmented label={i.t("ops.heat")} value={heat} onChange={setHeat} items={kinds} /></div></div>
      <div className="absolute end-3 bottom-8 z-10 grid max-w-[calc(100%-1.5rem)] gap-1.5 rounded-md border border-line bg-panel px-3 py-2 shadow"><ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label={i.t("m.legend")}>{STAGES.map((x) => <li key={x}><StageTag s={x} /></li>)}<li className="flex items-center gap-1.5 text-sm font-semibold"><i aria-hidden className="grid size-4 place-items-center rounded-full bg-[#cf3a3a] text-[10px] font-bold text-white not-italic">!</i>{i.t("ops.flagged")}</li></ul><div className="flex flex-wrap items-center gap-x-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" className="accent-(--brand)" checked={zones} onChange={(e) => setZones(e.target.checked)} />{i.t("m.l_zones")}</label>{missing > 0 && <p className="text-warn">{i.t("ops.no_place", { n: missing })}</p>}</div></div>
    </LazyMap>
    {side && (wide ? <aside className="min-h-0 overflow-y-auto border-s border-line">{side}</aside> : <Modal open onClose={() => choose([])} title={i.t("ops.view")}><div className="-m-5">{side}</div></Modal>)}
  </div>;
}

/* ── Board ── */
function StageBoard({ rows, stage, onOpen, onPay }: { rows: Row[]; stage?: string; onOpen: (id: string) => void; onPay: (o: Row) => void }) {
  const i = useI18n(), can = useCan(), wide = useMedia("(min-width: 900px)"), [tab, setTab] = useState<Stage>("open"), [over, setOver] = useState<Stage | null>(null), start = useAction((id: string) => api.post(`/ops/orders/${id}/start`), { ok: "ops.started" });
  if (stage === "cancelled") return rows.length ? <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{rows.map((o) => <Card key={o.id} o={o} onOpen={() => onOpen(o.id)} />)}</div> : <Empty title={i.t("ops.none")} />;
  /** A drop asks for the same step as the button. The server decides, and nothing reaches Completed without its payment. */
  const drop = (to: Stage, id: string) => { const o = rows.find((x) => x.id === id); setOver(null); if (!o || o.stage === to) return; if (o.stage === "open" && to === "washing") start.run(id); else if (o.stage !== "completed" && to === "completed") onPay(o); else toast(i.t("e.invalid_transition"), "bad"); };
  const column = (s: Stage) => { const l = rows.filter((o) => o.stage === s).sort((a, b) => (s === "completed" ? b.completed_at - a.completed_at : (a.when_at ?? 9e15) - (b.when_at ?? 9e15))); return <section key={s} aria-label={i.t(`ops.${s}`)} data-stage={s} onDragOver={(e) => { if (can("orders.write")) { e.preventDefault(); if (over !== s) setOver(s); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }} onDrop={(e) => drop(s, e.dataTransfer.getData("text/id"))} className={cn("flex min-w-0 flex-col gap-2.5 rounded-xl bg-sunk p-2.5", over === s && "outline-2 outline-brand")}>
    {wide && <h2 className="flex items-center justify-between border-b-2 px-1 pb-2 text-base" style={{ borderColor: STAGE_COLOR[s] }}><StageTag s={s} className="text-base" /><span className="text-mute">{l.length}</span></h2>}
    {l.map((o) => <Card key={o.id} o={o} drag={wide && can("orders.write") && s !== "completed"} onOpen={() => onOpen(o.id)} />)}{!l.length && <p className="px-2 py-8 text-center text-sm text-mute">{i.t("ops.none")}{s === "open" && <span className="block">{i.t("ops.none_text")}</span>}</p>}</section>; };
  return wide ? <div className="grid min-h-[50dvh] grid-cols-3 gap-3">{STAGES.map(column)}</div> : <div className="grid gap-3"><Segmented label={i.t("ops.stage")} value={tab} onChange={setTab} items={STAGES.map((s): [Stage, ReactNode] => [s, <span key={s} className="inline-flex items-center gap-1.5"><StageTag s={s} />{rows.filter((o) => o.stage === s).length}</span>])} />{column(tab)}</div>;
}

/* ── Questions ── */
function Review({ rows, onClose, onOpen, onPay }: { rows: Row[]; onClose: () => void; onOpen: (id: string) => void; onPay: (o: Row) => void }) {
  const i = useI18n(), q = useApi<{ rows: Row[] }>("/ops/exceptions"), short = rows.filter((o) => o.issues.length);
  return <Modal open onClose={onClose} title={i.t("ops.review")}><Load q={q}>{(d) => <div className="grid gap-3">{d.rows.map((x) => { const o = rows.find((r) => r.id === x.order_id); return <Question key={x.id} x={x} onOpen={() => onOpen(x.order_id)} onPay={o && owed(o) > 0 ? () => onPay(o) : undefined} />; })}
    {short.map((o) => <button key={o.id} type="button" onClick={() => onOpen(o.id)} className="grid gap-1.5 rounded-lg border border-line p-3 text-start hover:bg-sunk"><span className="flex justify-between gap-3"><Ltr className="font-semibold">{o.customer_phone}</Ltr><span className="text-sm text-mute">{timeText(i, o)}</span></span><span className="text-sm">{serviceText(i, o)}</span><span className="flex flex-wrap gap-1.5">{(o.issues as Issue[]).map((x) => <Tag key={x} tone="warn">{i.t(`iss.${x}`)}</Tag>)}</span></button>)}
    {!d.rows.length && !short.length && <Empty title={i.t("ops.clear_review")} />}</div>}</Load></Modal>;
}
