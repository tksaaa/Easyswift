import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useApi, type Row } from "../lib/api";
import { shift, today } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useCan } from "../lib/session";
import { isLate, OrderLine } from "./order-bits";
import { AssignForm } from "./order-form";
import { Btn, IconBtn, Input, Load, Tag } from "./ui";

export function DayNav({ day, setDay }: { day: string; setDay: (d: string) => void }) { const i = useI18n(), P = i.rtl ? ChevronRight : ChevronLeft, N = i.rtl ? ChevronLeft : ChevronRight; return <div className="flex flex-wrap items-center gap-1.5"><IconBtn label={i.t("u.day_before")} icon={<P size={18} />} onClick={() => setDay(shift(day, -1))} /><Input type="date" aria-label={i.t("f.day")} className="w-auto" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /><IconBtn label={i.t("u.day_after")} icon={<N size={18} />} onClick={() => setDay(shift(day, 1))} />{day !== today() && <Btn kind="quiet" onClick={() => setDay(today())}>{i.t("pr.today")}</Btn>}<b className="ms-2">{i.date(day, "long")}</b></div>; }
/** One column per team or person for a single day, with the unassigned work first. */
export function Board({ day, setDay }: { day: string; setDay: (d: string) => void }) {
  const i = useI18n(), can = useCan(), [who, setWho] = useState<Row | null>(null), q = useApi<{ rows: Row[]; teams: Row[]; employees: Row[] }>("/dispatch/board", { day }, { refetchInterval: 15_000 });
  return <div className="grid grid-cols-1 gap-4"><DayNav day={day} setDay={setDay} /><Load q={q}>{(d) => { const solo = d.employees.filter((e) => d.rows.some((o) => o.employee_id === e.id)), cols = [{ id: "-", name: i.t("ord.nobody"), rows: d.rows.filter((o) => !o.team_id && !o.employee_id), sub: "" }, ...d.teams.map((t) => ({ id: t.id, name: t.name, rows: d.rows.filter((o) => o.team_id === t.id), sub: t.members ?? "", cap: t.daily_capacity, off: !t.available })), ...solo.map((e) => ({ id: e.id, name: e.name, rows: d.rows.filter((o) => o.employee_id === e.id), sub: "" }))] as { id: string; name: string; rows: Row[]; sub: string; cap?: number; off?: boolean }[];
    return <div className="relative flex gap-3 overflow-x-auto pb-3" tabIndex={0} role="group">{cols.map((c) => <section key={c.id} aria-label={c.name} className="flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-sunk p-2"><header className="px-1"><h2 className="flex items-center justify-between text-base">{c.name}<span className="text-sm text-mute">{c.rows.length}{c.cap ? ` / ${c.cap}` : ""}</span></h2><p className="truncate text-sm text-mute">{c.sub || " "}</p>{c.off && <Tag v="unavailable" tone="warn" />}</header>{c.rows.map((o) => <div key={o.id}><OrderLine o={o} late={isLate(o)} />{can("dispatch.write") && ["confirmed", "scheduled", "assigned"].includes(o.status) && <button type="button" className="lnk min-h-8 px-1 text-sm" onClick={() => setWho(o)}>{i.t(c.id === "-" ? "ord.assign" : "ord.reassign")}</button>}</div>)}{!c.rows.length && <p className="px-1 py-3 text-sm text-mute">{i.t("ord.no_work")}</p>}</section>)}</div>; }}</Load>{who && <AssignForm order={who} override={can("orders.override")} onClose={() => setWho(null)} />}</div>;
}
