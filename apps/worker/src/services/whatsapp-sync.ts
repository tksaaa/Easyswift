import { DAY } from "@easyswift/shared/time";
import { startTask } from "../ai/engine";
import { loadActor } from "../auth";
import type { Env } from "../env";
import { all, ApiError, audit, batch, can, log, one, run, st, type Ctx, type Row } from "../lib";
import { readChats, unreadChats } from "./chats";
import { enqueue } from "./jobs";
import { notify } from "./notify";
import { flagOn } from "./settings";

/*
 * What follows a successful link, without another press:
 *   1. Meta is asked once for the address book and once for the last six months of chats.
 *   2. Every part that arrives is stored for reading. It never creates or changes a booking, a payment or a message.
 *   3. Fixed rules read each chat (chats.ts).
 *   4. One analysis is started for the owner who linked the number, because the connect screen told them it would be.
 * New messages are handled by automation.ts from the moment of linking and do not wait for any of this.
 */
export const SYNC_WINDOW = DAY; // Meta's own limit
const SETTLED = 3 * 60_000, STALLED = 2 * 3600_000;
/** Everything a new link starts from. */
export const clean = "contacts_state=NULL,history_state=NULL,history_progress=0,history_at=NULL,sync_error=NULL,analysis_task=NULL";
const link = (env: Env) => one(env, "SELECT * FROM whatsapp_link WHERE id='business' AND credential IS NOT NULL AND linked_at IS NOT NULL");
export const linkedAt = async (env: Env): Promise<number> => (await one<{ linked_at: number | null }>(env, "SELECT linked_at FROM whatsapp_link WHERE id='business' AND credential IS NOT NULL"))?.linked_at ?? 0;

/** Contacts first, then chats, as Meta asks. Each is accepted once, so an answer is recorded before the next request goes out. */
export async function requestSync(c: Ctx, request: typeof fetch = fetch): Promise<Row> {
  const l = await link(c.env); if (!l || c.env.WHATSAPP_ADAPTER !== "meta" || c.env.WHATSAPP_PHONE_NUMBER_ID !== l.phone_id) return { skipped: true };
  for (const [column, sync_type] of [["contacts_state", "smb_app_state_sync"], ["history_state", "history"]] as const) {
    if (l[column]) continue;
    const set = (state: string | null, error: string | null) => run(c.env, `UPDATE whatsapp_link SET ${column}=COALESCE(${column},?),sync_error=? WHERE id='business' AND linked_at=?`, state, error, l.linked_at);
    if (c.now - l.linked_at > SYNC_WINDOW) { await set("failed", "too_late"); continue; }
    let r: Response;
    try { r = await request(`https://graph.facebook.com/${c.env.WHATSAPP_API_VERSION}/${l.phone_id}/smb_app_data`, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${c.env.WHATSAPP_ACCESS_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", sync_type }) }); }
    catch { await set(null, "unreachable"); throw new Error("sync unreachable"); }
    if (r.ok) { await r.body?.cancel(); await set("requested", null); continue; }
    const code = ((await r.json().catch(() => null)) as { error?: { code?: number } } | null)?.error?.code, detail = code ? `meta_${code}` : `http_${r.status}`;
    if (r.status === 429 || r.status >= 500) { await set(null, detail); throw new Error("sync " + detail); } // the queue tries again
    await set("failed", detail);
  }
  return (await one(c.env, "SELECT contacts_state,history_state,sync_error FROM whatsapp_link WHERE id='business'"))!;
}
/** Parts can arrive out of order, so progress only moves forward. */
export async function applySync(c: Ctx, s: { progress: number | null; declined?: boolean }) {
  if (s.declined) { await run(c.env, "UPDATE whatsapp_link SET history_state='declined',history_at=? WHERE id='business' AND credential IS NOT NULL AND COALESCE(history_state,'')<>'done'", c.now); return; }
  const p = Math.max(0, Math.min(100, Math.round(Number(s.progress) || 0)));
  await run(c.env, "UPDATE whatsapp_link SET history_progress=max(history_progress,?1),history_state=CASE WHEN ?1>=100 OR history_state='done' THEN 'done' ELSE 'receiving' END,history_at=?2 WHERE id='business' AND credential IS NOT NULL", p, c.now);
}
/** The owner removed the platform from the phone app. The stored key is useless from here on, so it goes, and the connect screen opens again. */
export async function applyUnlink(c: Ctx, x: { account: string; at: number | null }) {
  const l = await link(c.env); if (!l || l.waba_id !== x.account || (x.at !== null && x.at < l.linked_at - 1000)) return; // an old notice must not undo a newer link
  await batch(c.env, [st(c.env, `UPDATE whatsapp_link SET credential=NULL,linked_at=NULL,phone_id=NULL,waba_id=NULL,${clean} WHERE id='business' AND linked_at=?`, l.linked_at), st(c.env, "DELETE FROM webhook_events WHERE provider='whatsapp' AND event_key LIKE 'hsync:%' AND status='done'"), audit(c, "whatsapp.unlinked", "whatsapp", "business")]);
  await notify(c, { category: "integration", severity: "critical", permission: "settings.write", params: { kind: "wa_unlinked" }, link: "/whatsapp", dedupe: `waunlink:${l.linked_at}` });
}

/* ── Reading and the first analysis ── */
const waitingHistory = (env: Env) => one(env, "SELECT 1 x FROM webhook_events WHERE status IN ('pending','failed') AND event_key LIKE 'hist:%' LIMIT 1");
/** All chats are here: Meta said so a few minutes ago, or nothing more has arrived for two hours. */
const settled = (l: Row, now: number) => !l.analysis_task && !!l.history_at && ((l.history_state === "done" && now - l.history_at >= SETTLED) || (l.history_state === "receiving" && now - l.history_at >= STALLED));
/** Runs from the sweep: it only queues work when a chat changed or the owner's first analysis is due. */
export async function startChatJob(c: Ctx) {
  const l = await link(c.env); if (!(await unreadChats(c.env)) && !(l && settled(l, c.now))) return;
  await enqueue(c, "chats", {}, `chats:${Math.floor(c.now / 60_000)}`);
}
export async function chatJobs(c: Ctx): Promise<Row> {
  const r = await readChats(c); if (r.left) { await enqueue(c, "chats"); return r; }
  const l = await link(c.env); if (!l || !settled(l, c.now) || (await waitingHistory(c.env))) return r;
  return { ...r, analysis: await firstAnalysis(c, l) };
}
const ASK = { ar: "حلل محادثات الواتساب: وش أكثر شي يطلبونه العملاء، ومتى، ومن ينتظر رد، ومن سأل عن السعر وما حجز، وبشو أبدأ؟", en: "Analyse the WhatsApp chats: what customers ask for most, when, who is waiting for a reply, who asked for a price and did not book, and what should I do first?" };
/**
 * The single analysis that belongs to linking the number. The owner's press on the connect screen is the request; this only carries it out when the chats are in.
 * It runs with that person's permissions as they are now, once per link, and like any other task it can send, publish or change nothing by itself.
 */
async function firstAnalysis(c: Ctx, l: Row): Promise<string> {
  const done = (v: string) => run(c.env, "UPDATE whatsapp_link SET analysis_task=? WHERE id='business' AND linked_at=? AND analysis_task IS NULL", v, l.linked_at);
  const actor = l.linked_by ? await loadActor(c.env, l.linked_by) : null, me: Ctx | null = actor && { ...c, actor };
  if (!me || !can(me, "ai.use") || !can(me, "whatsapp.read") || !(await flagOn(c.env, "ai_assistant"))) { await done("skipped"); return "skipped"; }
  const language = actor!.locale === "en" ? "en" : "ar";
  try { const t = await startTask(me, { text: ASK[language], key: `wa-link:${l.linked_at}`, language }); await done(t.task_id); await notify(c, { category: "summary", user_id: actor!.id!, params: { kind: "wa_ready" }, link: "/whatsapp/insights", dedupe: `waready:${l.linked_at}` }); return "started"; }
  catch (e) { if (!(e instanceof ApiError)) throw e; log("warn", "first_analysis_waits", { code: e.code, cid: c.cid }); return "waiting"; } // for example the hourly limit; the next sweep tries again
}
export async function syncStatus(c: Ctx): Promise<Row> {
  const l = (await link(c.env))!, [n] = await all(c.env, "SELECT COUNT(*) chats,COALESCE(SUM(rev>read_rev),0) unread FROM chat_facts"), m = (await one<{ n: number }>(c.env, "SELECT COUNT(*) n FROM messages WHERE direction<>'note'"))!.n;
  const t = l.analysis_task && l.analysis_task !== "skipped" ? await one(c.env, "SELECT status,conversation_id FROM ai_tasks WHERE id=? AND user_id=?", l.analysis_task, c.actor.id) : null;
  return { linked_at: l.linked_at, contacts: l.contacts_state, history: l.history_state, progress: l.history_progress, error: l.sync_error, chats: n!.chats, unread: n!.unread, messages: m, analysis: l.analysis_task === "skipped" ? "skipped" : l.analysis_task ? (t?.status ?? "started") : null, conversation_id: t?.conversation_id ?? null, can_retry: c.now - l.linked_at < SYNC_WINDOW && (l.contacts_state === "failed" || l.history_state === "failed") };
}
