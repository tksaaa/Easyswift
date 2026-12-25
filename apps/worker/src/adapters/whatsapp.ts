import type { Env } from "../env";
import { readLimited, timingSafeEqual } from "../lib";

export interface Outgoing { to: string; type: "text" | "template" | "document"; body?: string; template?: { name: string; language: string; params: string[] }; document?: { bytes: ArrayBuffer; filename: string; mime: string } }
export type SendResult = { ok: true; provider_id: string } | { ok: false; retry: boolean; code: string };
export interface WhatsAppAdapter {
  name: "meta" | "dev";
  send(m: Outgoing): Promise<SendResult>;
  media(id: string): Promise<{ bytes: ArrayBuffer; mime: string } | null>;
  health(): Promise<{ ok: boolean; detail: string }>;
}

/** Official Meta Cloud API. */
export function metaAdapter(env: Env, f: typeof fetch = fetch): WhatsAppAdapter {
  const base = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION || "v23.0"}`, auth = { authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` };
  const call = (path: string, init: RequestInit = {}) => f(`${base}/${path}`, { ...init, headers: { ...auth, ...init.headers }, signal: AbortSignal.timeout(15_000) });
  return {
    name: "meta",
    async send(m) {
      let content: Record<string, unknown>;
      if (m.type === "document" && m.document) {
        const fd = new FormData(); fd.set("messaging_product", "whatsapp"); fd.set("type", m.document.mime); fd.set("file", new File([m.document.bytes], m.document.filename, { type: m.document.mime }));
        const up = await call(`${env.WHATSAPP_PHONE_NUMBER_ID}/media`, { method: "POST", body: fd }); if (!up.ok) return failure(up);
        content = { type: "document", document: { id: ((await up.json()) as { id: string }).id, filename: m.document.filename, caption: m.body } };
      } else if (m.type === "template" && m.template) content = { type: "template", template: { name: m.template.name, language: { code: m.template.language }, components: m.template.params.length ? [{ type: "body", parameters: m.template.params.map((text) => ({ type: "text", text })) }] : [] } };
      else content = { type: "text", text: { body: m.body, preview_url: false } };
      const r = await call(`${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: m.to.replace("+", ""), ...content }) });
      if (!r.ok) return failure(r);
      const id = ((await r.json()) as { messages?: { id: string }[] }).messages?.[0]?.id;
      return id ? { ok: true, provider_id: id } : { ok: false, retry: false, code: "no_message_id" };
    },
    async media(id) {
      if (!/^\d+$/.test(id)) return null;
      const r = await call(id); if (!r.ok) return null;
      const d = (await r.json()) as { url: string; mime_type: string; file_size: number }, u = new URL(d.url);
      if (u.protocol !== "https:" || !/(^|\.)(fbsbx\.com|facebook\.com|whatsapp\.net)$/.test(u.hostname) || d.file_size > 16_000_000) return null;
      const b = await f(u, { headers: auth, redirect: "manual", signal: AbortSignal.timeout(20_000) }); return b.ok ? { bytes: (await readLimited(b, 16_000_000)).buffer, mime: d.mime_type } : null;
    },
    async health() { try { const r = await call(`${env.WHATSAPP_PHONE_NUMBER_ID}?fields=quality_rating,verified_name`); return { ok: r.ok, detail: r.ok ? "reachable" : `http_${r.status}` }; } catch { return { ok: false, detail: "unreachable" }; } },
  };
}
async function failure(r: Response): Promise<SendResult> { let code = `http_${r.status}`; try { const e = (await r.json()) as { error?: { code?: number } }; if (e.error?.code) code = `meta_${e.error.code}`; } catch { /* body was not JSON */ } return { ok: false, retry: r.status === 429 || r.status >= 500, code }; }

/** Never leaves the machine. Text containing #fail or #retry exercises the error paths. */
const PIXEL = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0)).buffer;
export const devAdapter: WhatsAppAdapter = {
  name: "dev",
  async send(m) { if (m.body?.includes("#fail")) return { ok: false, retry: false, code: "dev_failed" }; if (m.body?.includes("#retry")) return { ok: false, retry: true, code: "dev_unavailable" }; return { ok: true, provider_id: "dev." + crypto.randomUUID() }; },
  async media() { return { bytes: PIXEL, mime: "image/png" }; },
  async health() { return { ok: true, detail: "development adapter: nothing is sent" }; },
};
export const whatsapp = (env: Env): WhatsAppAdapter | null => (env.WHATSAPP_ADAPTER === "meta" ? metaAdapter(env) : env.WHATSAPP_ADAPTER === "dev" && env.APP_ENV !== "production" ? devAdapter : null);

export async function sign(secret: string, body: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return "sha256=" + [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const verifySignature = async (secret: string | undefined, body: string, header: string | undefined) => !!secret && !!header && timingSafeEqual(await sign(secret, body), header);

export interface WaMessage { id: string; from: string; timestamp: string; type: string; text?: { body: string }; location?: { latitude: number; longitude: number; name?: string; address?: string }; image?: WaMedia; document?: WaMedia; audio?: WaMedia; video?: WaMedia; interactive?: { button_reply?: { title: string }; list_reply?: { title: string } }; button?: { text: string }; to?: string; revoke?: { original_message_id: string }; edit?: { original_message_id: string } }
export interface WaHistory { with: string; messages: WaMessage[] }
interface WaMedia { id: string; mime_type?: string; caption?: string }
export type WaEvent = { key: string; kind: "message" | "echo"; name?: string; message: WaMessage } | { key: string; kind: "history"; history: WaHistory } | { key: string; kind: "contact"; contact: { phone: string; name: string } } | { key: string; kind: "sync"; sync: { progress: number | null; declined?: boolean } } | { key: string; kind: "unlink"; unlink: { account: string; at: number | null } } | { key: string; kind: "status"; status: { id: string; status: string; timestamp: string; errors?: { code: number }[] } };
/** Splits a delivery into independent events, each with the key that makes processing it twice harmless. */
export function parseWebhook(p: unknown, phoneNumberId: string | undefined): WaEvent[] {
  const out: WaEvent[] = [], root = p as { object?: string; entry?: { id?: string; time?: number; changes?: { field?: string; value?: Record<string, unknown> }[] }[] };
  if (root?.object !== "whatsapp_business_account" || !Array.isArray(root.entry)) return out;
  for (const e of root.entry) for (const ch of e.changes ?? []) {
    const v = (ch.value ?? {}) as { metadata?: { phone_number_id?: string }; contacts?: { wa_id: string; profile?: { name?: string } }[]; messages?: WaMessage[]; statuses?: { id: string; status: string; timestamp: string; errors?: { code: number }[] }[]; message_echoes?: WaMessage[]; event?: string; waba_info?: { waba_id?: string }; history?: { metadata?: { phase?: number; chunk_order?: number; progress?: number }; errors?: { code?: number }[]; threads?: { id?: string; context?: { wa_id?: string }; messages?: WaMessage[] }[] }[]; state_sync?: { type?: string; action?: string; contact?: { full_name?: string; first_name?: string; phone_number?: string }; metadata?: { timestamp?: string } }[] };
    if (ch.field === "account_update") { // the owner disconnected the platform from the phone app; this event names the account, not the number
      const account = v.waba_info?.waba_id ?? e.id; if (v.event === "PARTNER_REMOVED" && account) out.push({ key: `unlink:${account}:${e.time ?? ""}`, kind: "unlink", unlink: { account, at: e.time ? e.time * 1000 : null } }); continue;
    }
    if (phoneNumberId && v.metadata?.phone_number_id !== phoneNumberId) continue;
    if (ch.field === "history") { // photos of old chats arrive on their own, shaped like live messages. They are still old and must never be acted on.
      for (const m of [...(v.messages ?? []), ...(v.message_echoes ?? [])]) { const who = v.messages?.includes(m) ? m.from : (m.to ?? v.contacts?.[0]?.wa_id); if (m.id && who) out.push({ key: `hist:${m.id}:${m.type}`, kind: "history", history: { with: who, messages: [m] } }); }
      for (const h of v.history ?? []) {
        const x = h.metadata, declined = !!h.errors?.length && !h.threads?.length; if (x || declined) out.push({ key: `hsync:${declined ? "declined" : `${x!.phase}:${x!.chunk_order}:${x!.progress}`}:${h.threads?.[0]?.messages?.[0]?.id ?? ""}`, kind: "sync", sync: { progress: x?.progress ?? null, ...(declined ? { declined } : {}) } });
      }
      delete v.messages; delete v.message_echoes;
    }
    for (const m of v.messages ?? []) if (m.id && m.from) out.push({ key: `msg:${m.id}`, kind: "message", name: v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name, message: m });
    for (const m of v.message_echoes ?? []) { // sent from the phone app while coexisting
      const to = m.to ?? v.contacts?.[0]?.wa_id; if (m.id && (to || m.revoke || m.edit)) out.push({ key: `echo:${m.id}`, kind: "echo", message: { ...m, to } });
    }
    for (const h of v.history ?? []) for (const t of h.threads ?? []) for (let i = 0, who = t.context?.wa_id ?? t.id; who && i < (t.messages?.length ?? 0); i += 40) { // small parts, so one long chat cannot hold up the rest
      const messages = t.messages!.slice(i, i + 40).filter((m) => m.id); if (messages.length) out.push({ key: `hist:${messages[0]!.id}:${messages.length}`, kind: "history", history: { with: who, messages } });
    }
    for (const x of v.state_sync ?? []) { const phone = x.contact?.phone_number, name = (x.contact?.full_name || x.contact?.first_name)?.trim(); if (x.type === "contact" && x.action === "add" && phone && name) out.push({ key: `ct:${phone.replace(/\D/g, "")}:${x.metadata?.timestamp ?? ""}`, kind: "contact", contact: { phone, name } }); }
    for (const s of v.statuses ?? []) if (s.id && s.status) out.push({ key: `st:${s.id}:${s.status}`, kind: "status", status: s });
  }
  return out;
}
