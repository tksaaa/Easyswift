import { z } from "zod";
import { DEFAULT_SEGMENT_RULES } from "./insight";
import { normalizePhone } from "./phone";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const txt = (n = 4000) => z.string().max(n);
const phone = z.string().transform((v, c) => { if (!v) return ""; const p = normalizePhone(v); if (!p) c.addIssue({ code: "custom", message: "phone" }); return p ?? ""; });
const url = z.string().max(500).refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "https_url");
/** Colour themes of the public site and the staff apps. "light" is the brand blue. */
export const THEMES = ["light", "sand", "pearl", "dark"] as const;
export type Theme = (typeof THEMES)[number];
type Group = "business" | "operations" | "finance" | "geography" | "growth" | "website" | "privacy" | "ai";
export interface SettingDef { group: Group; schema: z.ZodType; def: unknown; pub?: boolean; input: "text" | "textarea" | "int" | "real" | "bool" | "time" | "json" | "methods" | "theme" | "choice" | "money" }
const s = (group: Group, input: SettingDef["input"], schema: z.ZodType, def: unknown, pub = false): SettingDef => ({ group, input, schema, def, pub });

/** Name, WhatsApp number, Instagram accounts and payment methods are the ones the business publishes or the owner stated (24 Dec 2026).
 *  Domain, TikTok, hours, the 40-minute wash and VAT-inclusive prices come from the owner's directive of the same day.
 *  "00:00" as a closing time means midnight. Every other default is a development placeholder. The API reports whether the owner has confirmed each value. */
const TRAVEL_VAT = ["unset", "included", "added", "none"] as const;
export const CHOICES: Partial<Record<string, readonly string[]>> = { travel_fee_vat: TRAVEL_VAT, instagram_primary: ["instagram_url", "instagram_url_2"], ai_routing: ["economy", "balanced", "quality"] };
export const SETTINGS = {
  business_name_ar: s("business", "text", txt(120), "إيزي سويفت", true),
  business_name_en: s("business", "text", txt(120), "EasySwift", true),
  legal_name: s("business", "text", txt(200), ""),
  trade_license: s("business", "text", txt(80), ""),
  business_address: s("business", "text", txt(300), ""),
  whatsapp_phone: s("business", "text", phone, "+971545070059", true),
  contact_email: s("business", "text", z.union([z.literal(""), z.email()]), "", true),
  instagram_url: s("business", "text", url, "https://www.instagram.com/easyswift.ae", true),
  instagram_url_2: s("business", "text", url, "https://www.instagram.com/easy.swiftae", true),
  instagram_primary: s("business", "choice", z.enum(["instagram_url", "instagram_url_2"]), "instagram_url", true),
  tiktok_url: s("business", "text", url, "https://www.tiktok.com/@easyswift.ae", true),
  site_domain: s("business", "text", z.string().max(120).regex(/^[a-z0-9.-]*$/), "easyswift.online", true),
  open_time: s("operations", "time", hhmm, "12:00", true),
  close_time: s("operations", "time", hhmm, "00:00", true),
  standard_wash_min: s("operations", "int", z.number().int().min(5).max(480), 40, true),
  prep_min: s("operations", "int", z.number().int().min(0).max(240), 0),
  parallel_vehicles: s("operations", "int", z.number().int().min(1).max(10), 1),
  travel_buffer_min: s("operations", "int", z.number().int().min(0).max(240), 20),
  delay_threshold_min: s("operations", "int", z.number().int().min(1).max(240), 15),
  upcoming_alert_min: s("operations", "int", z.number().int().min(5).max(720), 60),
  payment_methods: s("finance", "methods", z.array(z.enum(["cash", "card", "bank_transfer"])).min(1), ["cash", "card", "bank_transfer"]),
  vat_enabled: s("finance", "bool", z.boolean(), true),
  vat_bp: s("finance", "int", z.number().int().min(0).max(5000), 500),
  prices_include_vat: s("finance", "bool", z.boolean(), true, true),
  travel_fee_vat: s("finance", "choice", z.enum(TRAVEL_VAT), "unset"),
  trn: s("finance", "text", z.string().regex(/^(\d{15})?$/), ""),
  fuel_l_per_100km: s("finance", "real", z.number().min(0).max(100), 0),
  fuel_price_fils: s("finance", "int", z.number().int().min(0).max(5000), 0),
  labour_cost_hour_minor: s("finance", "money", z.number().int().min(0).max(100_000), 0),
  map_style_url: s("geography", "text", url, "https://tiles.openfreemap.org/styles/liberty"),
  map_attribution: s("geography", "text", txt(200), "OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors"),
  batch_max_leg_m: s("geography", "int", z.number().int().min(500).max(60000), 9000),
  min_cell_customers: s("geography", "int", z.number().int().min(1).max(50), 3),
  segment_rules: s("growth", "json", z.object({ new_days: z.number().int().min(1), regular_orders: z.number().int().min(2), inactive_days: z.number().int().min(1), high_value_minor: z.number().int().min(0) }), DEFAULT_SEGMENT_RULES),
  loyalty_points_per_aed: s("growth", "real", z.number().min(0).max(100), 0),
  referral_points: s("growth", "int", z.number().int().min(0).max(100000), 0),
  site_published: s("website", "bool", z.boolean(), false, true),
  site_theme: s("website", "theme", z.enum(THEMES), "light", true),
  site_prefill_ar: s("website", "textarea", txt(500), "السلام عليكم، أريد حجز غسيل سيارة.", true),
  site_prefill_en: s("website", "textarea", txt(500), "Hello, I would like to book a car wash.", true),
  site_about_ar: s("website", "textarea", txt(), "", true),
  site_about_en: s("website", "textarea", txt(), "", true),
  site_coverage_approved: s("website", "bool", z.boolean(), false, true),
  site_faq: s("website", "json", z.array(z.object({ q_ar: txt(300), a_ar: txt(2000), q_en: txt(300), a_en: txt(2000) })).max(40), [], true),
  site_privacy_ar: s("website", "textarea", txt(30000), "", true),
  site_privacy_en: s("website", "textarea", txt(30000), "", true),
  site_terms_ar: s("website", "textarea", txt(30000), "", true),
  site_terms_en: s("website", "textarea", txt(30000), "", true),
  ai_routing: s("ai", "choice", z.enum(["economy", "balanced", "quality"]), "balanced"),
  ai_usd_aed_rate_e4: s("ai", "int", z.number().int().min(30000).max(45000), 36725), // 3.6725, the dirham's official peg to the dollar
  ai_max_steps: s("ai", "int", z.number().int().min(3).max(30), 12),
  ai_task_minutes: s("ai", "int", z.number().int().min(2).max(60), 15),
  ai_max_output_tokens: s("ai", "int", z.number().int().min(500).max(16000), 4000),
  ai_approval_hours: s("ai", "int", z.number().int().min(1).max(168), 24),
  ai_share_names: s("ai", "bool", z.boolean(), false),
  ai_whatsapp_message_fils: s("ai", "int", z.number().int().min(0).max(1000), 0),
  retain_ai_days: s("privacy", "int", z.number().int().min(0).max(3650), 0),
  retain_webhook_days: s("privacy", "int", z.number().int().min(1).max(365), 30),
  retain_message_days: s("privacy", "int", z.number().int().min(0).max(3650), 0),
  retain_media_days: s("privacy", "int", z.number().int().min(0).max(3650), 0),
  retain_backup_days: s("privacy", "int", z.number().int().min(7).max(365), 30),
} satisfies Record<string, SettingDef>;
export type SettingKey = keyof typeof SETTINGS;
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];
/** Facts only the owner can supply; the readiness screen lists the ones still open. */
export const OWNER_FACTS: SettingKey[] = ["legal_name", "business_address", "trn", "travel_fee_vat", "fuel_l_per_100km", "fuel_price_fils", "map_style_url", "site_privacy_ar", "site_terms_ar", "retain_message_days"];
