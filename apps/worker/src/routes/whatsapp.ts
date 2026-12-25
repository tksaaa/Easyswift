import { Hono } from "hono";
import { z } from "zod";
import { sign, verifySignature } from "../adapters/whatsapp";
import { isLive } from "../env";
import { id, idem, pageQ, router, type App } from "../http";
import { all, type Ctx, log, ApiError, audit, bad, batch, insert, like, notFound, one, rateLimit, readLimited, run, st, timingSafeEqual, uid } from "../lib";
import { assistConversation } from "../services/ai";
import { onStaff } from "../services/automation";
import { chatInsights, SPANS } from "../services/chats";
import { finishSignup, noteVerification, retrySync, signupEnabled, signupResult, signupStatus, startSignup } from "../services/whatsapp-connect";
import { acceptWebhook, queueMessage, windowOpen } from "../services/whatsapp";

export const webhooks = new Hono<App>();
// A staged secret alone must never turn on live ingestion.
webhooks.use("/webhooks/whatsapp", async (c, next) => {
  if (isLive(c.env) && c.env.WHATSAPP_ADAPTER !== "meta" && !(c.req.method === "GET" && signupEnabled(c.env))) throw notFound();
  await next();
});
/** Meta's subscription handshake. */
webhooks.get("/webhooks/whatsapp", async (c) => {
  const q = c.req.query(), t = c.env.WHATSAPP_VERIFY_TOKEN;
  if (q["hub.mode"] !== "subscribe" || !t || !timingSafeEqual(q["hub.verify_token"] ?? "", t)) { await rateLimit(c.env, "badverify:" + (c.req.header("cf-connecting-ip") ?? "local"), 20, 600_000); throw new ApiError(403, "forbidden"); }
  if (q["hub.challenge"]) await noteVerification(c.env);
  return c.text(q["hub.challenge"] ?? "");
});
webhooks.post("/webhooks/whatsapp", async (c) => {
  const raw = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await readLimited(c.req.raw, 3_000_000)); // the signature covers these exact bytes, so nothing is parsed before it is checked
  if (!(await verifySignature(c.env.WHATSAPP_APP_SECRET, raw, c.req.header("x-hub-signature-256")))) { await rateLimit(c.env, "badsig:" + (c.req.header("cf-connecting-ip") ?? "local"), 60, 60_000); throw new ApiError(401, "bad_signature"); }
  let body: unknown; try { body = JSON.parse(raw); } catch { throw new ApiError(400, "invalid_json"); }
  return c.json({ received: await acceptWebhook(c.get("ctx"), body) }); // 200 only after the events are stored
});

/** What a person writes in the office counts the same as what they write on the phone. Sending never depends on it. */
async function readOwnMessage(c: Ctx, message: string) {
  try {
    const m = (await one(c.env, "SELECT id,body,created_at,conversation_id FROM messages WHERE id=?", message))!, conv = (await one(c.env, "SELECT * FROM conversations WHERE id=?", m.conversation_id))!, cust = (await one(c.env, "SELECT * FROM customers WHERE id=?", conv.customer_id))!;
    await onStaff(c, { cust, conv, text: m.body, message_id: m.id, message_at: m.created_at, conversation_id: conv.id });
  } catch { log("warn", "own_message_unread", { cid: c.cid, message }); }
}
export const wa = router();
wa.get("/whatsapp/connect", { perm: "settings.write", summary: "Owner only: WhatsApp Business app onboarding readiness", query: z.object({}) }, c => signupStatus(c));
wa.post("/whatsapp/connect/start", { perm: "settings.write", summary: "Start one owner-bound WhatsApp signup", body: z.object({}) }, (c, { http }) => startSignup(c, http.get("session")));
wa.post("/whatsapp/connect/finish", { perm: "settings.write", summary: "Verify the configured business number and subscribe to Meta events", body: signupResult }, (c, { http, body }) => finishSignup(c, http.get("session"), body));
wa.post("/whatsapp/connect/sync", { perm: "settings.write", summary: "Owner only: ask Meta again for old chats when the first request failed", body: z.object({}) }, c => retrySync(c));
wa.get("/whatsapp/insights", { perm: "whatsapp.read", summary: "What customers ask for in the chats, read by fixed rules", query: z.object({ days: z.coerce.number().int().refine((n) => (SPANS as readonly number[]).includes(n)).default(90) }) }, (c, { query }) => chatInsights(c, query.days));
const r = wa, text = (n: number) => z.string().trim().max(n);
r.get("/conversations", { perm: "whatsapp.read", summary: "Inbox", query: pageQ.extend({ status: z.enum(["open", "pending", "closed"]).optional(), filter: z.enum(["unread", "mine", "unassigned"]).optional() }) }, async (c, { query: f }) => {
  const w = ["1=1"], a: (string | null)[] = [];
  if (f.status) { w.push("v.status=?"); a.push(f.status); } if (f.filter === "unread") w.push("v.unread>0"); if (f.filter === "mine") { w.push("v.assigned_to=?"); a.push(c.actor.id); } if (f.filter === "unassigned") w.push("v.assigned_to IS NULL");
  if (f.q) { const l = like(f.q); w.push("(c.name LIKE ? ESCAPE '\\' OR v.phone LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id=v.id AND m.body LIKE ? ESCAPE '\\'))"); a.push(l, l, l); }
  const from = `FROM conversations v JOIN customers c ON c.id=v.customer_id LEFT JOIN users u ON u.id=v.assigned_to WHERE ${w.join(" AND ")}`;
  return { rows: await all(c.env, `SELECT v.id,v.status,v.unread,v.last_message_at,v.last_preview,v.intent,v.assigned_to,u.name assignee,c.id customer_id,c.name customer_name,c.vip,(SELECT m.status FROM messages m WHERE m.conversation_id=v.id AND m.direction='out' ORDER BY m.created_at DESC LIMIT 1) last_out ${from} ORDER BY v.last_message_at DESC LIMIT ? OFFSET ?`, ...a, f.limit, f.offset), total: (await one(c.env, `SELECT COUNT(*) n ${from}`, ...a))!.n };
});
r.get("/conversations/:id", { perm: "whatsapp.read", summary: "Messages, customer and orders", query: z.object({ before: z.coerce.number().int().optional() }) }, async (c, { param, query }) => {
  const v = await one(c.env, "SELECT v.*,c.name customer_name,c.language,c.vip,c.opted_out,c.marketing_consent,u.name assignee FROM conversations v JOIN customers c ON c.id=v.customer_id LEFT JOIN users u ON u.id=v.assigned_to WHERE v.id=?", param("id")); if (!v) throw notFound();
  const messages = (await all(c.env, "SELECT m.id,m.created_at,m.direction,m.type,m.body,m.payload,m.status,m.error,m.media_id,f.mime,u.name author FROM messages m LEFT JOIN media_assets f ON f.id=m.media_id AND f.deleted_at IS NULL LEFT JOIN users u ON u.id=m.author_id WHERE m.conversation_id=? AND m.created_at<? ORDER BY m.created_at DESC,m.rowid DESC LIMIT 60", v.id, query.before ?? 9e15)).reverse();
  return { ...v, window_open: windowOpen(v, c.now), window_closes_at: v.last_inbound_at ? v.last_inbound_at + 86400_000 : null, messages: messages.map((m) => ({ ...m, payload: m.type === "location" && m.payload ? JSON.parse(m.payload) : null })), orders: await all(c.env, "SELECT id,ref,status,scheduled_start,total_minor,ai_generated,location_status,(SELECT group_concat(name_ar,' + ') FROM order_items i WHERE i.order_id=o.id) services_ar,(SELECT group_concat(name_en,' + ') FROM order_items i WHERE i.order_id=o.id) services_en FROM orders o WHERE customer_id=? ORDER BY created_at DESC LIMIT 10", v.customer_id) };
});
r.post("/conversations", { perm: "whatsapp.write", summary: "Open a conversation for a customer", body: z.object({ customer_id: id }) }, async (c, { body }) => { const cu = await one(c.env, "SELECT phone FROM customers WHERE id=? AND status='active'", body.customer_id); if (!cu?.phone) throw notFound(); await insert(c.env, "conversations", { id: uid("cnv"), customer_id: body.customer_id, phone: cu.phone, last_message_at: c.now }, "ON CONFLICT(phone) DO NOTHING").run(); return one(c.env, "SELECT id FROM conversations WHERE phone=?", cu.phone); });
r.post("/conversations/:id/read", { perm: "whatsapp.read", summary: "Mark as read" }, async (c, { param }) => { await run(c.env, "UPDATE conversations SET unread=0 WHERE id=?", param("id")); });
r.patch("/conversations/:id", { perm: "whatsapp.write", summary: "Change status or assignee", body: z.object({ status: z.enum(["open", "pending", "closed"]).optional(), assigned_to: id.nullable().optional() }) }, async (c, { param, body }) => {
  await batch(c.env, [body.status && st(c.env, "UPDATE conversations SET status=? WHERE id=?", body.status, param("id")), body.assigned_to !== undefined && st(c.env, "UPDATE conversations SET assigned_to=? WHERE id=?", body.assigned_to, param("id")), body.assigned_to !== undefined && insert(c.env, "conversation_assignments", { id: uid("cas"), at: c.now, conversation_id: param("id"), user_id: body.assigned_to, actor_id: c.actor.id }), audit(c, "conversation.update", "conversation", param("id"), body)]);
});
r.post("/conversations/:id/messages", { perm: "whatsapp.write", summary: "Send a message or approved template", body: z.object({ text: text(4096).optional(), template_id: id.optional(), params: z.array(text(500)).max(10).optional() }) }, async (c, { param, body, http }) => { await rateLimit(c.env, "send:" + c.actor.id, 60, 60_000, c.now); const m = await queueMessage(c, param("id"), body, idem(http)); if (body.text && !body.template_id && !m.duplicate) await readOwnMessage(c, m.id); return m; });
r.post("/conversations/:id/notes", { perm: "whatsapp.write", summary: "Internal note, never sent", body: z.object({ body: text(4000).min(1) }) }, async (c, { param, body }) => { await insert(c.env, "messages", { id: uid("msg"), created_at: c.now, conversation_id: param("id"), direction: "note", type: "note", body: body.body, author_id: c.actor.id, status: "received" }).run(); });
r.post("/conversations/:id/assist", { perm: "whatsapp.read", summary: "Booking details found so far and a suggested reply" }, (c, { param }) => assistConversation(c, param("id")));
r.post("/messages/:id/retry", { perm: "whatsapp.write", summary: "Send a failed message again after a person checked it" }, async (c, { param }) => { if (!(await run(c.env, "UPDATE messages SET status='queued', attempts=0, error=NULL WHERE id=? AND status='failed' AND direction='out'", param("id")))) throw bad("message_not_failed"); await c.env.JOBS.send({ kind: "wa_send", id: param("id") }); });
r.get("/whatsapp/agents", { perm: "whatsapp.read", summary: "People who can take conversations" }, async (c) => ({ rows: await all(c.env, "SELECT DISTINCT u.id,u.name FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN role_permissions rp ON rp.role_id=ur.role_id WHERE u.active=1 AND rp.permission_id='whatsapp.write' ORDER BY u.name") }));
/** Development only: builds a real signed webhook and sends it through the real endpoint. */
r.post("/dev/whatsapp/inbound", { perm: "whatsapp.write", summary: "Simulate a customer message, or one sent from the business phone (development only)", body: z.object({ from: text(20).min(8), name: text(100).default("Test Customer"), text: text(2000).optional(), lat: z.number().optional(), lng: z.number().optional(), image: z.boolean().optional(), id: text(80).optional(), outgoing: z.boolean().default(false) }) }, async (c, { body }) => {
  if (isLive(c.env)) throw notFound();
  const from = body.from.replace(/\D/g, ""), m = { id: body.id ?? "wamid.dev." + crypto.randomUUID(), from, timestamp: String(Math.floor(c.now / 1000)), ...(body.lat != null ? { type: "location", location: { latitude: body.lat, longitude: body.lng } } : body.image ? { type: "image", image: { id: "1", caption: body.text } } : { type: "text", text: { body: body.text ?? "" } }) };
  const metadata = { phone_number_id: c.env.WHATSAPP_PHONE_NUMBER_ID ?? "dev" }, value = body.outgoing ? { metadata, message_echoes: [{ ...m, from: "0", to: from }] } : { metadata, contacts: [{ wa_id: from, profile: { name: body.name } }], messages: [m] };
  const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: body.outgoing ? "smb_message_echoes" : "messages", value }] }] }), secret = c.env.WHATSAPP_APP_SECRET ?? "dev-secret";
  if (!(await verifySignature(secret, raw, await sign(secret, raw)))) throw new ApiError(500, "internal");
  return { received: await acceptWebhook(c, JSON.parse(raw)) };
});
