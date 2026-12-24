import { extractedStart, type Extraction } from "@easyswift/shared/extract";
import { parseMapLink, validCoords } from "@easyswift/shared/geo";
import { normalizePhone } from "@easyswift/shared/phone";
import { parseWebhook, whatsapp, type WaEvent, type WaMessage } from "../adapters/whatsapp";
import { ApiError, audit, bad, batch, conflict, insert, log, notFound, one, run, st, systemCtx, uid, update, type Ctx, type Row } from "../lib";
import type { Env } from "../env";
import { extract } from "./ai";
import { storeMedia } from "./media";
import { notice, notify } from "./notify";
import { createOrder, updateOrder } from "./orders";
import { getSettings } from "./settings";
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
  try { if (fresh.length) await c.env.JOBS.sendBatch(fresh.map((r) => ({ body: { kind: "webhook" as const, id: r.id } }))); } catch { log("warn", "queue_unavailable", { cid: c.cid }); }
  return fresh.length;
}
export async function processWebhook(env: Env, id: string) {
  const w = await one(env, "SELECT * FROM webhook_events WHERE id=?", id); if (!w || w.status === "done" || w.status === "dead") return;
  const c = systemCtx(env, w.correlation_id ?? undefined);
  try {
    const e = JSON.parse(w.payload) as WaEvent;
    if (e.kind === "status") await applyStatus(c, e.status); else if (e.kind === "echo") await applyEcho(c, e.message); else await applyMessage(c, e.message, e.name);
    await run(env, "UPDATE webhook_events SET status='done', processed_at=?, attempts=attempts+1, error=NULL WHERE id=?", c.now, id);
    await health(env, "whatsapp", env.WHATSAPP_ADAPTER ?? "none", true, "webhook processed");
  } catch (err) {
    const dead = w.attempts + 1 >= 5;
    await run(env, "UPDATE webhook_events SET status=?, attempts=attempts+1, error=? WHERE id=?", dead ? "dead" : "failed", String(err).slice(0, 300), id);
    if (dead) await notify(c, { category: "job_failed", severity: "critical", permission: "system.read", params: { kind: "webhook" }, link: "/admin/health", dedupe: `dead:${id}` });
    throw err;
  }
}
async function conversation(c: Ctx, phone: string, name?: string) {
  await insert(c.env, "customers", { id: uid("cus"), name: (name || phone).slice(0, 200), phone, source: "whatsapp" }, "ON CONFLICT(phone) DO NOTHING").run();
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
      notice(c, { category: "message", permission: "whatsapp.read", link: `/whatsapp/${conv.id}`, dedupe: `msg:${conv.id}:${Math.floor(c.now / 600_000)}` }),
    ]);
  }
  const row = (await one(c.env, "SELECT id,media_id FROM messages WHERE provider_id=?", m.id))!, media = mediaOf(m);
  if (media && !row.media_id) {
    const got = await whatsapp(c.env)?.media(media.id);
    if (got) { const id = await storeMedia(c, got.bytes, "whatsapp", { message_id: row.id }).catch((e) => { if (e instanceof ApiError) return null; throw e; }); if (id) await run(c.env, "UPDATE messages SET media_id=? WHERE id=?", id, row.id); }
  }
  await advanceBooking(c, { cust, conv, text, loc, message: m, messageId: row.id });
}
const OPEN_DRAFT = "SELECT * FROM orders WHERE conversation_id=? AND status IN ('draft','pending_confirmation') ORDER BY created_at DESC LIMIT 1";

/** Turns a message into draft details. It fills empty fields only and never confirms anything. */
async function advanceBooking(c: Ctx, i: { cust: Row; conv: Row; text: string | null; loc: { lat: number; lng: number } | null; message: WaMessage; messageId: string }) {
  if (i.cust.status !== "active") return;
  const link = i.text ? parseMapLink(i.text) : null, point = i.loc ?? link, source = i.loc ? "whatsapp" : "map_link";
  let draft = await one(c.env, OPEN_DRAFT, i.conv.id);
  const x: Extraction | null = i.text && !i.loc ? await extract(c, i.text, { hasLocation: !!point || !!draft?.lat }) : null;
  if (x) await run(c.env, "UPDATE conversations SET intent=? WHERE id=?", x.intent, i.conv.id);
  if (x?.intent === "opt_out") return setConsent(c, i.cust.id, { opted_out: true, marketing: false }, "whatsapp_keyword");
  if (point) {
    if (!(await one(c.env, "SELECT 1 x FROM customer_locations WHERE customer_id=? AND abs(lat-?)<0.0003 AND abs(lng-?)<0.0003", i.cust.id, point.lat, point.lng)))
      await insert(c.env, "customer_locations", { id: uid("loc"), customer_id: i.cust.id, label: i.message.location?.name ?? "WhatsApp", address: i.message.location?.address, ...point, source, verified: 0, original: JSON.stringify({ ...point, message: i.message.id }) }).run();
    // Attach to whichever open order is waiting for a place; an order that already has one is left for staff to change.
    const target = draft?.lat == null ? draft : null, waiting = target ?? (draft ? null : await one(c.env, "SELECT * FROM orders WHERE customer_id=? AND lat IS NULL AND status IN ('confirmed','scheduled','assigned') ORDER BY created_at DESC LIMIT 1", i.cust.id));
    if (waiting) { await updateOrder(c, waiting.id, waiting.version, { ...point, location_source: source, location_verified: source === "whatsapp", address: waiting.address ?? i.message.location?.address ?? undefined }); draft = draft ? await one(c.env, OPEN_DRAFT, i.conv.id) : draft; if (!draft) return; }
  }
  if (!draft && !point && x?.intent !== "booking") return;
  if (!draft && point && (await one(c.env, "SELECT 1 x FROM orders WHERE customer_id=? AND status NOT IN ('completed','cancelled')", i.cust.id))) return;
  const start = x ? extractedStart(x, c.now) : null, items = x?.service_ids.length ? x.service_ids.map((service_id) => ({ service_id, qty: 1 })) : undefined;
  if (!draft) {
    const base = { customer_id: i.cust.id, conversation_id: i.conv.id, source: "whatsapp", ai_generated: true, scheduled_start: start, vehicle_category_id: x?.vehicle.category_id, ...(point ? { ...point, location_source: source, location_verified: source === "whatsapp", address: i.message.location?.address } : {}), internal_notes: x?.vehicle.make ? `${x.vehicle.make} ${x.vehicle.color ?? ""}`.trim() : null };
    // the message id is the idempotency key, so a retried event returns the same draft
    try { await createOrder(c, { ...base, items }, `wa:${i.messageId}`); } catch (e) { if (e instanceof ApiError && e.code === "price_missing") await createOrder(c, base, `wa:${i.messageId}`); else if (!(e instanceof ApiError && e.code === "duplicate_order")) throw e; }
    return;
  }
  const n = await one(c.env, "SELECT COUNT(*) n FROM order_items WHERE order_id=?", draft.id);
  if (start && !draft.scheduled_start) await run(c.env, "UPDATE orders SET scheduled_start=?, scheduled_end=?, version=version+1, updated_at=? WHERE id=? AND scheduled_start IS NULL", start, start + (await getSettings(c.env)).standard_wash_min * 60_000, c.now, draft.id);
  if (items && !n!.n) { const v = (await one(c.env, "SELECT version FROM orders WHERE id=?", draft.id))!.version; try { await updateOrder(c, draft.id, v, { items, ...(x?.vehicle.category_id && !draft.vehicle_category_id ? { vehicle_category_id: x.vehicle.category_id } : {}) }); } catch (e) { if (!(e instanceof ApiError)) throw e; } }
}

const RANK: Record<string, number> = { queued: 0, sending: 1, sent: 2, delivered: 3, read: 4 };
async function applyStatus(c: Ctx, s: { id: string; status: string; timestamp: string; errors?: { code: number }[] }) {
  const m = await one(c.env, "SELECT id,status FROM messages WHERE provider_id=?", s.id);
  if (!m) throw new Error("status before message"); // delivery receipts can overtake our own write; the retry resolves it
  const ahead = s.status === "failed" ? m.status !== "read" : (RANK[s.status] ?? -1) > (RANK[m.status] ?? -1);
  await batch(c.env, [insert(c.env, "message_events", { id: uid("mev"), at: c.now, message_id: m.id, status: s.status, provider_at: Number(s.timestamp) * 1000 || null, detail: s.errors?.[0]?.code ? `meta_${s.errors[0].code}` : null }, "ON CONFLICT DO NOTHING"),
    ahead && update(c.env, "messages", m.id, { status: s.status, error: s.status === "failed" ? `meta_${s.errors?.[0]?.code ?? "unknown"}` : null })]);
}
async function applyEcho(c: Ctx, m: WaMessage) {
  const phone = normalizePhone("+" + (m.to ?? "").replace(/\D/g, "")); if (!phone) return;
  const { conv } = await conversation(c, phone);
  await batch(c.env, [insert(c.env, "messages", { id: uid("msg"), created_at: c.now, conversation_id: conv.id, direction: "out", type: m.type, body: textOf(m), provider_id: m.id, provider_at: Number(m.timestamp) * 1000 || null, status: "sent" }, "ON CONFLICT DO NOTHING"), st(c.env, "UPDATE conversations SET last_message_at=?, last_preview=? WHERE id=?", c.now, (textOf(m) ?? `[${m.type}]`).slice(0, 120), conv.id)]);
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
      st(c.env, "UPDATE conversations SET last_message_at=?, last_preview=?, unread=0, updated_at=? WHERE id=?", c.now, (body ?? "[document]").slice(0, 120), c.now, convId), audit(c, "whatsapp.send", "conversation", convId, { type: tpl ? "template" : "message" })]);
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
