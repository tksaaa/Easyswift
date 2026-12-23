import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, useAction, useApi } from "../lib/api";
import { errorText, fieldErrors, fieldMessage } from "../lib/errors";
import { useI18n } from "../lib/i18n";
import { Btn, Field, Input, Note } from "../components/ui";

function Frame({ title, children }: { title: string; children: ReactNode }) {
  const i = useI18n();
  return <main className="grid min-h-dvh bg-panel lg:grid-cols-[1.1fr_1fr]"><div className="hidden place-items-center bg-nav p-10 lg:grid"><img src="/brand/logo-512.webp" alt={i.t("brand")} width={400} height={400} className="w-[min(70%,26rem)]" /></div>
    <div className="mx-auto flex w-full max-w-md flex-col justify-center gap-6 px-6 py-10"><div className="flex items-center justify-between"><img src="/brand/logo-180.png" alt={i.t("brand")} width={64} height={64} className="rounded-full lg:invisible" /><button type="button" lang={i.lang === "ar" ? "en" : "ar"} className="lnk min-h-10 font-semibold" onClick={() => i.setLang(i.lang === "ar" ? "en" : "ar")}>{i.lang === "ar" ? "English" : "العربية"}</button></div><h1 className="text-[1.7rem] leading-tight">{title}</h1>{children}</div></main>;
}
export function Login({ area }: { area: "app" | "team" }) {
  const i = useI18n(), qc = useQueryClient(), st = useApi<{ needs_setup: boolean }>("/auth/status"), [v, set] = useState({ email: "", password: "", token: "", name: "" }), setup = area === "app" && st.data?.needs_setup;
  const a = useAction(() => (setup ? api.post("/auth/setup", { ...v, email: v.email.trim() }) : api.post("/auth/login", { email: v.email, password: v.password })), { quiet: true, done: () => void qc.resetQueries({ queryKey: ["/auth/me"] }) }), bad = fieldErrors(a.error), err = (k: string) => (bad[k] ? (k === "password" ? i.t("u.password_rule") : fieldMessage(i, bad[k]!)) : undefined);
  return <Frame title={i.t(setup ? "u.setup_title" : area === "team" ? "u.team_title" : "u.login_title")}>{setup && <Note>{i.t("u.setup_note")}</Note>}{a.error && <div role="alert"><Note tone="bad">{errorText(i, a.error)}</Note></div>}
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); a.run(); }}>{setup && <><Field label={i.t("u.setup_token")} hint={i.t("u.setup_token_hint")} error={err("token")} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete="off" value={v.token} onChange={(e) => set({ ...v, token: e.target.value })} />}</Field><Field label={i.t("f.name")} error={err("name")} required>{(p) => <Input {...p} autoComplete="name" value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} />}</Field></>}
      <Field label={i.t("f.email")} error={err("email")} required>{(p) => <Input {...p} type="email" dir="ltr" autoComplete="username" value={v.email} onChange={(e) => set({ ...v, email: e.target.value })} />}</Field>
      <Field label={i.t("f.password")} hint={setup ? i.t("u.password_rule") : undefined} error={err("password")} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete={setup ? "new-password" : "current-password"} value={v.password} onChange={(e) => set({ ...v, password: e.target.value })} />}</Field>
      <Btn kind="primary" type="submit" busy={a.busy} className="min-h-11">{i.t(setup ? "u.setup_do" : "u.sign_in")}</Btn>{!setup && <p className="text-sm text-mute">{i.t("u.forgot")}</p>}</form></Frame>;
}
export function PasswordForm({ onDone }: { onDone?: () => void }) {
  const i = useI18n(), [v, set] = useState({ current: "", next: "", again: "" }), mismatch = !!v.again && v.next !== v.again;
  const a = useAction(() => api.post("/auth/password", { current: v.current, next: v.next }), { ok: "u.password_saved", quiet: true, done: () => { set({ current: "", next: "", again: "" }); onDone?.(); } });
  return <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!mismatch) a.run(); }}>{a.error && <div role="alert"><Note tone="bad">{a.error.code === "validation" ? i.t("u.password_rule") : errorText(i, a.error)}</Note></div>}
    <Field label={i.t("u.password_current")} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete="current-password" value={v.current} onChange={(e) => set({ ...v, current: e.target.value })} />}</Field><Field label={i.t("u.password_new")} hint={i.t("u.password_rule")} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete="new-password" value={v.next} onChange={(e) => set({ ...v, next: e.target.value })} />}</Field><Field label={i.t("u.password_again")} error={mismatch ? i.t("u.password_mismatch") : undefined} required>{(p) => <Input {...p} type="password" dir="ltr" autoComplete="new-password" value={v.again} onChange={(e) => set({ ...v, again: e.target.value })} />}</Field><Btn kind="primary" type="submit" className="justify-self-start" busy={a.busy} disabled={!v.current || v.next.length < 12 || v.next !== v.again}>{i.t("u.password_change")}</Btn></form>;
}
export function ChangePassword({ forced }: { forced?: boolean }) { const i = useI18n(), qc = useQueryClient(); return <Frame title={i.t("u.password_first")}>{forced && <Note>{i.t("u.password_first_note")}</Note>}<PasswordForm onDone={() => void qc.resetQueries()} /></Frame>; }
