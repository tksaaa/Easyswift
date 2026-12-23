import { Link } from "react-router";
import type { Row } from "../lib/api";
import { useI18n, type I18n } from "../lib/i18n";
import type { Col } from "./data-table";
import { Ltr, Status, Tag } from "./ui";

/** Unpaid is only a problem once the work is done. */
export const dueTone = (o: Row) => (["unpaid", "partial"].includes(o.payment_status as string) && o.status !== "completed" ? ("mute" as const) : undefined);
export const services = (i: I18n, o: Row) => (o[`services_${i.lang}`] as string | null) ?? (o.services_en as string | null) ?? i.t("ord.no_service");
export const who = (i: I18n, o: Row) => (o.team_name ?? o.employee_name ?? i.t("ord.nobody")) as string;
export const area = (i: I18n, o: Row) => (o[`district_${i.lang}`] ?? o[`zone_${i.lang}`] ?? "—") as string;
export const orderCols = (i: I18n): Col[] => [
  { key: "ref", label: i.t("f.ref"), sort: true, cell: (o) => <Ltr>{o.ref}</Ltr> }, { key: "status", label: i.t("f.status"), sort: true, cell: (o) => <Status s={o.status} /> },
  { key: "customer_name", label: i.t("f.customer_id"), sort: true, cell: (o) => <Link className="hover:underline" to={`/customers/${o.customer_id}`}>{o.customer_name}</Link> }, { key: "services", label: i.t("ord.services"), cell: (o) => services(i, o) },
  { key: "scheduled_start", label: i.t("f.scheduled_start"), sort: true, cell: (o) => (o.scheduled_start ? i.dateTime(o.scheduled_start) : <span className="text-mute">{i.t("ord.not_scheduled")}</span>) }, { key: "area", label: i.t("ord.area"), cell: (o) => (o.location_status === "missing" ? <Tag v="missing" /> : area(i, o)) },
  { key: "who", label: i.t("ord.assignee"), cell: (o) => (o.team_name || o.employee_name ? who(i, o) : <span className="text-mute">{i.t("ord.nobody")}</span>) }, { key: "total_minor", label: i.t("f.total_minor"), sort: true, num: true, cell: (o) => <bdi>{i.money(o.total_minor)}</bdi> }, { key: "payment_status", label: i.t("f.payment_status"), cell: (o) => <Tag v={o.payment_status} tone={dueTone(o)} /> },
  { key: "customer_phone", label: i.t("f.phone"), hidden: true, minor: true, cell: (o) => <Ltr>{o.customer_phone ?? "—"}</Ltr> }, { key: "vehicle", label: i.t("f.vehicle_id"), hidden: true, minor: true, cell: (o) => [o.make, o.model].filter(Boolean).join(" ") || "—" }, { key: "source", label: i.t("f.source"), hidden: true, minor: true, cell: (o) => i.o(o.source) }, { key: "created_at", label: i.t("f.created_at"), sort: true, hidden: true, minor: true, cell: (o) => i.dateTime(o.created_at) },
];
export const OrderLine = ({ o, late }: { o: Row; late?: boolean }) => { const i = useI18n(); return <Link to={`/orders/${o.id}`} className="grid gap-0.5 rounded-md border border-line bg-panel px-3 py-2 hover:border-brand"><span className="flex items-center justify-between gap-2"><Ltr className="font-semibold text-brand-ink">{o.ref}</Ltr><span className="text-sm">{o.scheduled_start ? i.time(o.scheduled_start) : ""}</span></span><span className="truncate">{o.customer_name}</span><span className="truncate text-sm text-mute">{services(i, o)}</span><span className="flex flex-wrap items-center gap-1.5 pt-0.5">{late && <Tag tone="bad">{i.t("ord.late")}</Tag>}{o.ai_generated === 1 && ["draft", "pending_confirmation"].includes(o.status) && <Tag tone="warn">{i.t("ord.from_chat")}</Tag>}{o.location_status === "missing" && <Tag v="missing" />}{o.coverage === "outside" && <Tag v="outside" />}{o.priority > 0 && <Tag tone="brand">{i.t("ord.priority_n", { n: o.priority })}</Tag>}</span></Link>; };
export const isLate = (o: Row, ms = 15 * 60_000) => ["scheduled", "assigned", "on_the_way"].includes(o.status) && !!o.scheduled_start && o.scheduled_start < Date.now() - ms;
