import { DAY, dayOf } from "@easyswift/shared/time";
import { all, ApiError, bad, batch, insert, one, run, uid, update, type Ctx, type Row } from "../lib";
import { loadActor } from "../auth";
import type { Env } from "../env";
import { customersInSegment } from "../services/analytics";
import { flagOn, getSettings } from "../services/settings";
import { queueMessage, windowOpen } from "../services/whatsapp";
import { whatsapp } from "../adapters/whatsapp";
import { L, type ToolOut } from "./analysis";
import { register, type Check } from "./approvals";
import { reserve, settle, toMicros } from "./budget";
import { event, json } from "./core";

/* The people, the words and the count are fixed before the owner is asked, and consent is checked again for each person when the message leaves. */
export interface Audience { inactive_days?: number; segment?: string; zone_id?: string | null }
export interface Person { id: string; name: string; language: "ar" | "en"; conversation_id: string }
const MAX = 500, REST_DAYS = 7, STEP = 60;
export async function eligible(c: Ctx, a: Audience): Promise<{ people: Person[]; matched: number; excluded: Record<string, number> }> {
  const days = a.inactive_days ?? null, seg = a.segment ? new Set((await customersInSegment(c, a.segment as Parameters<typeof customersInSegment>[1])).map((x) => x.id)) : null;
  if (days == null && !seg) throw bad("audience_missing"); if (days != null && (days < 1 || days > 1000)) throw bad("audience_missing");
  const rows = (await all(c.env, `SELECT c.id,c.name,c.language,c.status,c.opted_out,c.marketing_consent,c.phone,v.id conv,
    EXISTS (SELECT 1 FROM orders o WHERE o.customer_id=c.id AND o.status NOT IN ('completed','cancelled')) open,
    EXISTS (SELECT 1 FROM messages m JOIN message_templates t ON t.id=m.template_id WHERE m.conversation_id=v.id AND m.direction='out' AND t.category='marketing' AND m.status<>'failed' AND m.created_at>?2) recent
    FROM customers c LEFT JOIN conversations v ON v.customer_id=c.id
    WHERE c.status NOT IN ('merged','erased') AND (?1 IS NULL OR (SELECT MAX(o.completed_at) FROM orders o WHERE o.customer_id=c.id AND o.status='completed')<?1) AND (?3 IS NULL OR EXISTS (SELECT 1 FROM orders o WHERE o.customer_id=c.id AND o.zone_id=?3)) ORDER BY c.id LIMIT 5000`, days == null ? null : c.now - days * DAY, c.now - REST_DAYS * DAY, a.zone_id ?? null)).filter((r) => !seg || seg.has(r.id));
  const excluded: Record<string, number> = {}, people: Person[] = [], no = (k: string) => { excluded[k] = (excluded[k] ?? 0) + 1; };
  for (const r of rows) { if (r.status !== "active") no("not_active"); else if (r.opted_out) no("opted_out"); else if (!r.marketing_consent) no("no_marketing_consent"); else if (!r.phone || !r.conv) no("no_whatsapp_chat"); else if (r.open) no("has_open_booking"); else if (r.recent) no("contacted_recently"); else if (people.length >= MAX) no("over_limit"); else people.push({ id: r.id, name: r.name, language: r.language === "en" ? "en" : "ar", conversation_id: r.conv }); }
  return { people, matched: rows.length, excluded };
}
export const EXCLUDED: Record<string, [string, string]> = { not_active: ["Blocked customer", "عميل محظور"], opted_out: ["Asked not to be messaged", "طلب عدم المراسلة"], no_marketing_consent: ["No marketing consent", "لا توجد موافقة تسويقية"], no_whatsapp_chat: ["No WhatsApp conversation", "لا توجد محادثة واتساب"], has_open_booking: ["Has an open booking", "لديه حجز مفتوح"], contacted_recently: ["Got a campaign in the last 7 days", "وصلته حملة خلال 7 أيام"], over_limit: ["Over the limit of 500", "تجاوز حد 500"] };
export async function segmentReport(c: Ctx, a: Audience): Promise<ToolOut> {
  const e = await eligible(c, a), left = Object.entries(e.excluded).map(([k, n]) => ({ reason_en: EXCLUDED[k]![0], reason_ar: EXCLUDED[k]![1], n })), ar = e.people.filter((p) => p.language === "ar").length;
  return { basis: "recorded", data: { matched: e.matched, eligible: e.people.length, arabic: ar, english: e.people.length - ar, excluded: e.excluded }, say_en: `${e.matched} customers match; ${e.people.length} may be messaged (${ar} in Arabic, ${e.people.length - ar} in English).`, say_ar: `${e.matched} عميل يطابقون الشرط، ويمكن مراسلة ${e.people.length} منهم (${ar} بالعربية و${e.people.length - ar} بالإنجليزية).`, blocks: left.length ? [{ type: "table", title: "excluded", basis: "recorded", columns: [L("reason", "Left out because", "سبب الاستبعاد"), L("n", "Customers", "العملاء", "number")], rows: left }] : [] };
}
const fill = (body: string, name: string) => body.replace(/\{\{1\}\}/g, name.split(/\s+/)[0]!), slots = (b: string) => new Set(b.match(/\{\{\d+\}\}/g) ?? []).size;
async function template(c: Ctx, id: string | null | undefined, lang: string): Promise<Row | null> {
  if (id) { const t = await one(c.env, "SELECT * FROM message_templates WHERE id=? AND active=1", id); if (!t) throw bad("template_missing"); if (t.language !== lang) throw bad("template_language"); return t; }
  return one(c.env, "SELECT * FROM message_templates WHERE language=? AND active=1 AND category='marketing' ORDER BY approval='approved' DESC,updated_at DESC LIMIT 1", lang);
}
async function perMessage(c: Ctx) { const s = await getSettings(c.env), f = s.ai_whatsapp_message_fils as number; return f > 0 ? toMicros(f, s.ai_usd_aed_rate_e4) : null; }

register("whatsapp.campaign", {
  needs: ["ai.use", "customers.read", "whatsapp.write"], editable: ["name", "inactive_days", "segment", "zone_id", "template_ar", "template_en"],
  async prepare(c, i) {
    const aud: Audience = { inactive_days: i.inactive_days ?? undefined, segment: i.segment ?? undefined, zone_id: i.zone_id ?? null }, e = await eligible(c, aud), [ar, en] = await Promise.all([template(c, i.template_ar, "ar"), template(c, i.template_en, "en")]), name = String(i.name ?? "").trim().slice(0, 120) || `Campaign ${dayOf(c.now)}`;
    const pick = (p: Person) => (p.language === "en" ? (en ?? ar) : (ar ?? en)), list = e.people.filter(pick).map((p) => ({ customer_id: p.id, name: p.name, language: pick(p)!.language as string, conversation_id: p.conversation_id, template_id: pick(p)!.id as string, params: slots(pick(p)!.body) ? [p.name.split(/\s+/)[0]!] : [], body: fill(pick(p)!.body, p.name) })), used = [ar, en].filter((t): t is Row => !!t && list.some((x) => x.template_id === t.id)), one_ = await perMessage(c), cost = one_ == null ? null : one_ * list.length;
    const checks: Check[] = [{ code: "has_recipients", ok: list.length > 0, detail: list.length }, { code: "template_found", ok: used.length > 0 }, { code: "template_approved", ok: used.length > 0 && used.every((t) => t.approval === "approved") }, { code: "template_params", ok: used.every((t) => slots(t.body) <= 1) }, { code: "whatsapp_connected", ok: !!whatsapp(c.env) }, { code: "marketing_enabled", ok: await flagOn(c.env, "marketing_automation") }, { code: "consent_checked", ok: true }, { code: "opt_outs_removed", ok: true, detail: e.excluded.opted_out ?? 0 }];
    return { payload: { name, audience: aud as Row, recipients: list.map(({ name: _n, ...x }) => x), est_micros: cost }, preview: { title_en: `Send a WhatsApp campaign: ${name}`, title_ar: `إرسال حملة واتساب: ${name}`, content: used.map((t) => ({ label: `${t.name} · ${t.language}`, text: fill(t.body, "◻") })), account: c.env.WHATSAPP_ADAPTER === "meta" ? `Meta ${c.env.WHATSAPP_PHONE_NUMBER_ID}` : c.env.WHATSAPP_ADAPTER === "dev" ? "development (not real)" : null, recipients: list.map((x) => ({ id: x.customer_id, name: x.name, language: x.language })), recipient_count: list.length, excluded: e.excluded, cost_micros: cost, cost_note: cost == null ? "whatsapp_price_unknown" : undefined, checks, impact_en: `${list.length} customers will get one message each. A message that has been sent cannot be taken back.`, impact_ar: `ستصل رسالة واحدة لكل عميل من ${list.length} عميل. لا يمكن استرجاع الرسالة بعد إرسالها.` } };
  },
  async execute(c, x, a) {
    const id = uid("aic"), camp = uid("cmp"), list = x.recipients as Row[], requester = (await loadActor(c.env, a.requested_by))!;
    await settle(c, await reserve({ ...c, actor: requester }, { key: `approval:${a.id}`, provider: "whatsapp", model: "marketing-template", feature: "whatsapp", est_micros: x.est_micros, task_id: a.task_id, conversation_id: a.conversation_id, approval_id: a.id }), { cost_micros: x.est_micros, estimated: true, units: list.length });
    await batch(c.env, [insert(c.env, "campaigns", { id: camp, created_at: c.now, updated_at: c.now, name: x.name, channel: "whatsapp", tracking_code: `AI${id.slice(-6).toUpperCase()}`, starts_on: dayOf(c.now), status: "active", audience: x.audience.segment ?? "inactive", template_id: list[0]!.template_id, zone_id: x.audience.zone_id, notes: `ai:${a.id}` }), insert(c.env, "ai_campaigns", { id, created_at: c.now, updated_at: c.now, user_id: a.requested_by, task_id: a.task_id, conversation_id: a.conversation_id, name: x.name, segment: JSON.stringify(x.audience), template_ar: list.find((r) => r.language === "ar")?.template_id, template_en: list.find((r) => r.language === "en")?.template_id, status: "sending", eligible: list.length, excluded: JSON.stringify(json<Row>(a.preview, {}).excluded ?? {}), est_cost_micros: x.est_micros, campaign_id: camp })]);
    await c.env.DB.prepare("INSERT INTO ai_campaign_recipients (campaign_id,customer_id,language,template_id,body) SELECT ?1,json_extract(value,'$.customer_id'),json_extract(value,'$.language'),json_extract(value,'$.template_id'),json_extract(value,'$.body') FROM json_each(?2)").bind(id, JSON.stringify(list)).run();
    await c.env.AI_JOBS.send({ kind: "ai_publish", id }); return { campaign: id, recipients: list.length, queued: true };
  },
});
/** Sends in small parts so one run never does too much. Each person has one row and one message key, so a repeat cannot send twice. */
export async function runCampaign(env: Env, id: string): Promise<void> {
  const k = await one(env, "SELECT * FROM ai_campaigns WHERE id=? AND status='sending'", id); if (!k) return; const ap = (await one(env, "SELECT id,decided_by FROM ai_approvals WHERE id=(SELECT substr(notes,4) FROM campaigns WHERE id=?)", k.campaign_id)), actor = ap && (await loadActor(env, ap.decided_by)), now = Date.now();
  if (!ap || !actor?.permissions.has("ai.approve")) { await batch(env, [update(env, "ai_campaigns", id, { status: "stopped", updated_at: now, finished_at: now })]); return; }
  const c: Ctx = { env, actor, cid: id, now };
  for (const r of await all(env, "SELECT r.*,v.id conv,c.name FROM ai_campaign_recipients r JOIN customers c ON c.id=r.customer_id LEFT JOIN conversations v ON v.customer_id=r.customer_id WHERE r.campaign_id=? AND r.status='planned' LIMIT ?", id, STEP)) {
    let status = "queued", why: string | null = null, msg: string | null = null;
    try { const t = await one(env, "SELECT body FROM message_templates WHERE id=?", r.template_id); if (!t || fill(t.body, r.name) !== r.body) throw bad("content_changed"); msg = (await queueMessage(c, r.conv, { template_id: r.template_id, params: slots(t.body) ? [String(r.name).split(/\s+/)[0]!] : [], marketing: true }, `aicamp-${ap.id}-${r.customer_id}`)).id; } catch (e) { if (!(e instanceof ApiError)) throw e; status = "skipped"; why = e.code; }
    await batch(env, [env.DB.prepare("UPDATE ai_campaign_recipients SET status=?,skip_reason=?,message_id=?,at=? WHERE campaign_id=? AND customer_id=?").bind(status, why, msg, now, id, r.customer_id), !!msg && insert(env, "campaign_sends", { campaign_id: k.campaign_id, customer_id: r.customer_id, message_id: msg, at: now }, "ON CONFLICT DO NOTHING")]);
  }
  if (await one(env, "SELECT 1 x FROM ai_campaign_recipients WHERE campaign_id=? AND status='planned' LIMIT 1", id)) { await env.AI_JOBS.send({ kind: "ai_publish", id }); return; }
  await batch(env, [update(env, "ai_campaigns", id, { status: "sent", updated_at: now, finished_at: now }), event(c, "publish", "campaign_handed_over", { campaign: id }, "info", k.task_id)]);
}
/** What really happened, counted from WhatsApp receipts and bookings. A booking counts when the customer ordered within 14 days of the message. */
export async function campaignReport(c: Ctx, id: string): Promise<Row> {
  const k = await one(c.env, "SELECT * FROM ai_campaigns WHERE id=?", id); if (!k) throw bad("campaign_missing");
  const [m, skipped, r] = await Promise.all([one(c.env, "SELECT COUNT(*) planned,SUM(r.status='queued') queued,SUM(m.status IN ('sent','delivered','read')) sent,SUM(m.status IN ('delivered','read')) delivered,SUM(m.status='read') read,SUM(m.status='failed') failed,SUM(EXISTS (SELECT 1 FROM messages i WHERE i.conversation_id=m.conversation_id AND i.direction='in' AND i.created_at>m.created_at AND i.created_at<m.created_at+7*86400000)) replied FROM ai_campaign_recipients r LEFT JOIN messages m ON m.id=r.message_id WHERE r.campaign_id=?", id), all(c.env, "SELECT skip_reason reason,COUNT(*) n FROM ai_campaign_recipients WHERE campaign_id=? AND status='skipped' GROUP BY 1", id),
    one(c.env, "SELECT COUNT(DISTINCT o.id) bookings,COUNT(DISTINCT CASE WHEN o.status='completed' THEN o.id END) completed,COALESCE(SUM(CASE WHEN o.status='completed' THEN o.total_minor-o.tax_minor END),0) revenue_minor FROM ai_campaign_recipients r JOIN orders o ON o.customer_id=r.customer_id AND o.status<>'cancelled' AND o.created_at>r.at AND o.created_at<r.at+14*86400000 WHERE r.campaign_id=? AND r.status='queued'", id)]);
  const { revenue_minor, ...rest } = r!; return { ...k, excluded: json(k.excluded, {}), segment: json(k.segment, {}), ...m, skipped, ...rest, ...(c.actor.permissions.has("finance.read") ? { revenue_minor } : {}), window_days: 14, simulated: c.env.WHATSAPP_ADAPTER === "dev" };
}

register("whatsapp.message", {
  needs: ["ai.use", "customers.read", "whatsapp.write"], editable: ["text"],
  async prepare(c, i) {
    const who = await one(c.env, "SELECT name,opted_out,status FROM customers WHERE id=?", i.customer_id ?? null); if (!who) throw bad("customer_missing"); const conv = await one(c.env, "SELECT * FROM conversations WHERE customer_id=?", i.customer_id), text = String(i.text ?? "").trim().slice(0, 4000);
    return { payload: { customer_id: i.customer_id, conversation_id: conv?.id ?? null, text }, preview: { title_en: `Send a WhatsApp message to ${who.name}`, title_ar: `إرسال رسالة واتساب إلى ${who.name}`, content: [{ label: "WhatsApp", text }], account: c.env.WHATSAPP_ADAPTER === "dev" ? "development (not real)" : (c.env.WHATSAPP_PHONE_NUMBER_ID ?? null), recipients: [{ id: i.customer_id, name: who.name }], recipient_count: 1, cost_micros: 0, checks: [{ code: "has_text", ok: !!text }, { code: "whatsapp_connected", ok: !!whatsapp(c.env) }, { code: "has_conversation", ok: !!conv }, { code: "reply_window_open", ok: !!conv && windowOpen(conv, c.now) }, { code: "customer_active", ok: who.status === "active" }], impact_en: "One customer gets this text. It cannot be taken back.", impact_ar: "سيصل هذا النص لعميل واحد ولا يمكن استرجاعه." } };
  },
  async execute(c, x, a) { const m = await queueMessage(c, x.conversation_id, { text: x.text }, `aimsg-${a.id}`); return { message: m.id, queued: true }; },
});
export async function resendCampaigns(c: Ctx) { for (const k of await all(c.env, "SELECT id FROM ai_campaigns WHERE status='sending' AND updated_at<? LIMIT 10", c.now - 300_000)) { await run(c.env, "UPDATE ai_campaigns SET updated_at=? WHERE id=?", c.now, k.id); await c.env.AI_JOBS.send({ kind: "ai_publish", id: k.id }); } }
