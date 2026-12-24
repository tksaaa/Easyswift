import { Ban, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { RESOURCES, type Field as Def, type Resource } from "@easyswift/shared/resources";
import { api, useAction, useApi, type Row } from "../lib/api";
import { useDebounced } from "../lib/hooks";
import { useI18n, type I18n, type Key } from "../lib/i18n";
import { useCan, useFlag } from "../lib/session";
import { DataTable, type Col } from "./data-table";
import { Control, RecordForm } from "./form";
import { Btn, Confirm, IconBtn, Input, Load, Ltr, Note, Page, Panel, Tag } from "./ui";

export function show(i: I18n, f: Def, r: Row): ReactNode {
  const v = r[f.key]; if (v == null || v === "") return "—";
  if (f.key === "value" && "kind" in r) return r.kind === "percent" ? i.pct(v / 10000) : i.money(v);
  switch (f.type) {
    case "money": return i.money(v); case "bool": return v ? i.t("u.yes") : i.t("u.no"); case "date": return i.date(v, "long"); case "ts": return i.dateTime(v); case "phone": case "time": case "email": return <Ltr>{v}</Ltr>;
    case "select": return ["status", "approval", "severity"].includes(f.key) ? <Tag v={v} /> : i.o(v);
    case "ref": { const l = r[`${f.key}__${i.lang}`] ?? v; return f.ref === "customers" ? <Link className="lnk" to={`/customers/${v}`}>{l}</Link> : f.ref === "orders" ? <Link className="lnk" to={`/orders/${v}`}><Ltr>{l}</Ltr></Link> : l; }
    case "textarea": return <span className="line-clamp-2">{v}</span>; case "real": return i.num(v, 5); default: return v;
  }
}
export interface ResourceProps { name: string; fixed?: Row; extra?: Col[]; actions?: (r: Row) => ReactNode; intro?: ReactNode; toolbar?: ReactNode; hide?: string[]; onRow?: (r: Row) => void }
export function FlagOff({ flag }: { flag: string }) { const i = useI18n(), can = useCan(); return <Note tone="warn">{i.t("u.flag_off", { f: i.t(`fl.${flag}` as Key) })} {can("settings.write") && <Link className="lnk font-semibold" to="/admin/flags">{i.t("nav.flags")}</Link>}</Note>; }
/** List, search, filter, add, edit and remove for one record type. */
export function ResourceTable({ name, fixed = {}, extra = [], actions, toolbar, hide = [], onRow }: ResourceProps) {
  const r: Resource = RESOURCES[name]!, i = useI18n(), can = useCan(), write = can(r.write), [q, setQ] = useState(""), dq = useDebounced(q), [offset, setOffset] = useState(0), [f, setF] = useState<Record<string, string | null>>({}), [edit, setEdit] = useState<Row | null>(null), [drop, setDrop] = useState<Row | null>(null);
  const filters = r.fields.filter((x) => x.filter && !(x.key in fixed)), data = useApi<{ rows: Row[]; total: number }>(`/records/${name}`, { q: dq, limit: 50, offset, ...fixed, ...f });
  const del = useAction((x: Row) => api.del(`/records/${name}/${x.id}`), { ok: r.remove === "delete" ? "u.deleted" : "u.deactivated", done: () => setDrop(null) });
  const cols = useMemo<Col[]>(() => [...r.fields.filter((x) => x.list && !(x.key in fixed) && !hide.includes(x.key)).map((x): Col => ({ key: x.key, label: i.t(`f.${x.key}` as Key), num: ["money", "int", "real"].includes(x.type), link: x.ref === "customers" || x.ref === "orders", cell: (y) => show(i, x, y) })), ...extra], [r, i, extra, fixed, hide]);
  const label = (x: Row) => (x.name_en ? i.pick(x, "name") : String(x[r.label] ?? x[`${r.fields[0]!.key}__${i.lang}`] ?? ""));
  return <><Load q={data}>{(d) => <DataTable id={name} cols={cols} rows={d.rows} total={d.total} offset={offset} onPage={setOffset} caption={i.t(`r.${name}` as Key)} onRow={onRow ?? (write ? setEdit : undefined)}
    tools={<div className="flex flex-wrap items-center gap-2 py-1">{r.search.length > 0 && <label className="relative"><Search size={16} aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-mute" /><Input type="search" aria-label={i.t("u.search")} placeholder={i.t("u.search")} className="w-52 ps-9" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} /></label>}
      {filters.map((x) => <span key={x.key} className="w-44"><FilterControl f={x} value={f[x.key] ?? null} onChange={(v) => { setF({ ...f, [x.key]: v }); setOffset(0); }} /></span>)}{toolbar}{write && <Btn kind="primary" icon={<Plus size={17} />} onClick={() => setEdit({})}>{i.t("u.add")}</Btn>}</div>}
    actions={write || actions ? (x) => <span className="inline-flex flex-wrap justify-end gap-1">{actions?.(x)}{write && <IconBtn small label={i.t("u.edit")} icon={<Pencil size={15} />} onClick={() => setEdit(x)} />}{write && r.remove !== "none" && !(r.remove === "deactivate" && !x.active) && <IconBtn small label={i.t(r.remove === "delete" ? "u.delete" : "u.deactivate")} icon={r.remove === "delete" ? <Trash2 size={15} /> : <Ban size={15} />} onClick={() => setDrop(x)} />}</span> : undefined} />}</Load>
    {edit && <RecordForm r={r} row={edit.id ? edit : null} fixed={fixed} onClose={() => setEdit(null)} />}
    <Confirm open={!!drop} onClose={() => setDrop(null)} danger busy={del.busy} title={i.t(r.remove === "delete" ? "u.delete_q" : "u.deactivate_q", { x: drop ? label(drop) : "" })} body={i.t(r.remove === "delete" ? "u.delete_note" : "u.deactivate_note")} action={i.t(r.remove === "delete" ? "u.delete" : "u.deactivate")} onYes={() => drop && del.run(drop)} /></>;
}
function FilterControl({ f, value, onChange }: { f: Def; value: string | null; onChange: (v: string | null) => void }) {
  const i = useI18n(), l = i.t(`f.${f.key}` as Key);
  if (f.type === "bool") return <Sel l={l} v={value} on={onChange} o={[["1", i.t("u.yes")], ["0", i.t("u.no")]]} />;
  if (f.type === "select") return <Sel l={l} v={value} on={onChange} o={f.options!.map((x) => [x, i.o(x)])} />;
  return <Control aria-label={l} placeholder={l} f={{ ...f, required: false }} value={value} onChange={(v) => onChange(v as string | null)} />;
}
export const Sel = ({ l, v, on, o }: { l: string; v: string | null | undefined; on: (v: string | null) => void; o: [string, string][] }) => { const i = useI18n(); return <select aria-label={l} className="field" value={v ?? ""} onChange={(e) => on(e.target.value || null)}><option value="">{l}: {i.t("u.all")}</option>{o.map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select>; };
export function ResourcePage({ section, title, ...p }: ResourceProps & { section: string; title?: string }) {
  const i = useI18n(), r = RESOURCES[p.name]!, on = useFlag(r.flag ?? "forecasting") || !r.flag;
  return <Page title={title ?? i.t(`r.${p.name}` as Key)} crumbs={[[section]]} intro={p.intro}>{on ? <Panel flush><ResourceTable {...p} /></Panel> : <FlagOff flag={r.flag!} />}</Page>;
}
