import { MonitorSmartphone } from "lucide-react";
import { NOTIFICATION_CATEGORIES } from "@easyswift/shared/notifications";
import { api, useAction, useApi, type Row } from "../lib/api";
import { useI18n, type Key } from "../lib/i18n";
import { useSession } from "../lib/session";
import { Btn, Check, Dl, Load, Ltr, Page, Panel, Tag } from "../components/ui";
import { PasswordForm } from "./auth";

const device = (ua: string | null) => { const s = ua ?? "", os = /iPhone|iPad/.test(s) ? "iOS" : /Android/.test(s) ? "Android" : /Windows/.test(s) ? "Windows" : /Mac/.test(s) ? "macOS" : /Linux/.test(s) ? "Linux" : "—", b = /Edg\//.test(s) ? "Edge" : /Chrome\//.test(s) ? "Chrome" : /Firefox\//.test(s) ? "Firefox" : /Safari\//.test(s) ? "Safari" : ""; return `${b} ${os}`.trim(); };
export function Account() {
  const i = useI18n(), s = useSession(), q = useApi<{ rows: Row[] }>("/auth/sessions"), prefs = useApi<{ muted: string[] }>("/notifications/prefs");
  const drop = useAction((id: string) => api.del(`/auth/sessions/${id}`), { ok: "u.saved" }), mute = useAction((v: { category: string; enabled: boolean }) => api.put("/notifications/prefs", v)), lang = useAction((locale: "ar" | "en") => api.patch("/auth/me", { locale }), { ok: "u.saved" });
  return <Page title={i.t("u.account")}><div className="grid items-start gap-5 lg:grid-cols-2"><Panel title={s.user.name}><Dl rows={[[i.t("f.email"), <Ltr key="e">{s.user.email}</Ltr>], [i.t("f.roles"), s.user.roles.map((r) => i.t(`role.${r}` as Key)).join(i.sep)], [i.t("f.language"), <span key="l" className="flex gap-2">{(["ar", "en"] as const).map((l) => <Btn key={l} small kind={i.lang === l ? "primary" : "plain"} onClick={() => { i.setLang(l); lang.run(l); }}>{i.o(l)}</Btn>)}</span>]]} /></Panel>
    <Panel title={i.t("u.password_change")}><PasswordForm /></Panel>
    <Panel title={i.t("u.devices")} flush><Load q={q}>{(d) => <ul className="divide-y divide-line border-t border-line">{d.rows.map((x) => <li key={x.id} className="flex items-center gap-3 px-4 py-3"><MonitorSmartphone size={18} aria-hidden className="text-mute" /><span className="flex-1"><Ltr>{device(x.user_agent)}</Ltr><span className="block text-sm text-mute">{i.ago(x.last_seen_at)}</span></span>{x.current ? <Tag tone="good">{i.t("u.this_device")}</Tag> : <Btn small busy={drop.busy} onClick={() => drop.run(x.id)}>{i.t("u.sign_out")}</Btn>}</li>)}</ul>}</Load></Panel>
    <Panel title={i.t("u.notif_prefs")}><Load q={prefs}>{(d) => <div className="grid sm:grid-cols-2">{NOTIFICATION_CATEGORIES.map((c) => <Check key={c} label={i.t(`nc.${c}` as Key)} checked={!d.muted.includes(c)} onChange={(e) => mute.run({ category: c, enabled: e.target.checked })} />)}</div>}</Load></Panel></div></Page>;
}
