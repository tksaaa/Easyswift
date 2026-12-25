import { createExecutionContext } from "cloudflare:test";
import { beforeAll, expect, it } from "vitest";
import office from "../../apps/worker/src/index";
import { sign } from "../../apps/worker/src/adapters/whatsapp";
import type { Env } from "../../apps/worker/src/env";
import { getSettings } from "../../apps/worker/src/services/settings";
import { finishSignup, signupStatus, startSignup, withWhatsApp } from "../../apps/worker/src/services/whatsapp-connect";
import store from "../../apps/worker/src/site/public";
import { ctxFor, E, rows, signIn, world, type World } from "./helpers";

let w: World;
beforeAll(async () => { w = await world(); });
const env: Env = {
  ...E, APP_ENV: "production", WHATSAPP_ADAPTER: "embedded", WHATSAPP_APP_ID: "123", WHATSAPP_SIGNUP_CONFIG_ID: "456",
  APP_HOST: "app.example.test", TEAM_HOST: "team.example.test", PUBLIC_HOST: "example.test", API_HOST: "api.example.test",
  ACCESS_TEAM_DOMAIN: "test.cloudflareaccess.com", ACCESS_AUD: "test",
};
const relay = (query: string, init?: RequestInit) => store.fetch(new Request("https://example.test/api/webhooks/whatsapp" + query, init) as never,
  { ...env, ASSETS: { fetch: async () => new Response() } as unknown as Fetcher, OFFICE: { fetch: (url: URL, request: RequestInit) => {
    expect(url.hostname).toBe("api.example.test");
    expect(new Headers(request.headers).get("cookie")).toBeNull();
    return office.fetch(new Request(url, request) as never, env, createExecutionContext());
  } } as unknown as Fetcher }, createExecutionContext());
const verify = async () => {
  const q = "?hub.mode=subscribe&hub.challenge=123&hub.verify_token=";
  expect((await relay(q + "incorrect")).status).toBe(403);
  expect(await (await relay(q + "test-verify", { headers: { cookie: "ignore=value" } })).text()).toBe("123");
};

it("requires an owner and verified callback before opening signup", async () => {
  expect((await w.owner.get("/whatsapp/connect")).body).toEqual({ state: "setup" });
  const agent = await signIn("dispatcher");
  expect((await agent.get("/whatsapp/connect")).status).toBe(403);
  const c = { ...await ctxFor(w.owner), env };
  expect(await signupStatus(c)).toEqual({ state: "webhook" });
  await expect(startSignup(c, "session")).rejects.toMatchObject({ status: 409 });
  await verify();
  await expect(signupStatus({ ...c, actor: { ...c.actor, roles: ["manager"] } })).rejects.toMatchObject({ status: 403 });
  expect(await signupStatus(c)).toMatchObject({ state: "ready", appId: "123", configId: "456" });
});

it("accepts only the configured Coexistence phone, seals the token, and consumes each attempt once", async () => {
  const c = { ...await ctxFor(w.owner), env };
  await verify();
  const calls: string[] = [], phone = (await getSettings(env)).whatsapp_phone;
  let display = "000", subscribed = false;
  const graph: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname.split("/").slice(-2).join("/");
    calls.push(path);
    if (path === "oauth/access_token" && init?.method === "GET" && new URL(String(url)).searchParams.get("code") === "sample-code")
      return Response.json({ access_token: "isolated-graph-token" });
    if (path === "999/phone_numbers") return Response.json({ data: [{ id: "6789", display_phone_number: display, is_on_biz_app: true, platform_type: "CLOUD_API" }] });
    if (path === "999/subscribed_apps" && init?.method === "POST") return Response.json({ success: subscribed });
    throw new Error("unexpected request");
  };
  const payload = async () => ({ ...await startSignup(c, "first"), code: "sample-code", waba: "999" });
  const first = await payload();
  await expect(finishSignup(c, "second", first, graph)).rejects.toMatchObject({ code: "invalid_state" });
  await expect(finishSignup({ ...c, now: c.now + 901000 }, "first", first, graph)).rejects.toMatchObject({ code: "invalid_state" });
  expect(calls).toHaveLength(0);
  await expect(finishSignup(c, "first", first, graph)).rejects.toMatchObject({ code: "whatsapp_number_mismatch" });
  expect(calls).toEqual(["oauth/access_token", "999/phone_numbers"]);
  display = phone;
  await expect(finishSignup(c, "first", await payload(), graph)).rejects.toMatchObject({ code: "whatsapp_signup_failed" });
  expect((await withWhatsApp(env)).WHATSAPP_ADAPTER).toBe("embedded");
  subscribed = true;
  const final = await payload();
  expect(await finishSignup(c, "first", final, graph)).toEqual({ state: "configured" });
  await expect(finishSignup(c, "first", final, graph)).rejects.toMatchObject({ status: 409 });
  expect(await rows("SELECT COUNT(*) n FROM background_jobs WHERE kind='wa_sync'")).toEqual([{ n: 1 }]);
  expect(await signupStatus(c)).toMatchObject({ state: "configured", sync: { contacts: null, history: null, analysis: null, can_retry: false } });
  expect((await withWhatsApp(env)).WHATSAPP_PHONE_NUMBER_ID).toBe("6789");
  expect((await withWhatsApp(env)).WHATSAPP_ACCESS_TOKEN).toBe("isolated-graph-token");
  expect(JSON.stringify(await rows("SELECT * FROM whatsapp_link"))).not.toContain("isolated-graph-token");
  expect((await relay("", { method: "POST", body: "{}" })).status).toBe(401);
  const post = async (id: string) => {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: {
      metadata: { phone_number_id: id }, statuses: [{ id: "wamid.test-signup", status: "delivered", timestamp: "1732123456" }],
    } }] }] });
    return (await relay("", { method: "POST", body, headers: { "x-hub-signature-256": await sign("test-app-secret", body) } })).json();
  };
  expect(await post("101")).toEqual({ received: 0 });
  expect(await post("6789")).toEqual({ received: 1 });
  expect(await post("6789")).toEqual({ received: 0 });
});
