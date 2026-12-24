import { AlertTriangle, Car, Clock3, ExternalLink, MapPin, MessageCircle, Navigation, UserRound, X } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { PAYMENT_METHODS } from "@easyswift/shared/orders";
import { STAGE_COLOR, type Issue, type Stage } from "@easyswift/shared/stages";
import { dayStart } from "@easyswift/shared/time";
import { api, useAction, useApi, type Row } from "../lib/api";
import { errorText } from "../lib/errors";
import { today } from "../lib/hooks";
import { useI18n, type I18n, type Key } from "../lib/i18n";
import { useCan, useFlag, useSession } from "../lib/session";
import { Pick } from "./form";
import { directions } from "./orders-map";
import { toast } from "./toast";
import { Btn, btn, cn, Dl, Field, IconBtn, Input, Load, Ltr, Modal, Segmented, Tag } from "./ui";

/* ── Words for a booking ── */
interface Named { name_ar: string; name_en: string; qty?: number; n?: number }
const nameOf = (i: I18n, x: Named) => i.pick({ ...x }, "name");
const list = (i: I18n, l: Named[], cars: number) => l.map((x) => `${nameOf(i, x)}${(x.qty ?? 1) > 1 && x.qty !== cars ? ` × ${x.qty}` : ""}`).join(i.sep);
export const serviceText = (i: I18n, o: Row): string => (o.services.length ? list(i, o.services, o.vehicle_count) : o.requested?.service ? i.t("ops.asked", { s: nameOf(i, o.requested.service) }) : i.t("ord.no_service"));
export const addonText = (i: I18n, o: Row) => list(i, o.addons.length ? o.addons : (o.requested?.addons ?? []), 0);
const carsN = (i: I18n, n: number) => i.t(n === 1 ? "ops.car_one" : n === 2 ? "ops.car_two" : n > 10 ? "ops.car_many" : "ord.cars_n", { n });
export function carText(i: I18n, o: Row) { const types = (o.cars as Named[]).filter((c) => c.name_en); return `${carsN(i, o.vehicle_count)}${types.length ? ` (${types.map((c) => `${o.cars.length > 1 ? `${c.n} ` : ""}${nameOf(i, c)}`).join(i.sep)})` : ""}`; }
export const areaText = (i: I18n, o: Row) => (o.lat == null ? i.t("iss.missing_location") : (o[`district_${i.lang}`] ?? o[`zone_${i.lang}`] ?? o.address ?? "—")) as string;
export const whoText = (i: I18n, o: Row) => (o.employee_name ?? o.team_name ?? i.t("ord.nobody")) as string;
/** "About 5:30 pm" while it is an estimate, with the date when it is not today. */
export function timeText(i: I18n, o: Row): string { if (!o.when_at) return i.t("ops.no_time"); const start = dayStart(today()), t = o.when_at >= start && o.when_at < start + 86400_000 ? i.time(o.when_at) : i.dateTime(o.when_at); return o.eta_approx && o.stage === "open" ? i.t("ops.approx", { t }) : t; }
const timeNote = (o: Row): Key | null => (o.stage !== "open" || !o.when_at ? null : o.eta_status === "proposed" ? (o.eta_by === "customer" ? "ops.wait_us" : "ops.wait_customer") : o.eta_status === "confirmed" || ["scheduled", "assigned"].includes(o.status) ? "ops.agreed" : null);
export const owed = (o: Row): number => o.due_minor + o.plan_due_minor;
export const StageTag = ({ s, className }: { s: Stage | "cancelled"; className?: string }) => { const i = useI18n(); return <span className={cn("inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap", className)}><i aria-hidden className={cn("size-2.5 shrink-0", s === "washing" ? "rounded-[3px]" : "rounded-full")} style={{ background: s === "cancelled" ? "var(--mute)" : STAGE_COLOR[s] }} />{i.t(`ops.${s}`)}</span>; };
export function PayTag({ o }: { o: Row }) {
  const i = useI18n(); if (o.stage === "cancelled") return null; if (o.subscription === "covered" && !owed(o)) return <Tag tone="good">{i.t("ops.sub_covered")}</Tag>;
  if (!owed(o)) return o.total_minor > 0 ? <Tag tone="good">{i.t("ops.is_paid")}</Tag> : null; return <Tag tone={o.washed ? "warn" : "mute"}>{i.t(o.paid_minor > 0 ? "ops.part_paid" : "ops.unpaid")}</Tag>;
}
export const tipLines = (i: I18n, o: Row): string[] => [o.customer_phone ?? o.ref, ...(o.customer_name ? [o.customer_name] : []), `${carText(i, o)}${i.sep}${serviceText(i, o)}`, `${i.t("ops.time")}: ${timeText(i, o)}`, `${i.t(`ops.${o.stage as Stage}`)}${i.sep}${i.money(o.total_minor + o.plan_due_minor)}`];

/* ── Card on the board ── */
export function Card({ o, onOpen, drag }: { o: Row; onOpen: () => void; drag?: boolean }) {
  const i = useI18n(), can = useCan(), extra = addonText(i, o), alerts = (o.issues as Issue[]).slice(0, 3);
  return <button type="button" draggable={drag} onDragStart={(e) => { e.dataTransfer.setData("text/id", o.id); e.dataTransfer.effectAllowed = "move"; }} onClick={onOpen} data-order={o.ref} className="grid w-full grid-cols-1 gap-2 rounded-2xl border border-line bg-panel p-4 text-start shadow-xs transition-[border-color,box-shadow] hover:border-brand/50 hover:shadow-md">
    <span className="flex flex-wrap items-start justify-between gap-2"><span className="min-w-0"><Ltr className="text-base font-semibold">{o.customer_phone ?? o.ref}</Ltr>{o.customer_name && <span className="block truncate text-sm text-mute">{o.customer_name}</span>}</span><bdi className="rounded-lg bg-tint px-2 py-1 text-sm font-semibold text-brand-ink">{i.money(o.total_minor + o.plan_due_minor)}</bdi></span>
    <span className="leading-snug">{serviceText(i, o)}{extra && <span className="block text-sm text-mute">+ {extra}</span>}</span>
    <span className="flex items-center gap-1.5 text-sm text-mute"><Car size={15} aria-hidden className="shrink-0" />{carText(i, o)}</span>
    <span className="flex items-center gap-1.5 text-sm text-mute"><MapPin size={15} aria-hidden className="shrink-0" /><span className="truncate">{areaText(i, o)}</span></span>
    <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line pt-2 text-sm"><span className={cn("inline-flex items-center gap-1.5 font-semibold", !o.when_at && "text-mute")}><Clock3 size={14} aria-hidden />{timeText(i, o)}</span>{(o.employee_name || o.team_name) && <span className="flex min-w-0 items-center gap-1 text-mute"><UserRound size={14} aria-hidden /><span className="truncate">{whoText(i, o)}</span></span>}</span>
    <span className="flex flex-wrap gap-1.5 empty:hidden">{o.conversation_id && can("whatsapp.read") && <Tag tone="good"><MessageCircle className="me-1 inline" size={13} aria-hidden />{i.t("ops.wa")}</Tag>}{["on_the_way", "arrived"].includes(o.status) && <Tag tone="brand">{i.o(o.status)}</Tag>}{o.washed && o.stage === "washing" && <Tag tone="good">{i.t("ops.washed")}</Tag>}{o.stage !== "open" && <PayTag o={o} />}{o.stage === "open" && o.subscription && <Tag tone="brand">{i.t(o.subscription === "covered" ? "ops.sub_covered" : "ops.sub_requested")}</Tag>}{alerts.map((x) => <Tag key={x} tone="warn">{i.t(`iss.${x}`)}</Tag>)}{o.exceptions.length > 0 && <Tag tone="bad">{i.t("ops.review")}</Tag>}</span>
  </button>;
}

/* ── Finish and payment ── */
export function PayDialog({ o, onClose }: { o: Row; onClose: () => void }) {
  const i = useI18n(), can = useCan(), s = useSession(), due = owed(o), pays = can("finance.write"), methods = PAYMENT_METHODS.filter((m) => s.settings.payment_methods.includes(m)), [how, setHow] = useState<string>(methods.includes(o.payment_method) ? o.payment_method : ""), [amount, setAmount] = useState((due / 100).toString()), minor = Math.round(Number(amount) * 100);
  const finish = useAction(() => api.post(`/ops/orders/${o.id}/finish`), { ok: "ops.finished", done: onClose });
  const pay = useAction(async (_: void, key: string) => { if (!o.washed) await api.post(`/ops/orders/${o.id}/finish`); return api.post(`/ops/orders/${o.id}/payment`, { amount_minor: minor, method: how }, key); }, { ok: "ops.paid", done: onClose });
  return <Modal open onClose={onClose} title={i.t(o.washed ? "ops.pay" : "ops.finish")} footer={<>{!o.washed && <Btn kind={due && pays ? "plain" : "primary"} busy={finish.busy} disabled={pay.busy} onClick={() => finish.run()}>{i.t(due ? "ops.finish_only" : "ops.finish")}</Btn>}{due > 0 && pays && <Btn kind="primary" busy={pay.busy} disabled={!how || !(minor > 0) || finish.busy} onClick={() => pay.run()}>{i.t(o.washed ? "ops.pay" : "ops.finish_pay")}</Btn>}</>}>
    {due > 0 ? <div className="grid gap-4"><p className="flex items-baseline justify-between gap-4"><span>{i.t(o.plan_due_minor && !o.due_minor ? "ops.plan_due" : "ops.due")}</span><bdi className="text-2xl font-semibold">{i.money(due)}</bdi></p>
      {pays && <><div className="grid gap-1.5"><span className="text-sm font-semibold">{i.t("ops.how")}</span><Segmented label={i.t("ops.how")} value={how} onChange={setHow} items={methods.map((m): [string, string] => [m, i.o(m)])} /></div><Field label={i.t("f.amount_minor")}>{(p) => <Input {...p} type="number" inputMode="decimal" min="0.01" step="0.01" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field><p className="text-sm text-mute">{i.t("ops.pay_note")}</p></>}</div> : <p>{i.t("ops.finish_covered")}</p>}
  </Modal>;
}

/* ── What a booking still needs ── */
const local = (ms: number) => new Date(ms + 4 * 3600_000).toISOString().slice(0, 16), fromLocal = (v: string) => Date.parse(v + ":00Z") - 4 * 3600_000; // the field always shows Dubai time
function Needs({ o }: { o: Row }) {
  const i = useI18n(), can = useCan(), go = useNavigate(), subs = useFlag("subscriptions"), has = (x: Issue) => (o.issues as Issue[]).includes(x), [cat, setCat] = useState<string | null>(null), [svc, setSvc] = useState<string | null>(null), [n, setN] = useState(""), [at, setAt] = useState(""), [why, setWhy] = useState("");
  const cars = useAction(() => api.post(`/ops/orders/${o.id}/cars`, { category_id: cat ?? undefined, service_id: svc ?? undefined, count: n ? Number(n) : undefined }), { ok: "u.saved" });
  const confirm = useConfirm(o), plans = useAction(() => api.post(`/ops/orders/${o.id}/plans`), { ok: "u.saved" });
  const area = useAction((value: string) => api.post(`/orders/${o.id}/area`, { value, reason: why }), { ok: "u.saved" }), allow = useAction(() => api.post(`/orders/${o.id}/exception`, { reason: why }), { ok: "u.saved" });
  const details = has("unknown_service") || has("vehicle_type") || has("unclear_count"), place = has("area_review") || has("below_minimum") || has("out_of_coverage"), said = why.trim().length > 2;
  if (!can("orders.write") || o.stage !== "open" || (!o.issues.length && o.subscription !== "requested")) return null;
  return <section className="grid gap-3 rounded-lg border border-line bg-sunk p-3"><h3 className="flex items-center gap-2 text-sm"><AlertTriangle size={16} aria-hidden className="text-warn" />{i.t("ops.needs")}</h3>
    {has("missing_location") && <div className="flex flex-wrap items-center justify-between gap-2"><span>{i.t("iss.missing_location")}</span><Btn small icon={<MapPin size={15} />} onClick={() => go(`/orders/${o.id}?do=place`)}>{i.t("ops.set_place")}</Btn></div>}
    {details && <div className="grid gap-2 sm:grid-cols-2">{has("unknown_service") && <Field label={i.t("ops.fix_service")}>{(p) => <Pick {...p} name="services" value={svc} onChange={setSvc} />}</Field>}{!(o.cars as Named[]).every((c) => c.name_en) && <Field label={i.t("ops.fix_type")}>{(p) => <Pick {...p} name="vehicle_categories" value={cat} onChange={setCat} />}</Field>}{has("unclear_count") && <Field label={i.t("ops.fix_count")}>{(p) => <Input {...p} type="number" min={1} max={20} dir="ltr" value={n} onChange={(e) => setN(e.target.value)} />}</Field>}<Btn className="self-end" busy={cars.busy} disabled={!cat && !svc && !n} onClick={() => cars.run()}>{i.t("u.save")}</Btn></div>}
    {has("unconfirmed_time") && <div className="flex flex-wrap items-end gap-2"><Field className="min-w-48 flex-1" label={i.t("ops.time")}>{(p) => <Input {...p} type="datetime-local" dir="ltr" value={at || (o.when_at ? local(o.when_at) : "")} onChange={(e) => setAt(e.target.value)} />}</Field><Btn busy={confirm.busy} disabled={!at && !o.when_at} onClick={() => confirm.run(at ? fromLocal(at) : undefined)}>{i.t("ops.confirm")}</Btn></div>}
    {place && <div className="grid gap-2"><p className="text-sm">{has("below_minimum") ? i.t("ops.min_note", { n: o.required_vehicles, c: o.vehicle_count }) : i.t(has("area_review") ? "iss.area_review" : "iss.out_of_coverage")}</p>{can("orders.override") && <><Input aria-label={i.t("f.reason")} placeholder={i.t("f.reason")} value={why} onChange={(e) => setWhy(e.target.value)} /><div className="flex flex-wrap gap-2">{has("area_review") && <><Btn small disabled={!said} busy={area.busy} onClick={() => area.run("inside")}>{i.t("ops.inside")}</Btn><Btn small disabled={!said} busy={area.busy} onClick={() => area.run("outside")}>{i.t("ops.outside")}</Btn></>}<Btn small disabled={!said} busy={allow.busy} onClick={() => allow.run()}>{i.t("ops.allow")}</Btn></div></>}</div>}
    {o.subscription === "requested" && subs && can("growth.write") && <div className="flex flex-wrap items-center justify-between gap-2"><span>{i.t("ops.sub_requested")}</span><Btn small busy={plans.busy} onClick={() => plans.run()}>{i.t("ops.open_plans")}</Btn></div>}
  </section>;
}
/** Agrees the time. When the booking cannot be confirmed yet, the reason is said at once. */
export function useConfirm(o: Row) {
  const i = useI18n();
  return useAction((start: number | undefined) => api.post<{ status: string; blocked?: string; detail?: unknown }>(`/ops/orders/${o.id}/confirm`, { start }), { done: (r) => (r.blocked ? toast(i.t("ops.time_saved", { why: errorText(i, { code: r.blocked, detail: r.detail } as never) }), "bad") : toast(i.t("ops.confirmed"))) });
}
export function NextButton({ o, onPay }: { o: Row; onPay: () => void }) {
  const i = useI18n(), can = useCan(), start = useAction(() => api.post(`/ops/orders/${o.id}/start`), { ok: "ops.started" }), confirm = useConfirm(o);
  if (!can("orders.write") || o.stage === "completed" || o.stage === "cancelled") return null;
  if (o.stage === "washing") return o.washed && !can("finance.write") ? null : <Btn kind="primary" onClick={onPay}>{i.t(o.washed ? "ops.pay" : "ops.finish")}</Btn>;
  if (["draft", "pending_confirmation"].includes(o.status)) return o.when_at ? <Btn kind="primary" busy={confirm.busy} onClick={() => confirm.run(undefined)}>{i.t("ops.confirm")}</Btn> : null;
  return <Btn kind="primary" busy={start.busy} onClick={() => start.run()}>{i.t("ops.start")}</Btn>;
}

/* ── A question for a person ── */
export function Question({ x, onOpen, onPay }: { x: Row; onOpen?: () => void; onPay?: () => void }) {
  const i = useI18n(), can = useCan(), go = useNavigate(), d = (x.detail ?? {}) as Row, act = useAction((action: "accept" | "dismiss") => api.post<Row>(`/ops/exceptions/${x.id}`, { action }), { done: (r) => { if (r.blocked) toast(errorText(i, { code: r.blocked, detail: r.detail } as never), "bad"); } });
  const pay = ["payment_claim", "payment_unclear", "amount_mismatch"].includes(x.kind) && onPay && can("finance.write");
  return <article className="grid gap-1.5 rounded-lg border border-line p-3"><h3 className="text-base">{i.t(`exc.${x.kind}` as Key)}</h3>
    {(x.ref || x.phone) && <p className="flex flex-wrap gap-x-3 text-sm text-mute">{x.ref && <Ltr>{x.ref}</Ltr>}{x.phone && <Ltr>{x.phone}</Ltr>}<span>{i.ago(x.created_at)}</span></p>}
    {x.body && <p dir="auto" className="rounded-md bg-sunk px-3 py-2 text-sm whitespace-pre-line">{String(x.body).slice(0, 400)}</p>}
    {x.kind === "amount_mismatch" && <p className="text-sm">{i.t("ops.said", { a: i.money(d.amount_minor), b: i.money(d.due_minor) })}</p>}{x.kind === "eta_change" && <p className="text-sm">{i.t("ops.moved", { a: i.dateTime(d.from), b: i.dateTime(d.to) })}</p>}{x.kind === "price_changed" && <p className="text-sm">{i.t("ops.price_was", { a: i.money(d.quoted_minor), b: i.money(d.now_minor) })}</p>}
    {can("orders.write") && <div className="flex flex-wrap gap-2 pt-1">{x.kind === "eta_change" && <Btn small kind="primary" busy={act.busy} onClick={() => act.run("accept")}>{i.t("ops.accept_time", { t: i.time(d.to) })}</Btn>}{x.kind === "cancel_request" && x.order_id !== null && <Btn small kind="danger" busy={act.busy} onClick={() => act.run("accept")}>{i.t("ops.accept_cancel")}</Btn>}{pay && <Btn small kind="primary" onClick={onPay}>{i.t("ops.pay")}</Btn>}{onOpen && x.order_id && <Btn small onClick={onOpen}>{i.t("ops.view")}</Btn>}{x.conversation_id && can("whatsapp.read") && <Btn small icon={<MessageCircle size={15} />} onClick={() => go(`/whatsapp/${x.conversation_id}`)}>{i.t("ops.chat")}</Btn>}<Btn small kind="quiet" busy={act.busy} onClick={() => act.run("dismiss")}>{i.t("ops.dismiss")}</Btn></div>}
  </article>;
}

/* ── Full details beside the map or in a dialog ── */
export function BookingPanel({ id, onClose, onPay }: { id: string; onClose?: () => void; onPay: (o: Row) => void }) {
  const q = useApi<Row>(`/ops/orders/${id}`);
  return <Load q={q}>{(o) => <Details o={o} onClose={onClose} onPay={() => onPay(o)} />}</Load>;
}
function Details({ o, onClose, onPay }: { o: Row; onClose?: () => void; onPay: () => void }) {
  const i = useI18n(), can = useCan(), go = useNavigate(), extra = addonText(i, o), note = timeNote(o), area = areaText(i, o);
  const log = [...(o.history as Row[]).map((h) => ({ at: h.at as number, text: i.o(h.to_status), by: h.actor as string | null, step: null as Row | null })), ...(o.steps as Row[]).map((s) => ({ at: s.at as number, text: i.t(`act.${s.action}` as Key), by: s.actor as string | null, step: s }))].sort((a, b) => a.at - b.at);
  return <div className="grid content-start gap-4 p-4" data-testid="booking"><header className="flex items-start justify-between gap-3"><div className="min-w-0"><Ltr className="text-xl font-semibold">{o.customer_phone ?? o.ref}</Ltr>{o.customer_name && <p className="truncate">{o.customer_name}</p>}<p className="flex flex-wrap items-center gap-x-3 text-sm text-mute"><StageTag s={o.stage} /><Ltr>{o.ref}</Ltr>{o.intent_ref && <span>{i.t("ops.ref_site")} <Ltr>{o.intent_ref}</Ltr></span>}</p></div>{onClose && <IconBtn label={i.t("ops.close_panel")} icon={<X size={18} />} onClick={onClose} />}</header>
    <div className="flex flex-wrap gap-2"><NextButton o={o} onPay={onPay} />{o.conversation_id && can("whatsapp.read") ? <Btn icon={<MessageCircle size={16} />} onClick={() => go(`/whatsapp/${o.conversation_id}`)}>{i.t("ops.chat")}</Btn> : o.customer_phone && <a className={btn()} href={`https://wa.me/${String(o.customer_phone).replace(/\D/g, "")}`} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden />{i.t("ops.wa")}</a>}{o.lat != null && <a className={btn()} href={directions(o)} target="_blank" rel="noreferrer"><Navigation size={16} aria-hidden />{i.t("ops.go")}<ExternalLink size={13} aria-hidden /></a>}</div>
    {(o.exceptions as Row[]).map((x) => <Question key={x.id} x={x} onPay={owed(o) > 0 ? onPay : undefined} />)}
    <Needs key={o.version} o={o} />
    <Dl rows={[[i.t("ord.services"), serviceText(i, o)], !!extra && [i.t("ops.addons"), extra], [i.t("f.vehicle_count"), carText(i, o)], [i.t("ops.time"), <span key="t">{timeText(i, o)}{note && <span className="block text-sm text-mute">{i.t(note)}</span>}</span>], [i.t("f.address"), o.address && area !== o.address ? `${area}${i.sep}${o.address}` : area], [i.t("ops.driver"), <span key="d" className="flex flex-wrap items-center gap-2">{whoText(i, o)}{!o.employee_name && !o.team_name && o.stage === "open" && can("dispatch.write") && <Btn small onClick={() => go(`/orders/${o.id}?do=assign`)}>{i.t("ord.assign")}</Btn>}</span>], [i.t("f.total_minor"), i.money(o.total_minor)], o.plan_due_minor > 0 && [i.t("ops.plan_due"), i.money(o.plan_due_minor)], [i.t("f.payment_status"), <span key="p" className="flex flex-wrap items-center gap-2"><PayTag o={o} />{(o.payments as Row[]).map((p) => <span key={p.id} className="text-sm text-mute">{i.money(p.amount_minor)} {i.o(p.method)}</span>)}</span>]]} />
    {log.length > 0 && <details className="border-t border-line pt-3"><summary className="cursor-pointer font-semibold">{i.t("ops.log")}</summary><ol className="mt-3 grid gap-3">{log.map((l, k) => <li key={k} className="grid gap-0.5 border-s-2 border-line ps-3"><span className="flex flex-wrap justify-between gap-x-3"><b className="font-semibold">{l.text}</b><span className="text-sm text-mute">{i.dateTime(l.at)}</span></span><span className="text-sm text-mute">{[l.by ?? i.t("ops.auto"), l.step && i.t(`bas.${l.step.basis}` as Key), l.step?.confidence != null && l.step.confidence < 100 && i.t("ops.sure", { n: l.step.confidence }), l.step && !["applied", "duplicate"].includes(l.step.result) && i.t("ops.not_done")].filter(Boolean).join(i.sep)}</span>{l.step?.body && <span dir="auto" className="truncate text-sm">{l.step.body}</span>}</li>)}</ol></details>}
    <Btn kind="quiet" className="justify-self-start" onClick={() => go(`/orders/${o.id}`)}>{i.t("ops.full")}</Btn></div>;
}
