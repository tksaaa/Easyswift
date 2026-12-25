import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { DAY } from "@easyswift/shared/time";
import { sign } from "../../apps/worker/src/adapters/whatsapp";
import { runTask } from "../../apps/worker/src/ai/engine";
import type { Env } from "../../apps/worker/src/env";
import { chatJobs, requestSync, startChatJob } from "../../apps/worker/src/services/whatsapp-sync";
import { acceptWebhook, processWebhook } from "../../apps/worker/src/services/whatsapp";
import { retrySync } from "../../apps/worker/src/services/whatsapp-connect";
import { eraseCustomer } from "../../apps/worker/src/services/privacy";
import { count, ctxFor, E, ok, raw, rows, signIn, sys, world, type World } from "./helpers";

let w: World, n = 0;
const env: Env = { ...E, WHATSAPP_ADAPTER: "meta", WHATSAPP_API_VERSION: "v27.0", WHATSAPP_PHONE_NUMBER_ID: "6789", WHATSAPP_ACCESS_TOKEN: "isolated-graph-token" };
beforeAll(async () => { w = await world(); });
/** A linked number as finishSignup leaves it. The credential is never opened here. */
const linkAt = async (at: number) => { await E.DB.prepare("DELETE FROM whatsapp_link").run(); await E.DB.prepare("INSERT INTO whatsapp_link (id,app_id,verified,credential,phone_id,waba_id,linked_at,linked_by) VALUES ('business','123','x','sealed','6789','999',?,?)").bind(at, w.owner.userId).run(); };
beforeEach(async () => { await linkAt(Date.now() - 60_000); });
afterAll(async () => { await E.DB.prepare("DELETE FROM whatsapp_link").run(); await new Promise((r) => setTimeout(r, 1000)); });
const link = async () => (await rows("SELECT * FROM whatsapp_link"))[0]!, phone = () => "97152" + String(1000000 + ++n * 7919 + Math.floor(Math.random() * 7000)).slice(0, 7), sec = (ms: number) => String(Math.floor(ms / 1000)), text = (body: string) => ({ type: "text", text: { body } });
const deliver = async (field: string, value: object, entry: object = {}) => { await acceptWebhook({ ...sys(), env }, { object: "whatsapp_business_account", entry: [{ id: "999", ...entry, changes: [{ field, value: { ...(field === "account_update" ? {} : { metadata: { phone_number_id: "6789" } }), ...value } }] }] }); for (const e of await rows("SELECT id FROM webhook_events WHERE status IN ('pending','failed') ORDER BY received_at,rowid")) await processWebhook(env, e.id); };
const history = (progress: number, threads: object[], chunk = ++n) => deliver("history", { history: [{ metadata: { phase: 0, chunk_order: chunk, progress }, threads }] });
const chats = async (now: number) => { let r = await chatJobs({ ...sys(now), env }); while (r.left) r = await chatJobs({ ...sys(now), env }); return r; };

it("asks Meta for contacts and then chats, once each, and repeats only what was not accepted", async () => {
  const sent: string[] = []; let busy = true;
  const graph: typeof fetch = async (url, init) => { expect(String(url)).toBe("https://graph.facebook.com/v27.0/6789/smb_app_data"); expect(new Headers(init?.headers).get("authorization")).toBe("Bearer isolated-graph-token"); const b = JSON.parse(String(init?.body)); expect(b.messaging_product).toBe("whatsapp"); sent.push(b.sync_type); if (b.sync_type === "history" && busy) return Response.json({ error: { code: 131000 } }, { status: 500 }); return Response.json({ messaging_product: "whatsapp", request_id: "r" }); };
  const c = { ...sys(), env };
  await expect(requestSync(c, graph)).rejects.toThrow("meta_131000"); expect(await link()).toMatchObject({ contacts_state: "requested", history_state: null, sync_error: "meta_131000" });
  busy = false; await requestSync(c, graph); await requestSync(c, graph); expect(sent).toEqual(["smb_app_state_sync", "history", "history"]); expect(await link()).toMatchObject({ history_state: "requested", sync_error: null });
  expect(JSON.stringify(await rows("SELECT * FROM audit_logs"))).not.toContain("isolated-graph-token");
});
it("reports a refusal, lets only the owner repeat it, and stops after Meta's one-day limit", async () => {
  const c = { ...sys(), env }, no: typeof fetch = async () => Response.json({ error: { code: 100 } }, { status: 400 }); await requestSync(c, no); expect(await link()).toMatchObject({ contacts_state: "failed", history_state: "failed", sync_error: "meta_100" });
  const owner = await ctxFor(w.owner); expect((await (await signIn("operations_manager")).post("/whatsapp/connect/sync")).status).toBe(403); await retrySync(owner); expect(await link()).toMatchObject({ contacts_state: null, history_state: null });
  await linkAt(Date.now() - DAY - 1000); await requestSync(c, () => { throw new Error("must not be called"); }); expect(await link()).toMatchObject({ history_state: "failed", sync_error: "too_late" }); await expect(retrySync(owner)).rejects.toMatchObject({ code: "whatsapp_sync_closed" });
});
it("old chats are read, named from the address book, and start exactly one analysis for the owner who linked the number", async () => {
  const a = phone(), b = phone(), friend = phone(), old = Date.now() - 40 * DAY, orders = await count("SELECT COUNT(*) n FROM orders"), tasks = await count("SELECT COUNT(*) n FROM ai_tasks"), pays = await count("SELECT COUNT(*) n FROM payments");
  await deliver("smb_app_state_sync", { state_sync: [{ type: "contact", action: "add", contact: { full_name: "Synthetic Regular", phone_number: a }, metadata: { timestamp: sec(old) } }] });
  expect(await count("SELECT COUNT(*) n FROM customers WHERE phone=?", "+" + a)).toBe(0);
  const visit = (k: number) => [{ id: `${a}.${k}a`, from: a, timestamp: sec(old - k * 14 * DAY), ...text("ابي غسيل خارجي للسيارة") }, { id: `${a}.${k}b`, from: "971500000000", timestamp: sec(old - k * 14 * DAY + 600_000), ...text("خلصنا الغسيل واستلمنا 50 كاش") }];
  await history(100, [{ id: a, messages: [...visit(0), ...visit(1)] }, { id: friend, messages: [{ id: friend + ".1", from: friend, timestamp: sec(old), ...text("متى بترجع البيت") }] }]);
  await history(40, [{ id: a, messages: visit(2) }, { id: b, messages: [{ id: b + ".1", from: b, timestamp: sec(old + 20 * DAY), ...text("بكم الغسيل الخارجي؟") }, { id: b + ".2", from: "971500000000", timestamp: sec(old + 20 * DAY + 300_000), ...text("50 درهم") }] }]);
  expect(await link()).toMatchObject({ history_state: "done", history_progress: 100 }); // the late part does not move it back
  expect((await rows("SELECT name,source,created_at FROM customers WHERE phone=?", "+" + a))[0]).toMatchObject({ name: "Synthetic Regular", source: "whatsapp_history", created_at: Math.floor((old - 28 * DAY) / 1000) * 1000 });
  await chats(Date.now()); expect((await link()).analysis_task).toBeNull(); // more parts may still be on their way
  const later = Date.now() + 5 * 60_000; await startChatJob({ ...sys(later), env }); expect(await count("SELECT COUNT(*) n FROM background_jobs WHERE kind='chats' AND created_at=?", later)).toBe(1);
  await chats(later); await chats(later + 60_000); const id = (await link()).analysis_task; expect(await count("SELECT COUNT(*) n FROM ai_tasks")).toBe(tasks + 1);
  for (let i = 0; i < 100 && (await rows("SELECT status FROM ai_tasks WHERE id=?", id))[0]!.status !== "completed"; i++) { await runTask(E, id); await new Promise((r) => setTimeout(r, 20)); }
  const t = (await rows("SELECT * FROM ai_tasks WHERE id=?", id))[0]!; expect(t).toMatchObject({ status: "completed", user_id: w.owner.userId, provider: "local" }); expect((await rows("SELECT tool FROM ai_tool_calls WHERE task_id=?", id)).map((x) => x.tool)).toEqual(["get_whatsapp_insights"]);
  const said = JSON.stringify([await rows("SELECT body,blocks FROM ai_messages WHERE task_id=?", id), await rows("SELECT output FROM ai_tool_calls WHERE task_id=?", id)]); for (const x of ["Synthetic Regular", a, b, "بترجع"]) expect(said).not.toContain(x);
  expect(await count("SELECT COUNT(*) n FROM orders")).toBe(orders); expect(await count("SELECT COUNT(*) n FROM payments")).toBe(pays); expect(await count("SELECT COUNT(*) n FROM messages WHERE direction='out' AND idempotency_key IS NOT NULL")).toBe(0);
  const x = ok(await w.owner.get("/whatsapp/insights?days=90")); expect(x.quiet.map((r: { name: string }) => r.name)).toContain("Synthetic Regular"); expect(x.price_only.map((r: { name: string }) => r.name)).toContain("+" + b); expect(x.totals.requests).toBe(3); expect(x.totals.repeat).toBe(1); expect(x.totals.other).toBe(1); expect(x.unread).toBe(0);
  expect((await w.owner.get("/whatsapp/insights?days=7")).status).toBe(422); expect((await (await signIn("employee", w.employee)).get("/whatsapp/insights")).status).toBe(403);
  const cus = (await rows("SELECT id FROM customers WHERE phone=?", "+" + b))[0]!.id; await eraseCustomer(await ctxFor(w.owner), cus); expect(await count("SELECT COUNT(*) n FROM chat_facts f JOIN conversations v ON v.id=f.conversation_id WHERE v.customer_id=?", cus)).toBe(0);
});
it("nothing written before linking is acted on, however it is labelled, and late photos only fill their place", async () => {
  const p = phone(), old = Date.now() - 5 * DAY, orders = async () => count("SELECT COUNT(*) n FROM orders o JOIN customers c ON c.id=o.customer_id WHERE c.phone=?", "+" + p);
  await history(10, [{ id: p, messages: [{ id: p + ".img", from: p, timestamp: sec(old), type: "media_placeholder" }] }]);
  await deliver("history", { messages: [{ id: p + ".img", from: p, timestamp: sec(old), type: "image", image: { id: "77", caption: "ابي غسيل خارجي" } }], message_echoes: [{ id: p + ".e1", from: "971500000000", to: p, timestamp: sec(old), ...text("خلصنا الغسيل") }] });
  await deliver("smb_message_echoes", { message_echoes: [{ id: p + ".e2", from: "971500000000", to: p, timestamp: sec(old + 60_000), ...text("استلمنا 50 كاش") }] }); await deliver("messages", { messages: [{ id: p + ".m", from: p, timestamp: sec(old + 120_000), ...text("ابي غسيل خارجي لسيارة صالون") }] });
  expect(await orders()).toBe(0); expect(await rows("SELECT m.type,m.body,m.direction FROM messages m JOIN conversations v ON v.id=m.conversation_id WHERE v.phone=? ORDER BY m.created_at", "+" + p)).toEqual([{ type: "image", body: "ابي غسيل خارجي", direction: "in" }, { type: "text", body: "خلصنا الغسيل", direction: "out" }, { type: "text", body: "استلمنا 50 كاش", direction: "out" }, { type: "text", body: "ابي غسيل خارجي لسيارة صالون", direction: "in" }]);
  expect((await rows("SELECT unread FROM conversations WHERE phone=?", "+" + p))[0]!.unread).toBe(0);
  await deliver("messages", { messages: [{ id: p + ".new", from: p, timestamp: sec(Date.now()), ...text("ابي غسيل خارجي لسيارة صالون") }] }); expect(await orders()).toBe(1); // the first new message works at once
});
it("says when sharing was declined and starts no analysis without chats", async () => {
  await deliver("history", { history: [{ errors: [{ code: 2593109 }] }] }); expect((await link()).history_state).toBe("declined"); await chats(Date.now() + DAY); expect((await link()).analysis_task).toBeNull();
});
it("a disconnect from the phone app removes the key and reopens the link; an old or foreign notice does nothing", async () => {
  const gone = (account: string, at: number) => deliver("account_update", { event: "PARTNER_REMOVED", waba_info: { waba_id: account } }, { id: account, time: Math.floor(at / 1000) });
  await gone("111", Date.now()); await gone("999", Date.now() - DAY); expect((await link()).credential).toBe("sealed");
  await gone("999", Date.now()); expect(await link()).toMatchObject({ credential: null, linked_at: null, phone_id: null, history_state: null }); expect(await count("SELECT COUNT(*) n FROM notifications WHERE params LIKE '%wa_unlinked%'")).toBe(1);
});
it("skips the analysis when the person who linked the number may no longer use the agent", async () => {
  const p = phone(); await E.DB.prepare("UPDATE whatsapp_link SET linked_by='gone'").run(); await history(100, [{ id: p, messages: [{ id: p + ".1", from: p, timestamp: sec(Date.now() - DAY), ...text("ابي حجز") }] }]); const before = await count("SELECT COUNT(*) n FROM ai_tasks"); await chats(Date.now() + 5 * 60_000); expect((await link()).analysis_task).toBe("skipped"); expect(await count("SELECT COUNT(*) n FROM ai_tasks")).toBe(before);
});
it("an unsigned sync event is refused", async () => {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "999", changes: [{ field: "account_update", value: { event: "PARTNER_REMOVED", waba_info: { waba_id: "999" } } }] }] }), r = await raw("/api/webhooks/whatsapp", { method: "POST", body, headers: { "x-hub-signature-256": await sign("wrong", body) } }); expect(r.status).toBe(401); await r.text(); expect((await link()).credential).toBe("sealed");
});
