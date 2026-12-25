import { useState } from "react";
import { Link } from "react-router";
import { Bars, Figures, HourGrid, Trend } from "../components/charts";
import { btn, Empty, Load, Note, Page, Panel, Segmented } from "../components/ui";
import { useApi, type Row } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useCan, useSession } from "../lib/session";

/** People first: each list opens the chat, because replying is the next step. */
function People({ title, rows, total }: { title: string; rows: Row[]; total: number }) {
  const i = useI18n();
  return <Panel flush title={title} actions={<span className="font-semibold text-mute">{i.num(total)}</span>}>{rows.length ? <ul className="max-h-80 divide-y divide-line overflow-y-auto" tabIndex={0} aria-label={title}>{rows.map((r) => <li key={r.id}><Link to={`/whatsapp/${r.id}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 hover:bg-sunk/70"><span className="min-w-0"><bdi className="block truncate font-semibold">{r.name}</bdi>{r.gap_days > 0 && <span className="text-sm text-mute">{i.t("ci.gap", { n: r.gap_days })}</span>}</span><span className="shrink-0 text-sm text-mute">{i.dateTime(r.at)}</span></Link></li>)}</ul> : <p className="px-4 py-6 text-center text-mute">{i.t("ci.nobody")}</p>}</Panel>;
}
export function ChatInsights() {
  const i = useI18n(), can = useCan(), s = useSession(), [days, setDays] = useState("90"), q = useApi<Row>("/whatsapp/insights", { days }, { refetchInterval: 60_000, placeholderData: (x) => x });
  return <Page title={i.t("nav.chat_insights")} crumbs={[[i.t("nav.comms"), "/whatsapp"]]} intro={i.t("ci.intro")} actions={<><Segmented label={i.t("wa.show")} value={days} onChange={setDays} items={["30", "90", "180"].map((d) => [d, i.t("ci.days", { n: d })])} />{can("ai.use") && s.flags.ai_assistant && <Link to={`/ai?ask=${encodeURIComponent(i.t("ci.ask_text"))}`} className={btn("primary")}>{i.t("ci.ask")}</Link>}</>}>
    <Load q={q}>{(d) => { const t = d.totals; return <div className="grid gap-5">
      {d.unread > 0 && <Note>{i.t("ci.reading", { n: d.unread })}</Note>}
      {!t.business && !d.quiet.length ? <Panel><Empty title={i.t("ci.none")}>{i.t("ci.none_text")}</Empty></Panel> : <>
        <div className="grid gap-5 lg:grid-cols-3"><People title={i.t("ci.waiting")} rows={d.waiting} total={t.waiting} /><People title={i.t("ci.price_only")} rows={d.price_only} total={t.price_only} /><People title={i.t("ci.quiet")} rows={d.quiet} total={t.quiet} /></div>
        <Figures items={[...(["requests", "customers", "repeat", "price", "cancel", "complaint"] as const).map((k) => ({ k, label: i.t(`ci.${k}`), value: i.num(t[k]) })), { k: "reply", label: i.t("ci.reply"), value: i.mins(t.reply_minutes) }, { k: "other", label: i.t("ci.other"), value: i.num(t.other) }]} />
        <div className="grid gap-5 xl:grid-cols-2"><Bars title={i.t("ci.services")} rows={d.services.map((x: Row) => ({ id: x.id, label: i.lang === "ar" ? x.name_ar : x.name_en, value: x.n }))} /><Trend title={i.t("ci.weeks")} rows={d.weeks} x={(x) => i.date(x.day)} series={[{ key: "requests", label: i.t("ci.requests"), kind: "bar" }]} /></div>
        <HourGrid title={i.t("ci.hours")} rows={d.hours} /></>}
    </div>; }}</Load></Page>;
}
