import type { Env } from "../env";
import { all, one, st } from "../lib";
import { whatsapp } from "../adapters/whatsapp";

export async function health(env: Env, key: string, adapter: string, ok: boolean, detail: string) {
  const now = Date.now();
  await st(env, `INSERT INTO integration_health (key,status,adapter,detail,last_ok_at,last_error_at,last_error,error_count,checked_at) VALUES (?1,?2,?3,?4,CASE WHEN ?5 THEN ?6 END,CASE WHEN ?5 THEN NULL ELSE ?6 END,CASE WHEN ?5 THEN NULL ELSE ?4 END,CASE WHEN ?5 THEN 0 ELSE 1 END,?6)
    ON CONFLICT(key) DO UPDATE SET status=?2,adapter=?3,detail=?4,checked_at=?6,last_ok_at=CASE WHEN ?5 THEN ?6 ELSE last_ok_at END,last_error_at=CASE WHEN ?5 THEN last_error_at ELSE ?6 END,last_error=CASE WHEN ?5 THEN last_error ELSE ?4 END,error_count=CASE WHEN ?5 THEN 0 ELSE error_count+1 END`, key, ok ? "ok" : "error", adapter, detail, ok ? 1 : 0, now).run();
}
export interface Integration { key: string; adapter: string; state: "live" | "development" | "not_configured"; missing: string[] }
export function integrations(env: Env): Integration[] {
  const need = (...k: (keyof Env)[]) => k.filter((x) => !env[x]).map(String);
  const wa = env.WHATSAPP_ADAPTER === "meta" ? [] : need("WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN");
  return [
    { key: "whatsapp", adapter: whatsapp(env)?.name ?? "none", state: env.WHATSAPP_ADAPTER === "meta" ? "live" : whatsapp(env) ? "development" : "not_configured", missing: wa },
    { key: "ai", adapter: env.AI_ADAPTER ?? "rules", state: env.AI_ADAPTER === "workers-ai" && env.AI ? "live" : "development", missing: env.AI ? [] : ["AI binding"] },
    { key: "routing", adapter: env.ROUTING_ADAPTER ?? "approximate", state: env.ROUTING_ADAPTER === "osrm" && env.ROUTING_URL ? "live" : "development", missing: need("ROUTING_URL") },
    { key: "geocoding", adapter: env.GEOCODING_ADAPTER ?? "districts", state: env.GEOCODING_ADAPTER === "nominatim" && env.GEOCODING_URL ? "live" : "development", missing: need("GEOCODING_URL") },
    { key: "payments", adapter: "manual", state: "not_configured", missing: ["payment provider contract"] },
    { key: "access", adapter: "cloudflare-access", state: env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD ? "live" : "not_configured", missing: need("ACCESS_TEAM_DOMAIN", "ACCESS_AUD") },
  ];
}
export async function systemHealth(env: Env, now: number) {
  const since = now - 86400_000, h = Math.floor(since / 3600_000);
  const [api, hooks, msgs, jobs, reports, checks, ai, sizes, backup] = await Promise.all([
    all(env, "SELECT route,SUM(requests) requests,SUM(errors) errors,SUM(auth_failures) auth_failures,SUM(total_ms)/SUM(requests) avg_ms,MAX(max_ms) max_ms FROM request_metrics WHERE hour>=? GROUP BY route ORDER BY requests DESC LIMIT 30", h),
    all(env, "SELECT status,COUNT(*) n FROM webhook_events WHERE received_at>=? GROUP BY status", since), all(env, "SELECT status,COUNT(*) n FROM messages WHERE direction='out' AND created_at>=? GROUP BY status", since), all(env, "SELECT kind,status,COUNT(*) n FROM background_jobs WHERE created_at>=? GROUP BY kind,status", since),
    one(env, "SELECT COUNT(*) n,MAX(created_at) last FROM generated_reports"), all(env, "SELECT * FROM integration_health ORDER BY key"), one(env, "SELECT COUNT(*) n,SUM(ok=0) failed,AVG(duration_ms) avg_ms FROM ai_requests WHERE at>=?", since),
    one(env, "SELECT (SELECT COUNT(*) FROM orders) orders,(SELECT COUNT(*) FROM customers) customers,(SELECT COUNT(*) FROM messages) messages,(SELECT COUNT(*) FROM media_assets WHERE deleted_at IS NULL) files,(SELECT COALESCE(SUM(size),0) FROM media_assets WHERE deleted_at IS NULL) file_bytes"), one(env, "SELECT finished_at,payload FROM background_jobs WHERE kind='backup' AND status='done' ORDER BY finished_at DESC LIMIT 1"),
  ]);
  const failing = await all(env, "SELECT 'webhook' kind,id,error,received_at at,status FROM webhook_events WHERE status IN ('failed','dead') UNION ALL SELECT kind,id,error,created_at,status FROM background_jobs WHERE status IN ('failed','dead') ORDER BY at DESC LIMIT 30");
  return { api, webhooks: hooks, messages: msgs, jobs, reports, checks, ai, sizes, backup: backup ? { at: backup.finished_at } : null, failing, integrations: integrations(env), environment: env.APP_ENV };
}
