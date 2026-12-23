import { zodResolver } from "@hookform/resolvers/zod";
import { Command } from "cmdk";
import { Check as Tick, ChevronsUpDown, X } from "lucide-react";
import { Popover as RP } from "radix-ui";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { parseAed } from "@easyswift/shared/insight";
import { resourceSchema, type Field as Def, type Resource } from "@easyswift/shared/resources";
import { api, useAction, useApi, type ApiErr, type Row } from "../lib/api";
import { fieldErrors, fieldMessage } from "../lib/errors";
import { useDebounced } from "../lib/hooks";
import { useI18n, type Key } from "../lib/i18n";
import { Area, Btn, Check, cn, Field, Input, Modal, Select } from "./ui";

/** Typed as dirhams, held as whole fils. Text that is not a clean amount becomes NaN, so it can never be saved as a guess. */
export function MoneyInput({ value, onChange, suffix, ...p }: { value: number | null | undefined; onChange: (v: number | null) => void; suffix?: string; id?: string; "aria-invalid"?: true; "aria-label"?: string; disabled?: boolean }) {
  const i = useI18n(), now = value ?? null, show = (v: number | null) => (v == null || Number.isNaN(v) ? "" : (v / 100).toFixed(2).replace(/\.00$/, "")), [s, set] = useState({ txt: show(now), v: now });
  if (!Object.is(s.v, now)) set({ txt: show(now), v: now }); // the form changed the amount from outside
  const type = (txt: string) => { const v = txt.trim() ? (parseAed(txt) ?? NaN) : null; set({ txt, v }); onChange(v); };
  return <span className="relative block"><Input {...p} inputMode="decimal" dir="ltr" className="pe-14 text-end" value={s.txt} onChange={(e) => type(e.target.value)} /><span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-mute">{suffix ?? i.t("u.aed")}</span></span>;
}
interface PickProps { name: string; value: string | null | undefined; onChange: (v: string | null, row?: Row) => void; customer?: string; kind?: string; id?: string; placeholder?: string; "aria-invalid"?: true; "aria-label"?: string; disabled?: boolean; clearable?: boolean }
/** Searchable choice of another record. */
export function Pick({ name, value, onChange, customer, kind, placeholder, disabled, clearable = true, ...p }: PickProps) {
  const i = useI18n(), [open, set] = useState(false), [q, setQ] = useState(""), dq = useDebounced(q), list = useId();
  const opts = useApi<{ rows: Row[] }>(open ? `/lookup/${name}` : null, { q: dq, customer, kind }), cur = useApi<{ rows: Row[] }>(value ? `/lookup/${name}` : null, { id: value }), label = (r: Row) => i.pick(r, "label");
  return <span className="relative block"><RP.Root open={open} onOpenChange={(o) => { set(o); setQ(""); }}><RP.Trigger asChild><button type="button" {...p} disabled={disabled} role="combobox" aria-expanded={open} aria-controls={list} className="field flex items-center justify-between gap-2 text-start"><span className={cn("truncate", !value && "text-mute")}>{value ? (cur.data?.rows[0] ? label(cur.data.rows[0]) : "…") : (placeholder ?? i.t("u.choose"))}</span><ChevronsUpDown size={15} className="shrink-0 text-mute" aria-hidden /></button></RP.Trigger>
    <RP.Portal><RP.Content align="start" sideOffset={4} dir={i.rtl ? "rtl" : "ltr"} className="z-[60] w-(--radix-popover-trigger-width) min-w-56 rounded-lg border border-line bg-panel text-ink shadow-lg"><Command shouldFilter={false} label={i.t("u.search")}><Command.Input value={q} onValueChange={setQ} placeholder={i.t("u.search")} className="min-h-11 w-full border-b border-line bg-transparent px-3 outline-none" /><Command.List id={list} className="max-h-64 overflow-y-auto p-1">{opts.isPending ? <p className="p-3 text-sm text-mute">{i.t("u.loading")}</p> : <Command.Empty className="p-3 text-sm text-mute">{i.t("u.no_match")}</Command.Empty>}{opts.data?.rows.map((r) => <Command.Item key={r.id} value={r.id} onSelect={() => { onChange(r.id, r); set(false); }} className="flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded px-2.5 py-1.5 data-[selected=true]:bg-sunk pointer-coarse:min-h-11"><span>{label(r)}{r.hint && <bdi dir="ltr" className="ms-2 text-sm text-mute">{r.hint}</bdi>}</span>{r.id === value && <Tick size={15} aria-hidden />}</Command.Item>)}</Command.List></Command></RP.Content></RP.Portal></RP.Root>
    {value && clearable && !disabled && <button type="button" aria-label={i.t("u.clear")} onClick={() => onChange(null)} className="absolute end-9 top-1/2 -translate-y-1/2 p-1 text-mute hover:text-ink"><X size={15} /></button>}</span>;
}
/** One control per field type, used by every generated form. */
export function Control({ f, value, onChange, all, ...p }: { f: Def; value: unknown; onChange: (v: unknown) => void; all?: Row; id?: string; placeholder?: string; "aria-label"?: string; "aria-invalid"?: true; "aria-describedby"?: string }) {
  const i = useI18n(), v = (value ?? "") as string | number, set = (e: { target: { value: string } }) => onChange(e.target.value === "" ? null : e.target.value), num = (e: { target: { value: string } }) => onChange(e.target.value === "" ? null : Number(e.target.value));
  if (f.type === "money" || (f.key === "value" && f.type === "int")) return <MoneyInput {...p} value={value as number | null} onChange={onChange} suffix={f.key === "value" && all?.kind === "percent" ? "%" : undefined} />;
  switch (f.type) {
    case "textarea": return <Area {...p} dir="auto" value={v} onChange={set} />;
    case "select": return <Select {...p} value={v} onChange={set}><option value="" disabled={f.required}>{f.required ? i.t("u.choose") : "—"}</option>{f.options!.map((o) => <option key={o} value={o}>{i.o(o)}</option>)}</Select>;
    case "ref": return <Pick {...p} name={f.ref!} value={value as string | null} onChange={onChange} customer={["vehicles", "customer_locations"].includes(f.ref!) ? (all?.customer_id as string) : undefined} kind={f.key === "package_id" ? "package" : undefined} clearable={!f.required} />;
    case "int": case "percent": return <Input {...p} type="number" step={1} min={f.min} max={f.max} value={v} onChange={num} />;
    case "real": return <Input {...p} type="number" step="any" min={f.min} max={f.max} value={v} onChange={num} />;
    case "date": return <Input {...p} type="date" value={v} onChange={set} />;
    case "time": return <Input {...p} type="time" value={v} onChange={set} />;
    case "color": return <Input {...p} type="color" className="h-10 p-1" value={v || "#35559e"} onChange={set} />;
    case "phone": return <Input {...p} type="tel" dir="ltr" placeholder="05X XXX XXXX" value={v} onChange={set} />;
    case "email": return <Input {...p} type="email" dir="ltr" value={v} onChange={set} />;
    default: return <Input {...p} dir={/_en$|code/.test(f.key) ? "ltr" : /_ar$/.test(f.key) ? "rtl" : "auto"} value={v} onChange={set} />;
  }
}
/** Create or edit form generated from the same definition the Worker validates with. */
export function RecordForm({ r, row, fixed = {}, onClose, onSaved, title }: { r: Resource; row?: Row | null; fixed?: Row; onClose: () => void; onSaved?: (id: string) => void; title?: string }) {
  const i = useI18n(), fields = r.fields.filter((f) => !f.readonly && !(f.key in fixed)), edit = !!row?.id;
  const form = useForm<Row>({ defaultValues: { ...Object.fromEntries(fields.map((f) => [f.key, row?.[f.key] ?? (edit ? null : (f.default ?? null))])), ...fixed }, resolver: zodResolver(resourceSchema(r) as never) as unknown as Resolver<Row> }), all = form.watch();
  const save = useAction((b: Row) => (edit ? api.patch(`/records/${r.name}/${row!.id}`, b) : api.post(`/records/${r.name}`, b)), { ok: "u.saved", done: (x) => { onSaved?.((x.id as string) ?? row!.id); onClose(); }, fail: (e: ApiErr) => { for (const [k, m] of Object.entries(fieldErrors(e))) form.setError(k, { message: m }); } });
  return <Modal open onClose={onClose} wide={fields.length > 7} title={title ?? `${i.t(edit ? "u.edit" : "u.add")} · ${i.t(`r.${r.name}` as Key)}`} footer={<><Btn onClick={onClose}>{i.t("u.cancel")}</Btn><Btn kind="primary" type="submit" form="record" busy={save.busy}>{i.t("u.save")}</Btn></>}>
    <form id="record" noValidate className={cn("grid gap-4", fields.length > 7 && "sm:grid-cols-2")} onSubmit={(e) => { e.stopPropagation(); void form.handleSubmit((b) => save.run(b))(e); }}>{fields.map((f) => <Controller key={f.key} control={form.control} name={f.key} render={({ field, fieldState }) => f.type === "bool" ? <Check label={i.t(`f.${f.key}` as Key)} checked={!!field.value} onChange={(e) => field.onChange(e.target.checked ? 1 : 0)} className="self-end" /> : <Field label={i.t(`f.${f.key}` as Key)} required={f.required} error={fieldState.error && fieldMessage(i, fieldState.error.message ?? "")} className={f.type === "textarea" && fields.length > 7 ? "sm:col-span-2" : ""}>{(p) => <Control {...p} f={f} value={field.value} onChange={field.onChange} all={all} />}</Field>} />)}</form></Modal>;
}
/** Small form for actions that need two or three values. Holds local state and shows server field errors. */
export function QuickForm<T extends Row>({ title, init, onClose, submit, action, ok, children, wide, danger }: { title: string; init: T; onClose: () => void; submit: (v: T, key: string) => Promise<Row>; action?: string; ok?: Key; wide?: boolean; danger?: boolean; children: (v: T, set: (p: Partial<T>) => void, err: (k: string) => string | undefined) => ReactNode }) {
  const i = useI18n(), [v, set] = useState(init), [bad, setBad] = useState<Record<string, string>>({});
  const a = useAction<T>((x, key) => submit(x, key), { ok: ok ?? "u.saved", done: onClose, fail: (e) => { setBad(fieldErrors(e)); } });
  useEffect(() => () => a.reset(), []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Modal open onClose={onClose} title={title} wide={wide} footer={<><Btn onClick={onClose}>{i.t("u.cancel")}</Btn><Btn kind={danger ? "danger" : "primary"} type="submit" form="quick" busy={a.busy}>{action ?? i.t("u.save")}</Btn></>}><form id="quick" noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); setBad({}); a.run(v); }}>{children(v, (p) => set((o) => ({ ...o, ...p })), (k) => (bad[k] ? fieldMessage(i, bad[k]!) : undefined))}</form></Modal>;
}
