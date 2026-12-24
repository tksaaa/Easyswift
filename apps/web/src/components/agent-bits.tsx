import { Check as Tick, CircleAlert, Clapperboard, Copy, Download, ExternalLink, FileSpreadsheet, FileText, Image as Picture, MapPin, Pencil, ShieldCheck, X } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { BASIS, titleOf, type Block } from "@easyswift/shared/ai";
import { hasKey } from "@easyswift/shared/i18n";
import { api, useAction, useApi, type Row } from "../lib/api";
import { useI18n, type I18n, type Key } from "../lib/i18n";
import { useCan } from "../lib/session";
import { Bars, Trend } from "./charts";
import { DataTable } from "./data-table";
import { MoneyInput } from "./form";
import { Area, Btn, btn, cn, Confirm, Dl, Field, Input, Load, Ltr, Modal, Note, Panel, Skel, Tag } from "./ui";
import { toast } from "./toast";

/** Company and product names, written the same in both languages. */
export const NAMES: Record<string, string> = { openai: "OpenAI", anthropic: "Anthropic Claude", gemini: "Google Gemini", workers_ai: "Cloudflare Workers AI", instagram_1: "Instagram", instagram_2: "Instagram", instagram: "Instagram", tiktok: "TikTok", whatsapp: "WhatsApp Cloud API" };
export const nameOf = (i: I18n, id: string) => NAMES[id] ?? (id === "brave" ? i.t("agt.con_search") : id === "local" ? i.t("agt.local") : id === "map" ? i.t("agt.con_map") : id === "routing" ? i.t("agt.con_routing") : id.startsWith("cap_") ? word(i, "cap", id.slice(4)) : id);
/** Text for a code the server sent. An unknown code is shown as it is rather than hidden. */
export const word = (i: I18n, group: string, code: string | null | undefined): string => { const k = `agt.${group}_${code}`; return code && hasKey(k) ? i.t(k as Key) : (code ?? "—"); };
export const why = (i: I18n, code: string | null | undefined) => (code ? (hasKey(`e.${code}`) ? i.t(`e.${code}` as Key) : code) : "");
export const modelName = (i: I18n, provider?: string | null, model?: string | null) => (provider === "local" ? i.t("agt.local") : [provider && nameOf(i, provider), model].filter(Boolean).join(" · "));
/** Provider charges are tiny, so amounts under a dirham keep four decimals. */
export const aed = (i: I18n, micros: number | null | undefined, rate = 36725) => { const v = ((micros ?? 0) * rate) / 1e10; return v === 0 || v >= 1 ? i.money(Math.round(v * 100)) : `${v.toFixed(4)} ${i.t("u.aed")}`; };

const TONES: Record<string, "good" | "warn" | "bad" | "mute" | "brand"> = { completed: "good", executed: "good", connected: "good", published: "good", indexed: "good", approved: "good", done: "good", running: "brand", planning: "brand", executing: "brand", verifying: "brand", created: "brand", queued: "brand", submitted: "brand", processing: "brand", sending: "brand", waiting_approval: "warn", pending: "warn", proposed: "warn", expired: "warn", development: "warn", unknown: "warn", failed: "bad", blocked: "bad", invalidated: "bad", error: "bad", rejected: "bad" };
export const St = ({ s }: { s: string }) => { const i = useI18n(); return <Tag tone={TONES[s] ?? "mute"}>{word(i, "st", s)}</Tag>; };

/* ── Markdown ── Built as React elements, so nothing a model writes can become markup. */
const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^\s)]+\)|https:\/\/[^\s)<>"]+|_[^_\n]+_)/g).map((p, k) => {
  if (!p) return null; const link = p.match(/^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/);
  if (link) return <a key={k} className="lnk underline" href={link[2]} target="_blank" rel="noreferrer nofollow">{link[1]}</a>; if (/^https:\/\//.test(p)) return <a key={k} dir="ltr" className="lnk break-all underline" href={p} target="_blank" rel="noreferrer nofollow">{p}</a>;
  if (p.length > 4 && p.startsWith("**") && p.endsWith("**")) return <strong key={k}>{p.slice(2, -2)}</strong>; if (p.length > 2 && p.startsWith("`") && p.endsWith("`")) return <code key={k} dir="ltr" className="rounded bg-sunk px-1 text-[0.9em]">{p.slice(1, -1)}</code>; if (k % 2 && p.startsWith("_")) return <em key={k}>{p.slice(1, -1)}</em>; return <Fragment key={k}>{p}</Fragment>;
});
export function Markdown({ text }: { text: string }) {
  const out: ReactNode[] = [], lines = text.split("\n"); let n = 0;
  while (n < lines.length) {
    const l = lines[n]!, key = n;
    if (/^```/.test(l)) { const code: string[] = []; n++; while (n < lines.length && !/^```/.test(lines[n]!)) code.push(lines[n++]!); n++; out.push(<pre key={key} dir="ltr" tabIndex={0} className="overflow-x-auto rounded-md bg-sunk p-3 text-sm">{code.join("\n")}</pre>); continue; }
    const h = l.match(/^(#{1,4})\s+(.*)$/); if (h) { out.push(<p key={key} role="heading" aria-level={Math.min(6, h[1]!.length + 2)} className={cn("font-semibold", h[1]!.length < 3 && "text-lg")}>{inline(h[2]!)}</p>); n++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[n + 1] ?? "")) { const cells = (s: string) => s.trim().slice(1, -1).split("|").map((c) => c.trim()), head = cells(l), rows: string[][] = []; n += 2; while (n < lines.length && /^\s*\|.*\|\s*$/.test(lines[n]!)) rows.push(cells(lines[n++]!)); out.push(<div key={key} tabIndex={0} role="group" className="overflow-x-auto"><table className="w-full text-start text-sm"><thead><tr className="border-b border-line">{head.map((c, k) => <th key={k} scope="col" className="px-2 py-1.5 text-start font-semibold">{inline(c)}</th>)}</tr></thead><tbody>{rows.map((r, k) => <tr key={k} className="border-b border-line last:border-0">{r.map((c, j) => <td key={j} className="px-2 py-1.5">{inline(c)}</td>)}</tr>)}</tbody></table></div>); continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) { const num = /^\s*\d/.test(l), items: string[] = []; while (n < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[n]!)) items.push(lines[n++]!.replace(/^\s*([-*•]|\d+[.)])\s+/, "")); const L = num ? "ol" : "ul"; out.push(<L key={key} className={cn("grid gap-1 ps-5", num ? "list-decimal" : "list-disc")}>{items.map((x, k) => <li key={k}>{inline(x)}</li>)}</L>); continue; }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(l)) { out.push(<hr key={key} className="border-line" />); n++; continue; }
    if (!l.trim()) { n++; continue; }
    const para: string[] = []; while (n < lines.length && lines[n]!.trim() && !/^(```|#{1,4}\s|\s*\||\s*([-*•]|\d+[.)])\s)/.test(lines[n]!)) para.push(lines[n++]!.replace(/^>\s?/, "")); if (!para.length) para.push(lines[n++]!); out.push(<p key={key} className="break-words whitespace-pre-line">{inline(para.join("\n"))}</p>);
  }
  return <div dir="auto" className="grid gap-2.5">{out}</div>;
}

/* ── Blocks ── */
type Of<T extends Block["type"]> = Extract<Block, { type: T }>;
const show = (i: I18n, v: unknown, f?: string): ReactNode => (v == null || v === "" ? "—" : typeof v !== "number" ? (hasKey(`o.${String(v)}`) ? i.o(String(v)) : f === "date" ? i.date(String(v)) : String(v)) : f === "money" ? i.money(v) : f === "percent" ? i.pct(v) : f === "minutes" ? i.mins(v) : f === "km" ? i.km(v * 1000) : f === "date" ? i.date(v) : i.num(v, Number.isInteger(v) ? 0 : 1));
const Basis = ({ b }: { b: string }) => { const i = useI18n(); return BASIS[b] ? <Tag tone={b === "projected" ? "warn" : "mute"}>{BASIS[b][i.lang === "en" ? 0 : 1]}</Tag> : null; };
function TableBlock({ b }: { b: Of<"table"> }) {
  const i = useI18n(), [all, set] = useState(false), rows = all ? b.rows : b.rows.slice(0, 12), note = i.lang === "ar" ? b.note_ar : b.note_en;
  return <Panel flush title={titleOf(b.title, i.lang)} actions={<Basis b={b.basis} />}><DataTable dense caption={titleOf(b.title, i.lang)} rows={rows.map((r, id) => ({ id, ...r }) as Row)} cols={b.columns.map((c, k) => ({ key: c.key, label: i.lang === "ar" ? c.label_ar : c.label_en, num: k > 0 && !!c.format && c.format !== "date", cell: (r: Row) => show(i, r[c.key] ?? r[`${c.key}_${i.lang}`], c.format ?? (["value", "previous"].includes(c.key) ? r._format : undefined)) }))} />
    {(b.rows.length > 12 || note) && <div className="grid gap-2 border-t border-line px-4 py-2.5 text-sm text-mute">{b.rows.length > 12 && !all && <button type="button" className="lnk justify-self-start font-semibold" onClick={() => set(true)}>{i.t("agt.more_rows", { n: b.rows.length })}</button>}{note && <p>{note}</p>}</div>}</Panel>;
}
function ChartBlock({ b }: { b: Of<"chart"> }) {
  const i = useI18n(), title = i.lang === "ar" ? b.title_ar : b.title_en, s0 = b.series[0]!, label = (r: Row) => { const v = String(r[b.x] ?? r[`${b.x}_${i.lang}`] ?? ""); return /^\d{4}-\d\d-\d\d$/.test(v) ? i.date(v) : v; }, dates = /^\d{4}-\d\d/.test(String((b.rows[0] as Row | undefined)?.[b.x] ?? "")), fmt = (f?: string) => (n: number) => String(show(i, n, f));
  if (b.kind === "bar" && b.series.length === 1 && !dates) return <Bars title={title} actions={<Basis b={b.basis} />} rows={(b.rows as Row[]).map((r, k) => ({ id: String(k), label: label(r), value: Number(r[s0.key] ?? 0) }))} fmt={fmt(s0.format)} />;
  return <Trend title={title} actions={<Basis b={b.basis} />} rows={b.rows as Row[]} x={label} axis={s0.format === "money" ? (n) => i.compact(n / 100) : undefined} series={b.series.map((s) => ({ key: s.key, label: i.lang === "ar" ? s.label_ar : s.label_en, kind: b.kind, fmt: fmt(s.format) }))} />;
}
function Assumptions({ b, conversation, onAgain }: { b: Of<"assumptions">; conversation: string; onAgain: (t: string) => void }) {
  const i = useI18n(), [v, set] = useState<Row>({}), save = useAction(() => api.put(`/ai/conversations/${conversation}/assumptions`, v), { quiet: false, done: () => onAgain(i.t("agt.assume_again")) }), any = Object.values(v).some((x) => typeof x === "number" && Number.isFinite(x));
  return <Panel title={i.t("agt.assume_title")} note={i.t("agt.assume_note")}><form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (any) save.run(); }}>{b.fields.map((f) => <Field key={f.key} label={i.lang === "ar" ? f.label_ar : f.label_en}>{(p) => f.unit === "money" ? <MoneyInput {...p} value={v[f.key] ?? null} onChange={(n) => set({ ...v, [f.key]: n })} /> : <Input {...p} type="number" min={0} step="any" dir="ltr" value={v[f.key] ?? ""} onChange={(e) => set({ ...v, [f.key]: e.target.value === "" ? null : Number(e.target.value) })} />}</Field>)}<Btn type="submit" kind="primary" busy={save.busy} disabled={!any} className="justify-self-start sm:col-span-2">{i.t("agt.assume_save")}</Btn></form></Panel>;
}
function ProjectBlock({ b }: { b: Of<"project"> }) {
  const i = useI18n(), q = useApi<Row>(`/ai/projects/${b.id}`), a = ((q.data?.assets ?? []) as Row[]).find((x) => x.id === q.data?.current_asset_id) ?? ((q.data?.assets ?? []) as Row[]).find((x) => x.kind === "image");
  return <Panel><div className="flex flex-wrap items-start gap-4">{q.isPending ? <Skel className="h-48 w-40" /> : a && /^image/.test(a.mime) ? <img src={`/api/files/${a.media_id}`} alt={b.title} className="max-h-72 rounded-md border border-line" loading="lazy" /> : a && /^video/.test(a.mime) ? <video src={`/api/files/${a.media_id}`} controls preload="metadata" className="max-h-72 rounded-md" /> : <span className="grid size-16 place-items-center rounded-md bg-sunk text-mute"><Clapperboard size={26} aria-hidden /></span>}
    <div className="grid min-w-48 flex-1 content-start gap-2"><b>{b.title}</b><p className="text-sm text-mute">{word(i, "k", b.kind)}</p>{b.kind === "video" && q.data && !a && <p className="text-sm">{i.t("agt.cs_no_video")}</p>}<div className="flex flex-wrap gap-2"><Link className={btn("primary", true)} to={`/ai/studio/${b.id}`}>{i.t("agt.open_project")}</Link>{a && <a className={btn("plain", true)} href={`/api/files/${a.media_id}`} download><Download size={15} aria-hidden />{i.t("agt.download")}</a>}</div></div></div></Panel>;
}
const FileIcon = ({ kind }: { kind: string }) => (/xlsx|csv/.test(kind) ? <FileSpreadsheet size={20} aria-hidden /> : /image/.test(kind) ? <Picture size={20} aria-hidden /> : <FileText size={20} aria-hidden />);
export function Blocks({ blocks, conversation, onAgain }: { blocks: Block[]; conversation: string; onAgain: (t: string) => void }) {
  const i = useI18n(); if (!blocks.length) return null;
  return <div className="mt-3 grid gap-3">{blocks.map((b, k) => { switch (b.type) {
    case "table": return b.rows.length ? <TableBlock key={k} b={b} /> : null;
    case "chart": return <ChartBlock key={k} b={b} />;
    case "assumptions": return <Assumptions key={k} b={b} conversation={conversation} onAgain={onAgain} />;
    case "project": return <ProjectBlock key={k} b={b} />;
    case "approval": return <Approval key={k} id={b.id} />;
    case "sources": return <Panel key={k} title={i.t("agt.sources")}><ol className="grid list-decimal gap-2 ps-5">{b.items.map((s) => <li key={s.url}><a className="lnk break-words" href={s.url} target="_blank" rel="noreferrer nofollow">{s.title}</a><span className="block text-sm text-mute"><Ltr>{new URL(s.url).hostname}</Ltr> · {i.t("agt.retrieved", { d: i.date(s.retrieved_at) })}{s.published && ` · ${i.t("agt.published_on", { d: s.published })}`}</span></li>)}</ol></Panel>;
    case "citations": return <p key={k} className="text-sm text-mute">{i.t("agt.from_docs")}: {b.items.map((x, n) => <Fragment key={n}>{n > 0 && i.sep}<Link className="lnk" to="/ai/knowledge">{x.title}</Link> <bdi>{x.locator}</bdi></Fragment>)}</p>;
    case "artifact": return b.media_id ? <a key={k} href={`/api/files/${b.media_id}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 hover:bg-sunk"><FileIcon kind={b.kind} /><span className="min-w-0 flex-1"><b className="block truncate">{b.title}</b><span className="text-sm text-mute">{i.t("agt.open_file")} · {b.kind.toUpperCase()}</span></span><Download size={17} aria-hidden /></a> : null;
    case "map": return <Link key={k} className={cn(btn("plain", true), "justify-self-start")} to={b.path.replace(/^\/app/, "")}><MapPin size={15} aria-hidden />{i.t("agt.open_map")}</Link>;
    case "links": return <div key={k} className="flex flex-wrap gap-2">{b.items.map((l) => <Link key={l.path} className={btn("plain", true)} to={l.path.replace(/^\/app/, "")}>{i.lang === "ar" ? l.label_ar : l.label_en}</Link>)}</div>;
  } })}</div>;
}

/* ── Approval card ── The exact text, file, account, people, cost and consequence. The button sends the hash of what is on screen. */
const NUMBERS = new Set(["min_inside", "min_outside", "credits", "valid_days", "max_vehicles", "seconds", "inactive_days"]), MONEY = new Set(["price_minor", "amount_minor"]);
export function Approval({ id, wide }: { id: string; wide?: boolean }) {
  const i = useI18n(), q = useApi<Row>(`/ai/approvals/${id}`, undefined, { refetchInterval: (x) => (["pending", "approved", "executing"].includes((x.state.data as Row | undefined)?.status) ? 4000 : false) });
  return <section aria-label={i.t("nav.ai_approvals")} className="rounded-lg border-2 border-line bg-panel"><Load q={q} skeleton={<div className="grid gap-3 p-4"><Skel /><Skel className="w-2/3" /></div>}>{(a) => <Card a={a} wide={wide} />}</Load></section>;
}
function Card({ a, wide }: { a: Row; wide?: boolean }) {
  const i = useI18n(), can = useCan(), p = a.preview as Row, open = a.status === "pending", bad = (p.checks as Row[] | undefined)?.some((c) => !c.ok), [ask, setAsk] = useState<"reject" | null>(null), [edit, setEdit] = useState(false), [more, setMore] = useState(false), title = i.lang === "ar" ? p.title_ar : p.title_en, over = useApi<Row>("/ai/overview", undefined, { staleTime: 60_000 }), rate = over.data?.rate_e4;
  const decide = useAction((b: Row, _k) => api.post(`/ai/approvals/${a.id}/decide`, { hash: a.payload_hash, ...b }), { done: (_r, b) => toast(i.t(b.decision === "approve" ? "agt.approved_toast" : "agt.rejected_toast")) }), back = useAction(() => api.post(`/ai/approvals/${a.id}/cancel`));
  const editable = (a.editable as string[]).filter((k) => hasKey(`agt.in_${k}`)), res = a.result as Row | null;
  return <><header className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-3"><div className="min-w-0"><p className="flex items-center gap-1.5 text-sm text-mute"><ShieldCheck size={15} aria-hidden />{word(i, "act", String(a.action).replaceAll(".", "_"))}</p><h3 className="text-base">{title}</h3></div><St s={a.status} /></header>
    <div className={cn("grid gap-4 p-4", wide && p.media_id && "lg:grid-cols-[auto_1fr]")}>{p.media_id && (/^video/.test(p.mime ?? "") ? <video src={`/api/files/${p.media_id}`} controls preload="metadata" className="max-h-80 rounded-md" /> : <img src={`/api/files/${p.media_id}`} alt={title} className="max-h-80 rounded-md border border-line" loading="lazy" />)}<div className="grid content-start gap-4">
      {p.content?.length > 0 && <dl className="grid gap-3">{(p.content as Row[]).map((c, k) => <div key={k}><dt className="text-sm text-mute">{hasKey(`agt.lab_${c.label}`) ? word(i, "lab", c.label) : hasKey(`f.${c.label}`) ? i.t(`f.${c.label}` as Key) : c.label}</dt><dd dir="auto" className={cn("break-words whitespace-pre-wrap", ["caption", "WhatsApp"].includes(c.label) || c.text.length > 90 ? "mt-1 max-h-64 overflow-y-auto rounded-md bg-sunk px-3 py-2" : "font-semibold")}>{c.label === "privacy" ? word(i, "priv", c.text) : c.text}</dd></div>)}</dl>}
      <Dl rows={[p.account && [i.t("agt.account"), <Ltr key="a">{p.account}</Ltr>], p.recipient_count != null && [i.t("agt.recipients"), <span key="r">{i.t("agt.recipients_n", { n: p.recipient_count })} <button type="button" className="lnk text-sm" onClick={() => setMore(true)}>{i.t("agt.show_recipients")}</button></span>], p.cost_micros !== undefined && !(p.cost_micros === 0) && [i.t(p.cost_note === "cap" ? "agt.max_cost" : "agt.est_cost"), p.cost_micros == null ? <span key="c" className="text-warn">{i.t("agt.cost_unknown")}</span> : <b key="c">{aed(i, p.cost_micros, rate)}</b>], a.reason && [i.t("agt.app_why"), why(i, a.reason)], open && [i.t("agt.expires"), i.dateTime(a.expires_at)], wide && [i.t("agt.requested_by"), a.requester], a.decider && [i.t("agt.decided_by"), `${a.decider} · ${i.dateTime(a.decided_at)}`]]} />
      {(p.checks as Row[])?.length > 0 && <ul aria-label={i.t("agt.checks")} className={cn("grid gap-1 text-sm", wide && "sm:grid-cols-2")}>{(p.checks as Row[]).map((c) => <li key={c.code} className={cn("flex items-start gap-2", !c.ok && "font-semibold text-bad")}>{c.ok ? <Tick size={16} className="mt-0.5 shrink-0 text-good" aria-label={i.t("u.yes")} /> : <X size={16} className="mt-0.5 shrink-0" aria-label={i.t("u.no")} />}<span>{word(i, "chk", c.code)}{!c.ok && c.detail != null && c.detail !== "" && <span className="font-normal"> ({String(c.detail).split(",").map((d) => (hasKey(`agt.prob_${d}`) ? word(i, "prob", d) : hasKey(`agt.claim_${d}`) ? word(i, "claim", d) : hasKey(`o.${d}`) ? i.o(d) : d)).join(i.sep)})</span>}</span></li>)}</ul>}
      {open && <p className="flex gap-2 text-sm"><CircleAlert size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden />{i.lang === "ar" ? p.impact_ar : p.impact_en}</p>}
      {res && !res.ok && <Note tone="bad">{why(i, res.code)}</Note>}{res?.ok && res.media_id && <a className={cn(btn("plain", true), "justify-self-start")} href={`/api/files/${res.media_id}`}><Download size={15} aria-hidden />{i.t("agt.open_file")}</a>}
      {open && (can("ai.approve") ? bad && <Note tone="warn">{i.t("agt.check_failed")}</Note> : <Note>{i.t("agt.app_owner_only")}</Note>)}</div></div>
    {open && <footer className="flex flex-wrap gap-2 border-t border-line px-4 py-3">{can("ai.approve") && <><Btn kind="primary" busy={decide.busy} disabled={bad} icon={<Tick size={16} />} onClick={() => decide.run({ decision: "approve" })}>{i.t("agt.approve")}</Btn><Btn onClick={() => setAsk("reject")}>{i.t("agt.reject")}</Btn></>}{editable.length > 0 && <Btn kind="quiet" icon={<Pencil size={15} />} onClick={() => setEdit(true)}>{i.t("agt.edit_request")}</Btn>}{!can("ai.approve") && <Btn busy={back.busy} onClick={() => back.run()}>{i.t("agt.withdraw")}</Btn>}</footer>}
    <Confirm open={ask === "reject"} onClose={() => setAsk(null)} title={i.t("agt.reject")} body={title} action={i.t("agt.reject")} danger busy={decide.busy} onYes={() => { decide.run({ decision: "reject" }); setAsk(null); }} />
    {more && <Modal open onClose={() => setMore(false)} title={i.t("agt.recipients")}><ul className="grid max-h-96 gap-1.5 overflow-y-auto">{(p.recipients as Row[] | undefined)?.map((r) => <li key={r.id}><Link className="lnk" to={`/customers/${r.id}`}>{r.name}</Link>{r.language && <span className="ms-2 text-sm text-mute">{i.o(r.language)}</span>}</li>)}</ul>{p.excluded && Object.keys(p.excluded).length > 0 && <><h3 className="mt-5 mb-2 text-base">{i.t("agt.left_out")}</h3><Dl rows={Object.entries(p.excluded as Record<string, number>).map(([k, n]) => [word(i, "left", k), i.num(n)])} /></>}</Modal>}
    {edit && <Edit a={a} fields={editable} rate={rate ?? 36725} onClose={() => setEdit(false)} />}</>;
}
function Edit({ a, fields, rate, onClose }: { a: Row; fields: string[]; rate: number; onClose: () => void }) {
  const i = useI18n(), first = Object.fromEntries(fields.map((k) => [k, k === "cap_micros" ? Math.round((a.input[k] * rate) / 1e8) : typeof a.input[k] === "object" ? JSON.stringify(a.input[k]) : (a.input[k] ?? (k === "caption" ? (a.preview.content as Row[]).find((c) => c.label === "caption")?.text : ""))])), [v, set] = useState<Row>(first);
  const typed = (k: string) => (k === "cap_micros" ? Math.floor((v[k] * 1e8) / rate) : k === "value" && typeof a.input.value !== "string" ? (() => { try { return JSON.parse(String(v[k])) as unknown; } catch { return v[k] as unknown; } })() : v[k]);
  const save = useAction(() => api.patch(`/ai/approvals/${a.id}`, Object.fromEntries(fields.filter((k) => v[k] !== first[k]).map((k) => [k, typed(k)]))), { ok: "u.saved", done: onClose }), dirty = fields.some((k) => v[k] !== first[k]);
  return <Modal open onClose={onClose} title={i.t("agt.edit_request")} footer={<><Btn onClick={onClose}>{i.t("u.cancel")}</Btn><Btn kind="primary" busy={save.busy} disabled={!dirty} onClick={() => save.run()}>{i.t("u.save")}</Btn></>}><div className="grid gap-4"><Note>{i.t("agt.edit_note")}</Note>{fields.map((k) => <Field key={k} label={word(i, "in", k)}>{(p) => MONEY.has(k) || k === "cap_micros" ? <MoneyInput {...p} value={v[k]} onChange={(n) => set({ ...v, [k]: n })} /> : ["text", "caption", "prompt", "reason"].includes(k) ? <Area {...p} rows={k === "reason" ? 2 : 7} dir="auto" value={v[k] ?? ""} onChange={(e) => set({ ...v, [k]: e.target.value })} /> : <Input {...p} dir="auto" type={NUMBERS.has(k) ? "number" : k === "effective_from" ? "date" : "text"} value={v[k] ?? ""} onChange={(e) => set({ ...v, [k]: NUMBERS.has(k) ? Number(e.target.value) : e.target.value })} />}</Field>)}</div></Modal>;
}
export const CopyBtn = ({ text }: { text: string }) => { const i = useI18n(); return <Btn small kind="quiet" icon={<Copy size={14} />} onClick={() => void navigator.clipboard.writeText(text).then(() => toast(i.t("agt.copied")))} aria-label={i.t("agt.copy")} title={i.t("agt.copy")} />; };
export const Out = ({ href, children }: { href: string; children: ReactNode }) => <a className="lnk inline-flex items-center gap-1" href={href} target="_blank" rel="noreferrer">{children}<ExternalLink size={13} aria-hidden /></a>;
