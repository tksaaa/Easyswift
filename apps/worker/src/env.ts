export interface JobMessage { kind: "webhook" | "wa_send" | "job" | "ai_task" | "ai_approval" | "ai_media" | "ai_publish"; id: string }
export interface Env {
  OFFICE?: Fetcher;
  WHATSAPP_APP_ID?: string; WHATSAPP_SIGNUP_CONFIG_ID?: string;
  DB: D1Database; MEDIA: R2Bucket; BACKUPS: R2Bucket; JOBS: Queue<JobMessage>; AI_JOBS: Queue<JobMessage>; ASSETS: Fetcher; AI?: Ai;
  APP_ENV: "development" | "test" | "staging" | "production";
  PUBLIC_HOST?: string; WWW_HOST?: string; APP_HOST?: string; TEAM_HOST?: string; API_HOST?: string;
  ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string;
  /** Lets the office add a new person to the Access policy. The token is a secret and may only edit Access apps and policies. */
  ACCESS_ACCOUNT_ID?: string; ACCESS_API_TOKEN?: string;
  BOOTSTRAP_TOKEN?: string;
  WHATSAPP_ADAPTER?: string; WHATSAPP_PHONE_NUMBER_ID?: string; WHATSAPP_ACCESS_TOKEN?: string; WHATSAPP_APP_SECRET?: string; WHATSAPP_VERIFY_TOKEN?: string; WHATSAPP_API_VERSION?: string;
  AI_ADAPTER?: string; AI_MODEL?: string;
  /** 32 random bytes in base64: opens the provider keys stored in D1. Set with `wrangler secret put CREDENTIALS_KEY`. */
  CREDENTIALS_KEY?: string;
  ROUTING_ADAPTER?: string; ROUTING_URL?: string; ROUTING_API_KEY?: string;
  GEOCODING_ADAPTER?: string; GEOCODING_URL?: string; GEOCODING_API_KEY?: string;
}
export const isLive = (e: Env) => e.APP_ENV === "production" || e.APP_ENV === "staging";

/** Names of settings that make this deployment unsafe or unusable. Empty means it may serve traffic. */
export function configErrors(e: Env): string[] {
  const bad: string[] = [];
  if (!["development", "test", "staging", "production"].includes(e.APP_ENV)) bad.push("APP_ENV");
  for (const b of ["DB", "MEDIA", "BACKUPS", "JOBS", "AI_JOBS"] as const) if (!e[b]) bad.push(b);
  if (e.CREDENTIALS_KEY && !/^[A-Za-z0-9+/]{43}=$/.test(e.CREDENTIALS_KEY)) bad.push("CREDENTIALS_KEY");
  if (e.BOOTSTRAP_TOKEN && e.BOOTSTRAP_TOKEN.length < 24) bad.push("BOOTSTRAP_TOKEN");
  if (e.ACCESS_ACCOUNT_ID && !/^[0-9a-f]{32}$/.test(e.ACCESS_ACCOUNT_ID)) bad.push("ACCESS_ACCOUNT_ID");
  const one = (k: "WHATSAPP_ADAPTER" | "AI_ADAPTER" | "ROUTING_ADAPTER" | "GEOCODING_ADAPTER", ...ok: string[]) => { if (e[k] && !ok.includes(e[k])) bad.push(k); }; // a spelling mistake must not quietly pick another behaviour
  one("WHATSAPP_ADAPTER", "none", "dev", "meta", "embedded"); one("AI_ADAPTER", "rules", "workers-ai"); one("ROUTING_ADAPTER", "approximate", "osrm"); one("GEOCODING_ADAPTER", "districts", "nominatim");
  if (isLive(e)) {
    for (const k of ["APP_HOST", "TEAM_HOST", "API_HOST", "PUBLIC_HOST", "WWW_HOST"] as const) if (e[k] && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e[k])) bad.push(k);
    if (e.ACCESS_TEAM_DOMAIN && !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(e.ACCESS_TEAM_DOMAIN)) bad.push("ACCESS_TEAM_DOMAIN");
    for (const k of ["ROUTING_URL", "GEOCODING_URL"] as const) if (e[k] && !e[k].startsWith("https://")) bad.push(k);
    for (const k of ["APP_HOST", "TEAM_HOST", "API_HOST", "PUBLIC_HOST", "ACCESS_TEAM_DOMAIN", "ACCESS_AUD"] as const) if (!e[k]) bad.push(k);
    // Development stand-ins must never answer real customers.
    if (e.APP_ENV === "production" && e.WHATSAPP_ADAPTER === "dev") bad.push("WHATSAPP_ADAPTER=dev");
    if (e.WHATSAPP_ADAPTER === "meta") for (const k of ["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"] as const) if (!e[k]) bad.push(k);
  }
  return bad;
}
