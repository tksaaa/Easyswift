import { z } from "zod";
import { open, seal } from "../ai/vault";
import type { Env } from "../env";
import { ApiError, audit, batch, can, conflict, guard, guarded, one, run, sha256, st, type Ctx } from "../lib";
import { enqueue } from "./jobs";
import { clean, SYNC_WINDOW, syncStatus } from "./whatsapp-sync";
import { getSettings } from "./settings";

const digits = /^\d{1,32}$/;
const version = (e: Env) => e.WHATSAPP_API_VERSION || "v27.0";
const binding = (app: string, account: string, phone: string) => `whatsapp:${app}:${account}:${phone}`;
const verified = (e: Env) => sha256(JSON.stringify([e.WHATSAPP_APP_ID, e.WHATSAPP_VERIFY_TOKEN]));
export const signupEnabled = (e: Env) => e.WHATSAPP_ADAPTER === "embedded" &&
  digits.test(e.WHATSAPP_APP_ID ?? "") && digits.test(e.WHATSAPP_SIGNUP_CONFIG_ID ?? "") &&
  !!e.WHATSAPP_APP_SECRET && !!e.WHATSAPP_VERIFY_TOKEN && !!e.CREDENTIALS_KEY && /^v\d+\.\d+$/.test(version(e));

function owner(c: Ctx) {
  if (!c.actor.id || !c.actor.roles.includes("owner") || !can(c, "settings.write") || !can(c, "whatsapp.write"))
    throw new ApiError(403, "forbidden");
}

/** Only a successful verification challenge can unlock the signup flow. */
export async function noteVerification(env: Env) {
  if (!signupEnabled(env)) return;
  await run(env, `INSERT INTO whatsapp_link(id, app_id, verified, verified_at) VALUES ('business',?,?,?)
    ON CONFLICT(id) DO UPDATE SET verified=excluded.verified,verified_at=excluded.verified_at,app_id=excluded.app_id
    WHERE whatsapp_link.credential IS NULL OR whatsapp_link.app_id=excluded.app_id`,
    env.WHATSAPP_APP_ID!, await verified(env), Date.now());
}

/** Resolve once per invocation, never mutate the Worker bindings or retain the token globally. */
export async function withWhatsApp(env: Env): Promise<Env> {
  if (!signupEnabled(env)) return env;
  const r = await one<{ phone_id: string; waba_id: string; credential: string }>(env,
    "SELECT phone_id,waba_id,credential FROM whatsapp_link WHERE id='business' AND app_id=? AND credential IS NOT NULL", env.WHATSAPP_APP_ID!);
  if (!r) return env;
  const token = await open(env, r.credential, binding(env.WHATSAPP_APP_ID!, r.waba_id, r.phone_id));
  return { ...env, WHATSAPP_ADAPTER: "meta", WHATSAPP_API_VERSION: version(env), WHATSAPP_PHONE_NUMBER_ID: r.phone_id, WHATSAPP_ACCESS_TOKEN: token };
}

export async function signupStatus(c: Ctx) {
  owner(c);
  const e = c.env;
  if (e.WHATSAPP_ADAPTER === "meta") return { state: "configured" } as const;
  if (!signupEnabled(e)) return { state: "setup" } as const;
  const r = await one(e, "SELECT verified,linked_at FROM whatsapp_link WHERE id='business' AND app_id=?", e.WHATSAPP_APP_ID!);
  if (r?.linked_at) return { state: "configured", sync: await syncStatus(c) } as const;
  if (!r || r.verified !== await verified(e)) return { state: "webhook" } as const;
  return { state: "ready", appId: e.WHATSAPP_APP_ID!, configId: e.WHATSAPP_SIGNUP_CONFIG_ID!, version: version(e) } as const;
}

const attempt = (c: Ctx, session: string, nonce: string) => sha256(JSON.stringify([c.actor.id, session, nonce, c.env.WHATSAPP_SIGNUP_CONFIG_ID]));
export async function startSignup(c: Ctx, session: string) {
  if (!session || (await signupStatus(c)).state !== "ready") throw conflict("whatsapp_not_connected");
  const nonce = crypto.randomUUID();
  await guarded(c.env, [guard(c.env, `SELECT 1 FROM whatsapp_link WHERE id='business' AND credential IS NULL
    AND (attempt_hash IS NULL OR attempt_hash NOT LIKE 'busy:%' OR expires_at<=?)`, c.now)], [
    st(c.env, "UPDATE whatsapp_link SET attempt_hash=?,expires_at=? WHERE id='business' AND credential IS NULL",
      await attempt(c, session, nonce), c.now + 15 * 60_000),
    audit(c, "whatsapp.signup_started", "whatsapp", "business"),
  ]);
  return { nonce };
}

export const signupResult = z.object({
  nonce: z.string().uuid(), waba: z.string().regex(digits), code: z.string().min(8).max(4096),
});
const phoneSchema = z.object({ id: z.string().regex(digits), display_phone_number: z.string(), is_on_biz_app: z.boolean().optional(), platform_type: z.string().optional() });
const number = (s: string) => s.replace(/\D/g, "");
export async function finishSignup(c: Ctx, session: string, input: z.infer<typeof signupResult>, request: typeof fetch = fetch) {
  const status = await signupStatus(c);
  if (!session || status.state !== "ready") throw conflict("whatsapp_not_connected");
  const lock = "busy:" + crypto.randomUUID();
  const claimed = await run(c.env, `UPDATE whatsapp_link SET attempt_hash=?,expires_at=? WHERE id='business'
    AND app_id=? AND credential IS NULL AND attempt_hash=? AND expires_at>?`, lock, c.now + 60_000, status.appId, await attempt(c, session, input.nonce), c.now);
  if (!claimed) throw conflict("invalid_state");
  const base = `https://graph.facebook.com/${status.version}/`;
  const graph = async (path: string, init: RequestInit) => {
    const response = await request(base + path, { ...init, redirect: "manual", signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error("graph");
    return await response.json();
  };
  try {
    // Meta's Embedded Signup exchange is a server-to-server GET. Never log this URL.
    const query = new URLSearchParams({ client_id: status.appId, client_secret: c.env.WHATSAPP_APP_SECRET!, code: input.code });
    const token = z.object({ access_token: z.string().min(1).max(8192) }).parse(
      await graph("oauth/access_token?" + query, { method: "GET", headers: { "cache-control": "no-store" } })).access_token;
    const headers = { Authorization: "Bearer " + token };
    // Coexistence can return only the WABA id. Never pick a default number, transfer a phone or call /register.
    const response = await graph(input.waba + "/phone_numbers?fields=id,display_phone_number,is_on_biz_app,platform_type&limit=100", { headers });
    const expected = number((await getSettings(c.env)).whatsapp_phone);
    const matches = z.object({ data: z.array(phoneSchema) }).parse(response).data.filter(p =>
      expected && number(p.display_phone_number) === expected && p.is_on_biz_app === true && p.platform_type === "CLOUD_API");
    if (matches.length !== 1) throw conflict("whatsapp_number_mismatch");
    const phone = matches[0]!.id;
    const credential = await seal(c.env, token, binding(status.appId, input.waba, phone));
    if (!(await one(c.env, "SELECT 1 FROM whatsapp_link WHERE id='business' AND attempt_hash=?", lock))) throw conflict("invalid_state");
    z.object({ success: z.literal(true) }).parse(await graph(input.waba + "/subscribed_apps", { method: "POST", headers }));
    await guarded(c.env, [guard(c.env, "SELECT 1 FROM whatsapp_link WHERE id='business' AND attempt_hash=? AND credential IS NULL", lock)], [
      st(c.env, `UPDATE whatsapp_link SET attempt_hash=NULL,expires_at=NULL,credential=?,phone_id=?,waba_id=?,linked_at=?,linked_by=?,${clean}
        WHERE id='business'`, credential, phone, input.waba, c.now, c.actor.id),
      audit(c, "whatsapp.subscribed", "whatsapp", "business"),
    ]);
    await enqueue(c, "wa_sync", {}, `wa_sync:${c.now}`); // the number is linked even if this waits; the sweep picks it up
    return { state: "configured" };
  } catch (e) {
    await run(c.env, "UPDATE whatsapp_link SET attempt_hash=NULL,expires_at=NULL WHERE id='business' AND attempt_hash=?", lock);
    await audit(c, "whatsapp.signup_failed", "whatsapp", "business").run();
    // Graph responses and authorization codes must never reach logs or the browser.
    throw e instanceof ApiError ? e : new ApiError(502, "whatsapp_signup_failed");
  }
}
/** Meta accepts each request once and only within a day of linking, so this repeats only what failed. */
export async function retrySync(c: Ctx) {
  owner(c);
  if (!(await run(c.env, `UPDATE whatsapp_link SET sync_error=NULL,contacts_state=CASE WHEN contacts_state='failed' THEN NULL ELSE contacts_state END,history_state=CASE WHEN history_state='failed' THEN NULL ELSE history_state END
    WHERE id='business' AND credential IS NOT NULL AND linked_at>? AND (contacts_state IS NULL OR contacts_state='failed' OR history_state IS NULL OR history_state='failed')`, c.now - SYNC_WINDOW))) throw conflict("whatsapp_sync_closed");
  await batch(c.env, [audit(c, "whatsapp.sync_requested", "whatsapp", "business")]);
  await enqueue(c, "wa_sync");
}
