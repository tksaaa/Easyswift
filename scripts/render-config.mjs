/** Builds wrangler.<environment>.jsonc from infrastructure/wrangler.template.jsonc and environment variables. Names nothing secret.
 *  Refuses missing values, so a half-configured environment cannot be deployed.   node scripts/render-config.mjs staging|production [--office [--webhooks]]
 *  --office leaves the public hosts to the separate storefront Worker and serves the Access-protected app and team hosts. Add --webhooks for the authorized API hostname. */
import { readFileSync, writeFileSync } from "node:fs";

const env = process.argv[2], office = process.argv.includes("--office"); if (!["staging", "production"].includes(env)) { console.error("usage: node scripts/render-config.mjs staging|production"); process.exit(1); }
const webhooks = process.argv.includes("--webhooks");
if (webhooks && !office) { console.error("Use --webhooks with --office to keep the storefront separate."); process.exit(1); }
if (office && process.env.WHATSAPP_ADAPTER === "meta" && !webhooks) { console.error("The Meta adapter requires --office --webhooks and the authorized API hostname."); process.exit(1); }
const optional = { WWW_HOST: "", ACCESS_ACCOUNT_ID: "", WHATSAPP_ADAPTER: "none", WHATSAPP_API_VERSION: "v23.0", AI_ADAPTER: "rules", ROUTING_ADAPTER: "approximate", ROUTING_URL: "", GEOCODING_ADAPTER: "districts", GEOCODING_URL: "" };
/** The owner's domain. An environment variable of the same name replaces any of these. */
const D = "easyswift.online", hostsOf = env === "production" ? { PUBLIC_HOST: D, WWW_HOST: `www.${D}`, APP_HOST: `app.${D}`, TEAM_HOST: `team.${D}`, API_HOST: `api.${D}` } : { PUBLIC_HOST: `staging.${D}`, APP_HOST: `staging-app.${D}`, TEAM_HOST: `staging-team.${D}`, API_HOST: `staging-api.${D}` };
const given = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v)), vars = { ENVIRONMENT: env, ...hostsOf, ...given }, missing = [], bad = [];
let text = readFileSync("infrastructure/wrangler.template.jsonc", "utf8").replace(/\$\{(\w+)\}/g, (_, k) => { const v = vars[k] || optional[k]; if (v === undefined) { missing.push(k); return ""; } if (/["\\\n]/.test(v)) bad.push(k); return v; });
if (missing.length || bad.length) { console.error([missing.length && `Missing: ${[...new Set(missing)].join(", ")}`, bad.length && `Not allowed characters in: ${bad.join(", ")}`].filter(Boolean).join("\n")); process.exit(1); }
if (env === "production" && (vars.WHATSAPP_ADAPTER || "none") === "dev") { console.error("The development WhatsApp adapter cannot be used in production."); process.exit(1); }
const cfg = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
if (cfg.vars.WHATSAPP_ADAPTER === "embedded") {
  if (!office || webhooks) throw new Error("Embedded Signup uses --office and the existing storefront relay only.");
  if (!vars.WHATSAPP_API_VERSION) cfg.vars.WHATSAPP_API_VERSION = "v27.0";
}
const hosts = [vars.PUBLIC_HOST, vars.WWW_HOST, vars.APP_HOST, vars.TEAM_HOST, vars.API_HOST].filter(Boolean); if (new Set(hosts).size !== hosts.length) { console.error("Every hostname must be different."); process.exit(1); }
cfg.routes = (office ? [vars.APP_HOST, vars.TEAM_HOST, ...(webhooks ? [vars.API_HOST] : [])] : hosts).map((pattern) => ({ pattern, custom_domain: true })); if ((vars.AI_ADAPTER || "rules") === "workers-ai") cfg.ai = { binding: "AI" };
for (const [k, v] of Object.entries(cfg.vars)) if (v === "") delete cfg.vars[k];
if (office) cfg.name = `easyswift-${env}-office`;
const file = `wrangler.${env}${office ? "-office" : ""}.jsonc`; writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n"); console.log(`wrote ${file} for ${cfg.routes.map((r) => r.pattern).join(", ")}`);
