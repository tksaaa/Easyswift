/** Builds wrangler.<environment>.jsonc from infrastructure/wrangler.template.jsonc and environment variables. Names nothing secret.
 *  Refuses missing values, so a half-configured environment cannot be deployed.   node scripts/render-config.mjs staging|production */
import { readFileSync, writeFileSync } from "node:fs";

const env = process.argv[2]; if (!["staging", "production"].includes(env)) { console.error("usage: node scripts/render-config.mjs staging|production"); process.exit(1); }
const optional = { WWW_HOST: "", WHATSAPP_ADAPTER: "none", WHATSAPP_API_VERSION: "v23.0", AI_ADAPTER: "rules", ROUTING_ADAPTER: "approximate", ROUTING_URL: "", GEOCODING_ADAPTER: "districts", GEOCODING_URL: "" };
const vars = { ENVIRONMENT: env, ...process.env }, missing = [], bad = [];
let text = readFileSync("infrastructure/wrangler.template.jsonc", "utf8").replace(/\$\{(\w+)\}/g, (_, k) => { const v = vars[k] || optional[k]; if (v === undefined) { missing.push(k); return ""; } if (/["\\\n]/.test(v)) bad.push(k); return v; });
if (missing.length || bad.length) { console.error([missing.length && `Missing: ${[...new Set(missing)].join(", ")}`, bad.length && `Not allowed characters in: ${bad.join(", ")}`].filter(Boolean).join("\n")); process.exit(1); }
if (env === "production" && (vars.WHATSAPP_ADAPTER || "none") === "dev") { console.error("The development WhatsApp adapter cannot be used in production."); process.exit(1); }
const cfg = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
const hosts = [vars.PUBLIC_HOST, vars.WWW_HOST, vars.APP_HOST, vars.TEAM_HOST, vars.API_HOST].filter(Boolean); if (new Set(hosts).size !== hosts.length) { console.error("Every hostname must be different."); process.exit(1); }
cfg.routes = hosts.map((pattern) => ({ pattern, custom_domain: true })); if ((vars.AI_ADAPTER || "rules") === "workers-ai") cfg.ai = { binding: "AI" };
for (const [k, v] of Object.entries(cfg.vars)) if (v === "") delete cfg.vars[k];
writeFileSync(`wrangler.${env}.jsonc`, JSON.stringify(cfg, null, 2) + "\n"); console.log(`wrote wrangler.${env}.jsonc for ${hosts.join(", ")}`);
