import { ArrowRight, Eye, EyeOff, Languages, LockKeyhole } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, useAction, useApi } from "../lib/api";
import { errorText, fieldErrors, fieldMessage } from "../lib/errors";
import { useI18n } from "../lib/i18n";
import { Btn, Field, Input, Note } from "../components/ui";

function Frame({ title, children, team = false }: { title: string; children: ReactNode; team?: boolean }) {
  const i = useI18n();
  return <main className="entry">
    <aside className="entry-photo" aria-hidden="true">
      <img src="/hero.webp" alt="" />
      <div><span>{i.t("site.place")}</span><p>{i.t(team ? "office.team_headline" : "office.headline")}</p></div>
    </aside>
    <div className="entry-form">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 font-semibold"><img src="/brand/logo-180.png" alt={i.t("brand")} width={62} height={62} className="rounded-full" />{i.t(team ? "office.team" : "office.portal")}</div>
        <button type="button" lang={i.rtl ? "en" : "ar"} className="flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-ink" onClick={() => i.setLang(i.rtl ? "en" : "ar")}><Languages size={17} aria-hidden />{i.rtl ? "English" : "العربية"}</button>
      </div>
      <div><h1 className="text-3xl font-bold">{title}</h1>{!team && title === i.t("u.login_title") && <p className="mt-2 text-mute">{i.t("office.login")}</p>}</div>
      {children}
    </div>
  </main>;
}
export function Login({ area }: { area: "app" | "team" }) {
  const i = useI18n(), qc = useQueryClient(), [show, setShow] = useState(false), st = useApi<{ needs_setup: boolean }>("/auth/status"), [v, set] = useState({ email: "", password: "", token: "", name: "" }), setup = area === "app" && st.data?.needs_setup;
  const a = useAction(() => (setup ? api.post("/auth/setup", { ...v, email: v.email.trim() }) : api.post("/auth/login", { email: v.email, password: v.password })), { quiet: true, done: () => void qc.resetQueries({ queryKey: ["/auth/me"] }) }), bad = fieldErrors(a.error), err = (k: string) => (bad[k] ? (k === "password" ? i.t("u.password_rule") : fieldMessage(i, bad[k]!)) : undefined);
  return <Frame team={area === "team"} title={i.t(setup ? "u.setup_title" : area === "team" ? "u.team_title" : "u.login_title")}>{setup && <Note>{i.t("u.setup_note")}</Note>}{a.error && <div role="alert"><Note tone="bad">{errorText(i, a.error)}</Note></div>}
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); a.run(); }}>{setup && <><Field label={i.t("u.setup_token")} hint={i.t("u.setup_token_hint")} error={err("token")} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete="off" value={v.token} onChange={(e) => set({ ...v, token: e.target.value })} />}</Field><Field label={i.t("f.name")} error={err("name")} required>{(p) => <Input {...p} autoComplete="name" value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} />}</Field></>}
      <Field label={i.t("f.email")} error={err("email")} required>{(p) => <Input {...p} type="email" dir="ltr" autoComplete="username" value={v.email} onChange={(e) => set({ ...v, email: e.target.value })} />}</Field>
      <Field label={i.t("f.password")} hint={setup ? i.t("u.password_rule") : undefined} error={err("password")} required>{(p) => <div className="relative"><Input {...p} type={show ? "text" : "password"} className={i.rtl ? "ps-12" : "pe-12"} dir="ltr" autoComplete={setup ? "new-password" : "current-password"} value={v.password} onChange={(e) => set({ ...v, password: e.target.value })} /><button type="button" className="absolute inset-y-0 end-0 grid w-12 place-items-center text-mute" aria-label={i.t(show ? "office.hide" : "office.show")} onClick={() => setShow(!show)}>{show ? <EyeOff size={19} /> : <Eye size={19} />}</button></div>}</Field>
      <Btn kind="primary" type="submit" busy={a.busy} className="min-h-12" icon={<ArrowRight size={19} className="rtl:rotate-180" />}>{i.t(setup ? "u.setup_do" : "u.sign_in")}</Btn>{!setup && <p className="flex items-start gap-2 text-sm text-mute"><LockKeyhole size={16} aria-hidden className="mt-0.5 shrink-0" />{i.t("u.forgot")}</p>}</form></Frame>;
}
export function PasswordForm({ onDone }: { onDone?: () => void }) {
  const i = useI18n(), [v, set] = useState({ current: "", next: "", again: "" }), mismatch = !!v.again && v.next !== v.again;
  const a = useAction(() => api.post("/auth/password", { current: v.current, next: v.next }), { ok: "u.password_saved", quiet: true, done: () => { set({ current: "", next: "", again: "" }); onDone?.(); } });
  return <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!mismatch) a.run(); }}>{a.error && <div role="alert"><Note tone="bad">{a.error.code === "validation" ? i.t("u.password_rule") : errorText(i, a.error)}</Note></div>}
    <Field label={i.t("u.password_current")} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete="current-password" value={v.current} onChange={(e) => set({ ...v, current: e.target.value })} />}</Field><Field label={i.t("u.password_new")} hint={i.t("u.password_rule")} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete="new-password" value={v.next} onChange={(e) => set({ ...v, next: e.target.value })} />}</Field><Field label={i.t("u.password_again")} error={mismatch ? i.t("u.password_mismatch") : undefined} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete="new-password" value={v.again} onChange={(e) => set({ ...v, again: e.target.value })} />}</Field><Btn kind="primary" type="submit" className="justify-self-start" busy={a.busy} disabled={!v.current || v.next.length < 12 || v.next !== v.again}>{i.t("u.password_change")}</Btn></form>;
}
export function ChangePassword({ forced }: { forced?: boolean }) { const i = useI18n(), qc = useQueryClient(); return <Frame title={i.t("u.password_first")}>{forced && <Note>{i.t("u.password_first_note")}</Note>}<PasswordForm onDone={() => void qc.resetQueries()} /></Frame>; }
