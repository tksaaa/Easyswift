import type { Env } from "../env";
import { log } from "../lib";

/**
 * Cloudflare Access stands in front of the office and emails a login code only to addresses its policy names, so a person
 * added in the office is added there too. This can only add or take out one address: it never opens the gate to a group,
 * never touches another rule, and never empties a policy.
 */
interface Rule { email?: { email?: string }; email_domain?: { domain?: string }; everyone?: object }
interface Policy { id: string; name: string; decision: string; include: Rule[]; reusable?: boolean; [k: string]: unknown }
interface App { id: string; aud?: string; policies?: Policy[] }
export type Gate = "done" | "off" | "failed";

/* Tests replace the network here. Nothing in the environment can reach it. */
let net: typeof fetch | null = null;
export const setAccessFetch = (f: typeof fetch | null) => { net = f; };

const READ_ONLY = ["id", "uid", "reusable", "app_count", "created_at", "updated_at"];
export const gateOn = (env: Env) => !!(env.ACCESS_API_TOKEN && env.ACCESS_ACCOUNT_ID && env.ACCESS_AUD);
const same = (r: Rule, email: string) => r.email?.email?.toLowerCase() === email;
const lets = (r: Rule, email: string) => same(r, email) || !!r.everyone || (!!r.email_domain?.domain && email.endsWith(`@${r.email_domain.domain.toLowerCase()}`));

async function call<T>(env: Env, path: string, body?: unknown): Promise<T> {
  const r = await (net ?? fetch)(`https://api.cloudflare.com/client/v4/accounts/${env.ACCESS_ACCOUNT_ID}/access${path}`, { method: body ? "PUT" : "GET", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${env.ACCESS_API_TOKEN}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const d = (await r.json().catch(() => null)) as { success?: boolean; result?: T } | null; if (!r.ok || !d?.success) throw new Error(`access_api_${r.status}`); return d.result as T;
}
async function policies(env: Env): Promise<{ app: string; list: Policy[] }> {
  for (let page = 1; page <= 10; page++) { const apps = await call<App[]>(env, `/apps?per_page=50&page=${page}`), app = apps.find((a) => a.aud === env.ACCESS_AUD); if (app) return { app: app.id, list: (app.policies ?? []).filter((p) => p.decision === "allow") }; if (apps.length < 50) break; }
  throw new Error("access_app_not_found");
}
async function change(env: Env, app: string, p: Policy, edit: (rules: Rule[]) => Rule[]): Promise<void> {
  // A shared policy is edited at its own address, one that belongs to the application at the application's. Read it again so nothing is lost.
  const shared = p.reusable ?? (await call<Policy[]>(env, "/policies?per_page=1000")).some((x) => x.id === p.id), path = shared ? `/policies/${p.id}` : `/apps/${app}/policies/${p.id}`, now = await call<Policy>(env, path), include = edit(now.include);
  if (!include.length) throw new Error("access_policy_would_be_empty");
  await call(env, path, { ...Object.fromEntries(Object.entries(now).filter(([k, v]) => v != null && !READ_ONLY.includes(k) && !(shared && k === "precedence"))), include });
}
/** A failure here never undoes what was saved in the office; the screen says so and offers to try again. */
async function safely(env: Env, act: () => Promise<void>): Promise<Gate> { if (!gateOn(env)) return "off"; try { await act(); return "done"; } catch (e) { log("error", "access_gate_failed", { error: e instanceof Error ? e.message.slice(0, 60) : "unknown" }); return "failed"; } }

export const openGate = (env: Env, address: string) => safely(env, async () => {
  const email = address.toLowerCase(), { app, list } = await policies(env); if (list.some((p) => p.include.some((r) => lets(r, email)))) return;
  const p = list.find((x) => x.include.some((r) => r.email)); if (!p) throw new Error("access_no_email_policy");
  await change(env, app, p, (rules) => (rules.some((r) => same(r, email)) ? rules : [...rules, { email: { email } }]));
});
export const closeGate = (env: Env, address: string) => safely(env, async () => {
  const email = address.toLowerCase(), { app, list } = await policies(env); for (const p of list) if (p.include.some((r) => same(r, email))) await change(env, app, p, (rules) => rules.filter((r) => !same(r, email)));
});
/** Which of these addresses would get no code. */
export async function shutOut(env: Env, emails: string[]): Promise<string[]> { const { list } = await policies(env); return emails.filter((e) => !list.some((p) => p.include.some((r) => lets(r, e.toLowerCase())))); }
