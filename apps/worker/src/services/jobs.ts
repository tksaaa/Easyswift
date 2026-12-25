import { addDays, at, DAY, dayOf, dayStart } from "@easyswift/shared/time";
import type { Env, JobMessage } from "../env";
import { executeApproval, expireApprovals } from "../ai/approvals";
import { resendCampaigns, runCampaign } from "../ai/campaigns";
import { dropConversation, resumeTasks, runTask } from "../ai/engine";
import { expireDocuments } from "../ai/knowledge";
import { runMedia } from "../ai/media";
import { runPublication } from "../ai/social";
import { all, ApiError, batch, insert, log, notFound, one, run, st, systemCtx, uid, update, type Ctx, type Row } from "../lib";
import { backup } from "./backup";
import { health } from "./health";
import { issueDocuments } from "./finance";
import { notice, notify } from "./notify";
import { createOrder } from "./orders";
import { generateReport, runSchedules } from "./reports";
import { flagOn, getSettings } from "./settings";
import { deliver, processWebhook, queueMessage } from "./whatsapp";
import { chatJobs, requestSync, startChatJob } from "./whatsapp-sync";
import { whatsapp } from "../adapters/whatsapp";
import { customersInSegment } from "./analytics";

/** Durable first: the row exists before the queue is told, so a lost queue message is only a delay. */
export async function enqueue(c: Ctx, kind: string, payload: Row = {}, dedupe?: string) {
  const id = uid("job"), n = (await insert(c.env, "background_jobs", { id, created_at: c.now, kind, payload: JSON.stringify(payload), correlation_id: c.cid, dedupe_key: dedupe }, "ON CONFLICT DO NOTHING").run()).meta.changes;
  if (n) try { await c.env.JOBS.send({ kind: "job", id }); } catch { log("warn", "queue_unavailable", { cid: c.cid }); }
  return n ? id : null;
}
/** The agent's own queue. Each kind carries on something a person started or approved; none can begin a new task. */
const AI: Partial<Record<JobMessage["kind"], (env: Env, id: string) => Promise<unknown>>> = { ai_task: runTask, ai_approval: executeApproval, ai_media: runMedia, ai_publish: (env, id) => (id.startsWith("aic_") ? runCampaign(env, id) : runPublication(env, id)) };
const HANDLERS: Record<string, (c: Ctx, p: Row) => Promise<unknown>> = {
  backup: (c) => backup(c.env, c.now), aggregate: (c, p) => aggregate(c, p.day), report: (c, p) => generateReport(c, p.kind, p.language, { dedupe: p.dedupe }), campaign: (c, p) => sendCampaign(c, p.id), documents: (c, p) => issueDocuments(c, p.order_id, p.payment_id),
  wa_sync: (c) => requestSync(c), chats: (c) => chatJobs(c),
};
async function runJob(env: Env, id: string) {
  const j = await one(env, "SELECT * FROM background_jobs WHERE id=?", id); if (!j || j.status === "done" || j.status === "dead") return;
  const c = systemCtx(env, j.correlation_id ?? undefined); c.actor = { ...c.actor, permissions: new Set(["finance.read", "analytics.read", "customers.read"]) };
  try { const h = HANDLERS[j.kind]; if (!h) throw new Error("unknown job " + j.kind); const out = await h(c, JSON.parse(j.payload || "{}")); await run(env, "UPDATE background_jobs SET status='done', attempts=attempts+1, finished_at=?, error=NULL, payload=? WHERE id=?", Date.now(), JSON.stringify({ ...JSON.parse(j.payload || "{}"), result: out ?? null }).slice(0, 2000), id); }
  catch (e) { const dead = j.attempts + 1 >= 5; await run(env, "UPDATE background_jobs SET status=?, attempts=attempts+1, error=? WHERE id=?", dead ? "dead" : "failed", String(e).slice(0, 300), id); await notify(c, { category: "job_failed", severity: dead ? "critical" : "warning", permission: "system.read", params: { kind: j.kind }, link: "/admin/health", dedupe: `job:${id}` }); throw e; }
}
export async function consume(b: MessageBatch<JobMessage>, env: Env) {
  for (const m of b.messages) {
    if (b.queue.endsWith("-dlq")) { log("error", "dead_letter", { kind: m.body.kind, id: m.body.id }); const c = systemCtx(env); await notify(c, { category: "job_failed", severity: "critical", permission: "system.read", params: { kind: m.body.kind }, link: "/admin/health", dedupe: `dlq:${m.body.id}` }); m.ack(); continue; }
    try { let again = false; if (m.body.kind === "webhook") await processWebhook(env, m.body.id); else if (m.body.kind === "wa_send") again = await deliver(env, m.body.id); else if (AI[m.body.kind]) await AI[m.body.kind]!(env, m.body.id); else await runJob(env, m.body.id); if (again) m.retry({ delaySeconds: Math.min(600, 15 * 2 ** m.attempts) }); else m.ack(); }
    catch (e) { log("error", "job_error", { kind: m.body.kind, id: m.body.id, attempt: m.attempts, error: String(e).slice(0, 200) }); m.retry({ delaySeconds: Math.min(600, 10 * 2 ** m.attempts) }); }
  }
}
/** Manual recovery from the health screen: puts one failed item back in line. */
export async function retryFailed(c: Ctx, kind: string, id: string) {
  const t = kind === "webhook" ? "webhook_events" : "background_jobs"; if (!(await run(c.env, `UPDATE ${t} SET status='pending', attempts=0 WHERE id=? AND status IN ('failed','dead')`, id))) throw notFound();
  await c.env.JOBS.send({ kind: kind === "webhook" ? "webhook" : "job", id });
}

/* ── Every five minutes ── */
export async function sweep(c: Ctx) {
  const old = c.now - 120_000, msgs: { body: JobMessage }[] = [
    ...(await all(c.env, "SELECT id FROM webhook_events WHERE status IN ('pending','failed') AND received_at<? AND attempts<5 LIMIT 50", old)).map((r) => ({ body: { kind: "webhook" as const, id: r.id } })), ...(await all(c.env, "SELECT id FROM messages WHERE status='queued' AND created_at<? LIMIT 50", old)).map((r) => ({ body: { kind: "wa_send" as const, id: r.id } })), ...(await all(c.env, "SELECT id FROM background_jobs WHERE status IN ('pending','failed') AND created_at<? AND attempts<5 LIMIT 50", old)).map((r) => ({ body: { kind: "job" as const, id: r.id } }))];
  if (msgs.length) await c.env.JOBS.sendBatch(msgs.slice(0, 100));
  // stuck mid-send: it may have gone out, so mark it for a person rather than sending twice
  await run(c.env, "UPDATE messages SET status='failed', error='delivery_unknown' WHERE status='sending' AND created_at<?", c.now - 15 * 60_000);
  await expireApprovals(c); await resumeTasks(c); await resendCampaigns(c); await startChatJob(c);
  return msgs.length;
}
export async function watch(c: Ctx) {
  const s = await getSettings(c.env), late = c.now - s.delay_threshold_min * 60_000, soon = c.now + s.upcoming_alert_min * 60_000, list: D1PreparedStatement[] = [];
  const add = (rows: Row[], category: "delayed" | "unassigned" | "upcoming" | "pending", severity: "info" | "warning") => rows.forEach((o) => list.push(notice(c, { category, severity, permission: "orders.read", params: { ref: o.ref }, link: `/orders/${o.id}`, dedupe: `${category}:${o.id}:${o.scheduled_start ?? ""}` })));
  add(await all(c.env, "SELECT id,ref,scheduled_start FROM orders WHERE status IN ('scheduled','assigned','on_the_way') AND scheduled_start<? AND scheduled_start>? LIMIT 50", late, c.now - DAY), "delayed", "warning");
  add(await all(c.env, "SELECT id,ref,scheduled_start FROM orders WHERE status IN ('confirmed','scheduled') AND scheduled_start BETWEEN ? AND ? LIMIT 50", c.now, soon), "unassigned", "warning");
  add(await all(c.env, "SELECT id,ref,scheduled_start FROM orders WHERE status='assigned' AND scheduled_start BETWEEN ? AND ? LIMIT 50", c.now, soon), "upcoming", "info");
  add(await all(c.env, "SELECT id,ref,scheduled_start FROM orders WHERE status IN ('draft','pending_confirmation') AND created_at BETWEEN ? AND ? LIMIT 50", c.now - DAY, c.now - 1800_000), "pending", "info");
  if (list.length) await batch(c.env, list);
  if (await flagOn(c.env, "booking_reminders")) await reminders(c);
}
/** Appointment reminders use an approved template and only reach customers who have not opted out. */
async function reminders(c: Ctx) {
  const tpl = await all(c.env, "SELECT id,language,body FROM message_templates WHERE purpose='booking_reminder' AND approval='approved' AND active=1"); if (!tpl.length) return;
  const { timeOf } = await import("@easyswift/shared/time");
  for (const o of await all(c.env, "SELECT o.id,o.ref,o.scheduled_start,c.language,v.id conv FROM orders o JOIN customers c ON c.id=o.customer_id JOIN conversations v ON v.customer_id=c.id WHERE o.status IN ('scheduled','assigned') AND c.opted_out=0 AND o.scheduled_start BETWEEN ? AND ? LIMIT 50", c.now + 2 * 3600_000, c.now + 3 * 3600_000)) {
    const t = tpl.find((x) => x.language === o.language) ?? tpl[0]!, vals = [timeOf(o.scheduled_start), o.ref], n = new Set(t.body.match(/\{\{\d+\}\}/g) ?? []).size;
    try { await queueMessage(c, o.conv, { template_id: t.id, params: vals.slice(0, n), order_id: o.id }, `remind-${o.id}-${o.scheduled_start}`); } catch (e) { if (!(e instanceof ApiError)) throw e; }
  }
}

/* ── Nightly ── */
export async function aggregate(c: Ctx, day: string) {
  const a = dayStart(day);
  await batch(c.env, [st(c.env, "DELETE FROM geo_aggregates WHERE day=?", day), st(c.env, "INSERT INTO geo_aggregates (day,zone_id,district_id,orders,completed,cancelled,revenue_minor) SELECT ?1,COALESCE(zone_id,''),COALESCE(district_id,''),COUNT(*),SUM(status='completed'),SUM(status='cancelled'),COALESCE(SUM(CASE WHEN status='completed' THEN total_minor-tax_minor+subscription_value_minor END),0) FROM orders WHERE COALESCE(scheduled_start,created_at)>=?2 AND COALESCE(scheduled_start,created_at)<?3 GROUP BY 2,3", day, a, a + DAY)]);
}
export async function recurring(c: Ctx) {
  if (!(await flagOn(c.env, "recurring_bookings"))) return;
  const until = addDays(dayOf(c.now), 7);
  for (const r of await all(c.env, "SELECT r.*,l.lat,l.lng,l.address,l.source,l.verified FROM recurring_bookings r LEFT JOIN customer_locations l ON l.id=r.location_id WHERE r.active=1 AND r.next_on<=? LIMIT 100", until)) {
    if (r.ends_on && r.next_on > r.ends_on) { await run(c.env, "UPDATE recurring_bookings SET active=0 WHERE id=?", r.id); continue; }
    // creates a draft: staff still confirm every visit
    try { if (r.next_on >= dayOf(c.now)) await createOrder(c, { customer_id: r.customer_id, vehicle_id: r.vehicle_id, items: [{ service_id: r.service_id, qty: 1 }], scheduled_start: at(r.next_on, r.time), lat: r.lat, lng: r.lng, address: r.address, location_source: r.source, location_verified: !!r.verified, source: "recurring", recurring_id: r.id }, `rec:${r.id}:${r.next_on}`); }
    catch (e) { if (!(e instanceof ApiError)) throw e; await notify(c, { category: "job_failed", severity: "warning", permission: "orders.write", params: { kind: "recurring", code: e.code }, link: "/orders/calendar", dedupe: `rec:${r.id}:${r.next_on}` }); }
    await update(c.env, "recurring_bookings", r.id, { next_on: addDays(r.next_on, r.interval_days), updated_at: c.now }).run();
  }
}
export async function nightly(c: Ctx) {
  const today = dayOf(c.now), s = await getSettings(c.env);
  await run(c.env, "UPDATE subscriptions SET status='expired', updated_at=? WHERE status='active' AND expires_on<?", c.now, today);
  for (const x of await all(c.env, "SELECT id FROM subscriptions WHERE status='active' AND expires_on BETWEEN ? AND ?", today, addDays(today, 5))) await notify(c, { category: "subscription_expiry", permission: "growth.read", link: "/customers/subscriptions", dedupe: `subexp:${x.id}` });
  for (const x of await all(c.env, "SELECT id,name_en,stock FROM inventory_items WHERE active=1 AND reorder_at>0 AND stock<=reorder_at")) await notify(c, { category: "low_stock", severity: "warning", permission: "inventory.read", params: { item: x.name_en, stock: x.stock }, link: "/inventory/alerts", dedupe: `stock:${x.id}:${today}` });
  for (const x of await all(c.env, "SELECT id,name FROM equipment WHERE status<>'retired' AND next_maintenance_on IS NOT NULL AND next_maintenance_on<=?", addDays(today, 3))) await notify(c, { category: "maintenance", severity: "warning", permission: "inventory.read", params: { item: x.name }, link: "/inventory/maintenance", dedupe: `maint:${x.id}:${today.slice(0, 7)}` });
  for (const x of await all(c.env, "SELECT id,name_en,CASE WHEN next_maintenance_on<=?1 THEN 'maintenance' ELSE 'registration' END what FROM fleet_vehicles WHERE status<>'inactive' AND (next_maintenance_on<=?1 OR registration_expires_on<=?1 OR insurance_expires_on<=?1)", addDays(today, 14))) await notify(c, { category: "maintenance", severity: "warning", permission: "workforce.read", params: { item: x.name_en }, link: "/workforce/fleet", dedupe: `fleet:${x.id}:${x.what}:${today.slice(0, 7)}` });
  await recurring(c); await retention(c, s);
  for (const d of [addDays(today, -1), addDays(today, -2)]) await enqueue(c, "aggregate", { day: d }, `agg:${d}:${today}`);
  await enqueue(c, "backup", {}, `backup:${today}`);
  const w = whatsapp(c.env); if (w) { const h = await w.health(); await health(c.env, "whatsapp", w.name, h.ok, h.detail); if (!h.ok) await notify(c, { category: "integration", severity: "critical", permission: "system.read", params: { kind: "whatsapp" }, link: "/admin/integrations", dedupe: `wahealth:${today}` }); }
}
/** Deletes what the owner's retention settings say has expired. Zero means keep. Financial and audit rows are never touched. */
export async function retention(c: Ctx, s: Row) {
  const before = (d: number) => c.now - d * DAY;
  await batch(c.env, [st(c.env, "DELETE FROM sessions WHERE expires_at<?", c.now), st(c.env, "DELETE FROM rate_limits WHERE reset_at<?", c.now), st(c.env, "DELETE FROM travel_estimates WHERE expires_at<?", c.now), st(c.env, "DELETE FROM request_metrics WHERE hour<?", Math.floor(before(90) / 3600_000)), st(c.env, "DELETE FROM notifications WHERE at<?", before(90)),
    st(c.env, "UPDATE webhook_events SET payload=NULL WHERE status='done' AND payload IS NOT NULL AND processed_at<?", before(1)), st(c.env, "DELETE FROM webhook_events WHERE status IN ('done','dead') AND received_at<?", before(s.retain_webhook_days)), s.retain_message_days > 0 && st(c.env, "UPDATE messages SET body=NULL, payload=NULL WHERE created_at<? AND body IS NOT NULL", before(s.retain_message_days)), st(c.env, "DELETE FROM booking_intents WHERE status='open' AND expires_at<?", c.now)]);
  if (s.retain_media_days > 0) for (const m of await all(c.env, "SELECT id,r2_key FROM media_assets WHERE deleted_at IS NULL AND kind IN ('before','after','whatsapp') AND created_at<? LIMIT 200", before(s.retain_media_days))) { await c.env.MEDIA.delete(m.r2_key); await run(c.env, "UPDATE media_assets SET deleted_at=? WHERE id=?", c.now, m.id); }
  await expireDocuments(c, dayOf(c.now)); await run(c.env, "DELETE FROM ai_oauth_states WHERE expires_at<?", c.now);
  if (s.retain_ai_days > 0) for (const v of await all(c.env, "SELECT id FROM ai_conversations WHERE updated_at<? LIMIT 200", before(s.retain_ai_days))) await dropConversation(c, v.id); // costs, approvals and events stay
  let cursor: string | undefined; do { const l = await c.env.BACKUPS.list({ prefix: "d1/", cursor, limit: 500 }), old = l.objects.filter((o) => o.uploaded.getTime() < before(s.retain_backup_days)).map((o) => o.key); if (old.length) await c.env.BACKUPS.delete(old); cursor = l.truncated ? l.cursor : undefined; } while (cursor);
}
/** Consent is checked again for every recipient at send time; one send per customer per campaign. */
export async function sendCampaign(c: Ctx, id: string) {
  if (!(await flagOn(c.env, "marketing_automation"))) throw new Error("marketing_automation is off");
  const k = await one(c.env, "SELECT * FROM campaigns WHERE id=? AND status='active'", id); if (!k?.template_id) throw new Error("campaign not ready");
  const ids = new Set(k.audience === "all_consented" ? [] : (await customersInSegment(c, k.audience)).map((x) => x.id)); let sent = 0;
  const people = await all(c.env, "SELECT c.id,c.name,v.id conv FROM customers c JOIN conversations v ON v.customer_id=c.id WHERE c.status='active' AND c.marketing_consent=1 AND c.opted_out=0 AND NOT EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign_id=?1 AND s.customer_id=c.id) AND (?2 IS NULL OR EXISTS (SELECT 1 FROM orders o WHERE o.customer_id=c.id AND o.zone_id=?2)) LIMIT 500", id, k.zone_id);
  for (const p of people) { if (k.audience !== "all_consented" && !ids.has(p.id)) continue; try { const m = await queueMessage(c, p.conv, { template_id: k.template_id, params: [], marketing: true }, `camp-${id}-${p.id}`); await insert(c.env, "campaign_sends", { campaign_id: id, customer_id: p.id, message_id: m.id, at: c.now }, "ON CONFLICT DO NOTHING").run(); sent++; } catch (e) { if (!(e instanceof ApiError)) throw e; if (e.code === "template_params") throw e; } }
  return { sent };
}
export async function scheduled(cron: string, env: Env) {
  const c = systemCtx(env); c.actor = { ...c.actor, permissions: new Set(["finance.read", "analytics.read", "customers.read"]) };
  const steps: [string, () => Promise<unknown>][] = cron === "0 * * * *" ? [["reports", () => runSchedules(c)]] : cron === "30 20 * * *" ? [["nightly", () => nightly(c)]] : [["sweep", () => sweep(c)], ["watch", () => watch(c)]];
  for (const [name, f] of steps) try { await f(); } catch (e) { log("error", "cron_failed", { name, error: String(e).slice(0, 300) }); await notify(c, { category: "job_failed", severity: "critical", permission: "system.read", params: { kind: name }, link: "/admin/health", dedupe: `cron:${name}:${dayOf(c.now)}` }); }
}
