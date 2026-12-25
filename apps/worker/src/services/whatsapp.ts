import { validCoords } from "@easyswift/shared/geo";
import { normalizePhone } from "@easyswift/shared/phone";
import { parseWebhook, whatsapp, type WaEvent, type WaHistory, type WaMessage } from "../adapters/whatsapp";
import { ApiError, audit, bad, batch, conflict, insert, log, notFound, one, run, st, systemCtx, uid, update, type Ctx, type Row } from "../lib";
import type { Env } from "../env";
import { touched } from "./chats";
import { applySync, applyUnlink, linkedAt } from "./whatsapp-sync";
import { onCustomer, onStaff, onWithdrawn } from "./automation";
import { storeMedia } from "./media";
import { notice, notify } from "./notify";
import { health } from "./health";

export const WINDOW_MS = 24 * 3600_000;
export const windowOpen = (conv: Row, now: number) => !!conv.last_inbound_at && now - conv.last_inbound_at < WINDOW_MS;

/** Store first, acknowledge second. If queueing fails the row is still pending and the sweeper picks it up. */
export async function acceptWebhook(c: Ctx, payload: unknown): Promise<number> {
  const events = parseWebhook(payload, c.env.WHATSAPP_ADAPTER === "meta" ? c.env.WHATSAPP_PHONE_NUMBER_ID : undefined);
  if (!events.length) return 0;
  const rows = events.map((e) => ({ id: uid("evt"), key: e.key, e }));
  const res = await batch(c.env, rows.map((r) => insert(c.env, "webhook_events", { id: r.id, received_at: c.now, provider: "whatsapp", event_key: r.key, payload: JSON.stringify(r.e), correlation_id: c.cid }, "ON CONFLICT DO NOTHING")));
  const fresh = rows.filter((_, i) => res[i]!.meta.changes > 0);
  try { for (let i = 0; i < fresh.length; i += 100) await c.env.JOBS.sendBatch(fresh.slice(i, i + 100).map((r) => ({ body: { kind: "webhook" as const, id: r.id } }))); } catch { log("warn", "queue_unavailable", { cid: c.cid }); }
  return fresh.length;
}
export async function processWebhook(env: Env, id: string) {
  const w = await one(env, "SELECT * FROM webhook_events WHERE id=?", id); if (!w || w.status === "done" || w.status === "dead") return;
  const c = systemCtx(env, w.correlation_id ?? undefined);
  try {
    const e = JSON.parse(w.payload) as WaEvent;
    // Anything written before the number was linked belongs to the past, however Meta labels it: it is stored for reading and changes nothing.
    const past = (e.kind === "message" || e.kind === "echo") && !e.message.revoke && !e.message.edit && Number(e.message.timestamp) * 1000 < (await linkedAt(env)) - 60_000 ? (e.kind === "message" ? e.message.from : e.message.to) : null;
    if (past && "message" in e) await applyHistory(c, { with: past, messages: [e.message] }); else if (e.kind === "sync") await applySync(c, e.sync); else if (e.kind === "unlink") await applyUnlink(c, e.unlink); else if (e.kind === "status") await applyStatus(c, e.status); else if (e.kind === "echo") await applyEcho(c, e.message); else if (e.kind === "history") await applyHistory(c, e.history); else if (e.kind === "contact") await applyContact(c, e.contact); else await applyMessage(c, e.message, e.name);
    await run(env, "UPDATE webhook_events SET status='done', processed_at=?, attempts=attempts+1, error=NULL WHERE id=?", c.now, id);
    await health(env, "whatsapp", env.WHATSAPP_ADAPTER ?? "none", true, "webhook processed");
  } catch (err) {
    const dead = w.attempts + 1 >= 5;
    await run(env, "UPDATE webhook_events SET status=?, attempts=attempts+1, error=? WHERE id=?", dead ? "dead" : "failed", String(err).slice(0, 300), id);
    if (dead) await notify(c, { category: "job_failed", severity: "critical", permission: "system.read", params: { kind: "webhook" }, link: "/admin/health", dedupe: `dead:${id}` });
    throw err;
  }
}
async function conversation(c: Ctx, phone: string, name?: string, since?: number) {
  await insert(c.env, "customers", { id: uid("cus"), name: (name || phone).slice(0, 200), phone, ...(since ? { source: "whatsapp_history", created_at: since } : { source: "whatsapp" }) }, "ON CONFLICT(phone) DO NOTHING").run();
  const cust = (await one(c.env, "SELECT * FROM customers WHERE phone=?", phone))!;
  await insert(c.env, "conversations", { id: uid("cnv"), customer_id: cust.id, phone }, "ON CONFLICT(phone) DO NOTHING").run();
  return { cust, conv: (await one(c.env, "SELECT * FROM conversations WHERE phone=?", phone))! };
}
const mediaOf = (m: WaMessage) => m.image ?? m.document ?? m.audio ?? m.video;
const textOf = (m: WaMessage) => m.text?.body ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m.button?.text ?? mediaOf(m)?.caption ?? m.location?.address ?? m.location?.name ?? null;

async function applyMessage(c: Ctx, m: WaMessage, name?: string) {
  const phone = normalizePhone("+" + m.from.replace(/\D/g, "")); if (!phone) throw new Error("unusable sender");
  const { cust, conv } = await conversation(c, phone, name), text = textOf(m)?.slice(0, 4096) ?? null, provider_at = Number(m.timestamp) * 1000 || c.now, mid = uid("msg");
  const loc = m.location && validCoords(m.location.latitude, m.location.longitude) ? { lat: m.location.latitude, lng: m.location.longitude } : null;
  if (!(await one(c.env, "SELECT 1 x FROM messages WHERE provider_id=?", m.id))) {
    await batch(c.env, [
      insert(c.env, "messages", { id: mid, created_at: c.now, conversation_id: conv.id, direction: "in", type: m.type, body: text, payload: m.location ? JSON.stringify(m.location) : null, provider_id: m.id, provider_at, status: "received" }),
      st(c.env, "UPDATE conversations SET unread=unread+1, last_message_at=?1, last_inbound_at=max(COALESCE(last_inbound_at,0),?2), last_preview=?3, status='open', updated_at=?1 WHERE id=?4", c.now, provider_at, (text ?? `[${m.type}]`).slice(0, 120), conv.id),
      touched(c.env, conv.id), notice(c, { category: "message", permission: "whatsapp.read", link: `/whatsapp/${conv.id}`, dedupe: `msg:${conv.id}:${Math.floor(c.now / 600_000)}` }),
    ]);
  }
  const row = (await one(c.env, "SELECT id,media_id FROM messages WHERE provider_id=?", m.id))!, media = mediaOf(m);
  if (media && !row.media_id) {
    const got = await whatsapp(c.env)?.media(media.id);
    if (got) { const id = await storeMedia(c, got.bytes, "whatsapp", { message_id: row.id }).catch((e) => { if (e instanceof ApiError) return null; throw e; }); if (id) await run(c.env, "UPDATE messages SET media_id=? WHERE id=?", id, row.id); }
  }
  if ((await onCustomer(c, { cust, conv, text, loc, message: m, message_id: row.id, message_at: provider_at, conversation_id: conv.id })) === "opt_out") await setConsent(c, cust.id, { opted_out: true, marketing: false }, "whatsapp_keyword");
}
const RANK: Record<string, number> = { queued: 0, sending: 1, sent: 2, delivered: 3, read: 4 };
async function applyStatus(c: Ctx, s: { id: string; status: string; timestamp: string; errors?: { code: number }[] }) {
  const m = await one(c.env, "SELECT id,status FROM messages WHERE provider_id=?", s.id);
  if (!m) throw new Error("status before message"); // delivery receipts can overtake our own write; the retry resolves it
  const ahead = s.status === "failed" ? m.status !== "read" : (RANK[s.status] ?? -1) > (RANK[m.status] ?? -1);
  await batch(c.env, [insert(c.env, "message_events", { id: uid("mev"), at: c.now, message_id: m.id, status: s.status, provider_at: Number(s.timestamp) * 1000 || null, detail: s.errors?.[0]?.code ? `meta_${s.errors[0].code}` : null }, "ON CONFLICT DO NOTHING"),
    ahead && update(c.env, "messages", m.id, { status: s.status, error: s.status === "failed" ? `meta_${s.errors?.[0]?.code ?? "unknown"}` : null })]);
}
/** A message the business sent from its own phone, reported by Meta while the app and the API are used together. */
async function applyEcho(c: Ctx, m: WaMessage) {
  const withdrawn = m.type === "revoke" ? m.revoke?.original_message_id : m.type === "edit" ? m.edit?.original_message_id : null;
  if (withdrawn) return onWithdrawn(c, withdrawn);
  const phone = normalizePhone("+" + (m.to ?? "").replace(/\D/g, "")); if (!phone) return;
  const { cust, conv } = await conversation(c, phone), text = textOf(m)?.slice(0, 4096) ?? null, provider_at = Number(m.timestamp) * 1000 || c.now;
  await batch(c.env, [insert(c.env, "messages", { id: uid("msg"), created_at: c.now, conversation_id: conv.id, direction: "out", type: m.type, body: text, provider_id: m.id, provider_at, status: "sent" }, "ON CONFLICT DO NOTHING"), st(c.env, "UPDATE conversations SET last_message_at=?, last_preview=? WHERE id=?", c.now, (text ?? `[${m.type}]`).slice(0, 120), conv.id), touched(c.env, conv.id)]);
  const row = (await one(c.env, "SELECT id,idempotency_key FROM messages WHERE provider_id=?", m.id))!;
  if (!row.idempotency_key) await onStaff(c, { cust, conv, text, message_id: row.id, message_at: provider_at, conversation_id: conv.id }); // a message written in the office was already read when it was sent
}
/** Older chats shared when the phone app was connected. They are kept for reading only: an old message never creates or changes a booking. */
async function applyHistory(c: Ctx, h: WaHistory) {
  const phone = normalizePhone("+" + h.with.replace(/\D/g, "")); if (!phone || !h.messages.length) return;
  const at = (m: WaMessage) => Number(m.timestamp) * 1000 || c.now, newest = h.messages.reduce((a, m) => (at(m) > at(a) ? m : a)), last = at(newest);
  const { cust, conv } = await conversation(c, phone, undefined, Math.min(...h.messages.map(at)));
  await batch(c.env, [...h.messages.map((m) => { const out = normalizePhone("+" + (m.from ?? "").replace(/\D/g, "")) !== phone; return insert(c.env, "messages", { id: uid("msg"), created_at: at(m), conversation_id: conv.id, direction: out ? "out" : "in", type: m.type, body: textOf(m)?.slice(0, 4096), payload: m.location ? JSON.stringify(m.location) : null, provider_id: m.id, provider_at: at(m), status: out ? "sent" : "received" },
    "ON CONFLICT(provider_id) DO UPDATE SET type=excluded.type,body=COALESCE(excluded.body,messages.body) WHERE messages.type='media_placeholder' AND excluded.type<>'media_placeholder'"); }),
    st(c.env, "UPDATE conversations SET last_preview=CASE WHEN ?1>=COALESCE(last_message_at,0) THEN ?2 ELSE last_preview END, last_message_at=max(COALESCE(last_message_at,0),?1) WHERE id=?3", last, (textOf(newest) ?? `[${newest.type}]`).slice(0, 120), conv.id),
    st(c.env, "UPDATE customers SET created_at=min(created_at,?) WHERE id=? AND source='whatsapp_history'", Math.min(...h.messages.map(at)), cust.id), touched(c.env, conv.id)]);
  if (cust.name === phone) await nameFromContacts(c, phone);
}
/** The address book usually arrives before the chats, so its events are looked up once the person has a chat. */
async function nameFromContacts(c: Ctx, phone: string) {
  const digits = phone.slice(1), e = await one(c.env, "SELECT payload FROM webhook_events WHERE provider='whatsapp' AND event_key>=? AND event_key<? AND payload IS NOT NULL ORDER BY event_key DESC LIMIT 1", `ct:${digits}:`, `ct:${digits};`);
  if (e) await applyContact(c, (JSON.parse(e.payload) as Extract<WaEvent, { kind: "contact" }>).contact);
}
/** The phone's address book names people we already know. It never adds anyone, because it also holds private contacts. */
async function applyContact(c: Ctx, x: { phone: string; name: string }) {
  const phone = normalizePhone("+" + x.phone.replace(/\D/g, "")); if (phone) await run(c.env, "UPDATE customers SET name=?, updated_at=? WHERE phone=? AND name=phone", x.name.slice(0, 200), c.now, phone);
}

/* ── Sending ── */
export interface SendInput { text?: string; template_id?: string; params?: string[]; media_id?: string; filename?: string; order_id?: string; marketing?: boolean }
export async function queueMessage(c: Ctx, convId: string, i: SendInput, key: string): Promise<{ id: string; duplicate?: boolean }> {
  const existing = async () => {
    const row = await one(c.env, "SELECT id,conversation_id FROM messages WHERE idempotency_key=?", key);
    if (row && row.conversation_id !== convId) throw conflict("duplicate_request");
    return row;
  };
  const prior = await existing();
  if (prior) return { id: prior.id, duplicate: true };
  if (!whatsapp(c.env)) throw new ApiError(503, "whatsapp_not_connected");
  const v = await one(c.env, "SELECT v.*,c.opted_out,c.marketing_consent,c.status customer_status FROM conversations v JOIN customers c ON c.id=v.customer_id WHERE v.id=?", convId); if (!v) throw notFound();
  const tpl = i.template_id ? await one(c.env, "SELECT * FROM message_templates WHERE id=? AND active=1", i.template_id) : null;
  if (i.template_id && (!tpl || tpl.approval !== "approved")) throw bad("template_not_approved");
  if (v.customer_status !== "active") throw bad("customer_not_active");
  if ((i.marketing || tpl?.category === "marketing") && (!v.marketing_consent || v.opted_out)) throw conflict("no_marketing_consent");
  if (v.opted_out && !windowOpen(v, c.now)) throw conflict("customer_opted_out");
  if (!tpl && !windowOpen(v, c.now)) throw conflict("window_closed");
  if (!tpl && !i.media_id && !i.text?.trim()) throw bad("empty_message");
  const params = i.params ?? [], needed = tpl ? new Set(tpl.body.match(/\{\{\d+\}\}/g) ?? []).size : 0;
  if (tpl && params.length !== needed) throw bad("template_params", { expected: needed });
  const body = tpl ? tpl.body.replace(/\{\{(\d+)\}\}/g, (_: string, n: string) => params[Number(n) - 1] ?? "") : (i.text ?? null), id = uid("msg");
  try {
    await batch(c.env, [insert(c.env, "messages", { id, created_at: c.now, conversation_id: convId, direction: "out", type: tpl ? "template" : i.media_id ? "document" : "text", body, payload: JSON.stringify({ params, filename: i.filename }), template_id: tpl?.id, media_id: i.media_id, status: "queued", idempotency_key: key, author_id: c.actor.id, order_id: i.order_id }),
      st(c.env, "UPDATE conversations SET last_message_at=?, last_preview=?, unread=0, updated_at=? WHERE id=?", c.now, (body ?? "[document]").slice(0, 120), c.now, convId), touched(c.env, convId), audit(c, "whatsapp.send", "conversation", convId, { type: tpl ? "template" : "message" })]);
  } catch (error) {
    // Another consumer can win between the read and the atomic batch.
    // Return its receipt so a retry cannot mark a queued recipient skipped.
    if (error instanceof ApiError && error.code === "duplicate_request") {
      const winner = await existing();
      if (winner) return { id: winner.id, duplicate: true };
    }
    throw error;
  }
  try { await c.env.JOBS.send({ kind: "wa_send", id }); } catch { log("warn", "queue_unavailable", { cid: c.cid }); }
  return { id };
}
/** Returns true when the queue should retry. A claimed message is never sent twice, even if a retry overlaps. */
export async function deliver(env: Env, id: string): Promise<boolean> {
  const c = systemCtx(env), a = whatsapp(env); if (!a) return true;
  if (!(await run(env, "UPDATE messages SET status='sending', attempts=attempts+1 WHERE id=? AND status='queued'", id))) return false;
  const m = (await one(env, "SELECT m.*,v.phone,t.name tname,t.language tlang FROM messages m JOIN conversations v ON v.id=m.conversation_id LEFT JOIN message_templates t ON t.id=m.template_id WHERE m.id=?", id))!, p = JSON.parse(m.payload || "{}");
  let doc: { bytes: ArrayBuffer; filename: string; mime: string } | undefined;
  if (m.media_id) { const f = await one(env, "SELECT r2_key,mime FROM media_assets WHERE id=? AND deleted_at IS NULL", m.media_id), o = f && (await env.MEDIA.get(f.r2_key)); if (o) doc = { bytes: await o.arrayBuffer(), filename: p.filename ?? "document.pdf", mime: f.mime }; }
  let r; try { r = await a.send({ to: m.phone, type: m.type, body: m.body ?? undefined, template: m.tname ? { name: m.tname, language: m.tlang, params: p.params ?? [] } : undefined, document: doc }); } catch { r = { ok: false as const, retry: false, code: "delivery_unknown" }; } // a timeout may mean it was sent, so a person decides
  if (r.ok) { await batch(env, [st(env, "UPDATE messages SET status='sent', provider_id=?, error=NULL WHERE id=?", r.provider_id, id), insert(env, "message_events", { id: uid("mev"), at: c.now, message_id: id, status: "sent" }, "ON CONFLICT DO NOTHING")]); await health(env, "whatsapp", a.name, true, "message sent"); return false; }
  const again = r.retry && m.attempts < 5;
  await run(env, "UPDATE messages SET status=?, error=? WHERE id=?", again ? "queued" : "failed", r.code, id);
  await health(env, "whatsapp", a.name, false, r.code);
  if (!again) await notify(c, { category: "integration", severity: "warning", permission: "whatsapp.read", params: { kind: "message_failed" }, link: `/whatsapp/${m.conversation_id}`, dedupe: `wafail:${id}` });
  return again;
}
export async function setConsent(c: Ctx, customer: string, v: { opted_out?: boolean; marketing?: boolean }, source: string) {
  const set: Row = { updated_at: c.now }; if (v.opted_out !== undefined) set.opted_out = v.opted_out ? 1 : 0; if (v.marketing !== undefined) set.marketing_consent = v.marketing ? 1 : 0;
  await batch(c.env, [update(c.env, "customers", customer, set), v.opted_out !== undefined && insert(c.env, "consent_records", { id: uid("con"), at: c.now, customer_id: customer, kind: "messages", granted: v.opted_out ? 0 : 1, source, actor_id: c.actor.id }), v.marketing !== undefined && insert(c.env, "consent_records", { id: uid("con"), at: c.now, customer_id: customer, kind: "marketing", granted: v.marketing ? 1 : 0, source, actor_id: c.actor.id }), audit(c, "customer.consent", "customer", customer, v)]);
}
