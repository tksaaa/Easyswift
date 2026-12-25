/**
 * EasySwift D1 schema (Drizzle). Property names equal column names on purpose, so the
 * same identifiers are used by Drizzle queries, raw analytics SQL and API payloads.
 * Conventions: ids = text, time = unix ms integer, money = integer minor units (fils), booleans = 0/1.
 */
import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch() * 1000)`;
const id = () => text().primaryKey();
const ts = () => integer().notNull().default(now);
const flag = (d: 0 | 1 = 0) => integer().notNull().default(d);
const minor = () => integer().notNull().default(0);
const num = (d = 0) => integer().notNull().default(d);
const mk = () => ({ id: id(), created_at: ts(), updated_at: ts() });
/** Foreign key helper; the callback is lazy so tables may reference each other in any order. */
const fk = (f: () => AnySQLiteColumn) => text().references(f);

/* ───────────── Identity ───────────── */
export const users = sqliteTable("users", {
  ...mk(),
  email: text().notNull(),
  name: text().notNull(),
  password_hash: text(),
  locale: text().notNull().default("ar"),
  active: flag(1),
  must_change_password: flag(0),
  employee_id: fk(() => employees.id),
  last_login_at: integer(),
  deleted_at: integer(), // the row stays so records still say who did what; the email and login are erased
}, (t) => [uniqueIndex("users_email_uq").on(t.email), uniqueIndex("users_employee_uq").on(t.employee_id)]);
export const roles = sqliteTable("roles", { id: id(), name_en: text().notNull(), name_ar: text().notNull(), system: flag(0), created_at: ts() });
export const permissions = sqliteTable("permissions", { id: id(), area: text().notNull() });
export const role_permissions = sqliteTable("role_permissions", {
  role_id: text().notNull().references(() => roles.id, { onDelete: "cascade" }),
  permission_id: text().notNull().references(() => permissions.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.role_id, t.permission_id] })]);
export const user_roles = sqliteTable("user_roles", {
  user_id: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  role_id: text().notNull().references(() => roles.id),
}, (t) => [primaryKey({ columns: [t.user_id, t.role_id] })]);
export const sessions = sqliteTable("sessions", {
  id: id(), // SHA-256 of the cookie token, never the token itself
  user_id: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  created_at: ts(), expires_at: integer().notNull(), last_seen_at: ts(), user_agent: text(),
}, (t) => [index("sessions_user_ix").on(t.user_id), index("sessions_exp_ix").on(t.expires_at)]);
export const rate_limits = sqliteTable("rate_limits", { key: id(), count: num(), reset_at: integer().notNull() });
export const settings = sqliteTable("settings", { key: id(), value: text().notNull(), is_public: flag(0), updated_at: ts(), updated_by: text() });

// One business, one connection. Store only sealed tokens and hashes of short-lived login attempts.
export const whatsapp_link = sqliteTable("whatsapp_link", {
  id: id(), app_id: text().notNull(), verified: text().notNull(), verified_at: ts(),
  attempt_hash: text(), expires_at: integer(), linked_at: integer(), phone_id: text(), waba_id: text(), credential: text(),
  // what happened after linking: Meta shares the address book and the last six months of chats once
  linked_by: text(), contacts_state: text(), history_state: text(), // requested | receiving | done | declined | failed; null while not asked yet
  history_progress: num(), history_at: integer(), sync_error: text(), analysis_task: text(), // the one first analysis the owner asked for by linking
});
export const feature_flags = sqliteTable("feature_flags", { key: id(), enabled: flag(0), updated_at: ts(), updated_by: text() });
export const audit_logs = sqliteTable("audit_logs", {
  id: id(), at: ts(), actor_id: text(), action: text().notNull(), entity: text().notNull(), entity_id: text(), detail: text(), correlation_id: text(),
}, (t) => [index("audit_at_ix").on(t.at), index("audit_entity_ix").on(t.entity, t.entity_id)]);

/* ───────────── Customers ───────────── */
export const customers = sqliteTable("customers", {
  ...mk(),
  name: text().notNull(),
  phone: text(), // E.164; null only after erasure or merge
  language: text().notNull().default("ar"),
  status: text().notNull().default("active"),
  vip: flag(0),
  source: text(),
  campaign_id: fk(() => campaigns.id),
  comm_pref: text().notNull().default("whatsapp"),
  marketing_consent: flag(0),
  opted_out: flag(0),
  notes: text(),
  merged_into_id: text(),
  erased_at: integer(),
}, (t) => [
  uniqueIndex("customers_phone_uq").on(t.phone), index("customers_created_ix").on(t.created_at), index("customers_name_ix").on(t.name),
  check("customers_status_ck", sql`${t.status} in ('active','blocked','merged','erased')`),
]);
export const customer_locations = sqliteTable("customer_locations", {
  ...mk(),
  customer_id: fk(() => customers.id).notNull(),
  label: text(), address: text(), lat: real(), lng: real(),
  source: text().notNull().default("manual_pin"),
  verified: flag(0),
  original: text(), // untouched source payload
}, (t) => [index("cloc_customer_ix").on(t.customer_id),
  check("cloc_lat_ck", sql`${t.lat} is null or (${t.lat} between -90 and 90)`),
  check("cloc_lng_ck", sql`${t.lng} is null or (${t.lng} between -180 and 180)`)]);
export const vehicles = sqliteTable("vehicles", {
  ...mk(),
  customer_id: fk(() => customers.id).notNull(),
  make: text(), model: text(), category_id: fk(() => vehicle_categories.id), color: text(), plate: text(), notes: text(),
  preferred_service_id: fk(() => services.id), active: flag(1),
}, (t) => [index("vehicles_customer_ix").on(t.customer_id)]);
export const customer_notes = sqliteTable("customer_notes", {
  id: id(), created_at: ts(), customer_id: fk(() => customers.id).notNull(), author_id: text(), body: text().notNull(),
}, (t) => [index("cnotes_customer_ix").on(t.customer_id)]);
export const consent_records = sqliteTable("consent_records", {
  id: id(), at: ts(), customer_id: fk(() => customers.id).notNull(), kind: text().notNull(), granted: integer().notNull(), source: text().notNull(), actor_id: text(),
}, (t) => [index("consent_customer_ix").on(t.customer_id, t.at)]);

/* ───────────── Catalog ───────────── */
export const vehicle_categories = sqliteTable("vehicle_categories", { ...mk(), name_en: text().notNull(), name_ar: text().notNull(), sort: num(), active: flag(1) });
export const service_categories = sqliteTable("service_categories", { ...mk(), name_en: text().notNull(), name_ar: text().notNull(), sort: num(), active: flag(1) });
export const services = sqliteTable("services", {
  ...mk(),
  category_id: fk(() => service_categories.id),
  kind: text().notNull().default("service"), // service | package | addon
  name_en: text().notNull(), name_ar: text().notNull(), description_en: text(), description_ar: text(),
  duration_min: num(60), taxable: flag(1), active: flag(1), is_public: flag(0), sort: num(), material_cost_minor: minor(),
}, (t) => [check("services_dur_ck", sql`${t.duration_min} between 0 and 1440`), check("services_kind_ck", sql`${t.kind} in ('service','package','addon')`)]);
export const package_items = sqliteTable("package_items", {
  ...mk(), package_id: fk(() => services.id).notNull(), service_id: fk(() => services.id).notNull(), qty: num(1),
}, (t) => [uniqueIndex("pkg_items_uq").on(t.package_id, t.service_id)]);
export const service_prices = sqliteTable("service_prices", {
  ...mk(),
  service_id: fk(() => services.id).notNull(),
  vehicle_category_id: fk(() => vehicle_categories.id), // null = base price
  price_minor: integer().notNull(), effective_from: text().notNull(), effective_to: text(),
}, (t) => [index("sprices_ix").on(t.service_id, t.vehicle_category_id, t.effective_from), check("sprices_ck", sql`${t.price_minor} >= 0`)]);
export const promotions = sqliteTable("promotions", {
  ...mk(),
  code: text().notNull(), name: text().notNull(), kind: text().notNull().default("percent"), // percent (basis points) | fixed (fils)
  value: integer().notNull(), min_order_minor: minor(), max_uses: integer(), used_count: num(), starts_on: text(), ends_on: text(), campaign_id: fk(() => campaigns.id), active: flag(1),
}, (t) => [uniqueIndex("promo_code_uq").on(t.code), check("promo_uses_ck", sql`${t.max_uses} is null or ${t.used_count} <= ${t.max_uses}`), check("promo_val_ck", sql`${t.value} >= 0 and (${t.kind} = 'fixed' or ${t.value} <= 10000)`)]);

/* ───────────── Workforce ───────────── */
export const employees = sqliteTable("employees", {
  ...mk(),
  name: text().notNull(), phone: text(), email: text(), job_title: text(), status: text().notNull().default("active"),
  zone_id: fk(() => zones.id), available: flag(1), hired_on: text(), notes: text(),
}, (t) => [check("emp_status_ck", sql`${t.status} in ('active','on_leave','terminated')`)]);
export const teams = sqliteTable("teams", {
  ...mk(), name: text().notNull(), leader_id: fk(() => employees.id), zone_id: fk(() => zones.id), vehicle_label: text(), daily_capacity: num(8), available: flag(1), active: flag(1),
  fleet_vehicle_id: fk(() => fleet_vehicles.id), // the service vehicle this team drives
});
/** Service vehicles owned by the business. There is no limit on how many. */
export const fleet_vehicles = sqliteTable("fleet_vehicles", {
  ...mk(), name_en: text().notNull(), name_ar: text().notNull(), plate: text(), make: text(), model: text(), year: integer(), registration_expires_on: text(), insurance_expires_on: text(),
  status: text().notNull().default("active"), // active | maintenance | inactive
  daily_capacity: integer(), odometer_km: integer(), fuel_l_per_100km: real(), next_maintenance_on: text(), notes: text(),
}, (t) => [check("fleet_status_ck", sql`${t.status} in ('active','maintenance','inactive')`)]);
export const fleet_maintenance = sqliteTable("fleet_maintenance", {
  ...mk(), fleet_vehicle_id: fk(() => fleet_vehicles.id).notNull(), done_on: text().notNull(), kind: text().notNull().default("service"), odometer_km: integer(), cost_minor: minor(), next_due_on: text(), notes: text(),
}, (t) => [index("fleet_maint_ix").on(t.fleet_vehicle_id, t.done_on)]);
/** Breaks that take a team out of the calendar every day. Without a team it applies to everyone. */
export const work_breaks = sqliteTable("work_breaks", { ...mk(), name: text().notNull(), team_id: fk(() => teams.id), start_time: text().notNull(), end_time: text().notNull(), active: flag(1) });
export const team_members = sqliteTable("team_members", {
  ...mk(), team_id: fk(() => teams.id).notNull(), employee_id: fk(() => employees.id).notNull(),
}, (t) => [uniqueIndex("team_members_uq").on(t.team_id, t.employee_id), index("team_members_emp_ix").on(t.employee_id)]);
export const employee_schedules = sqliteTable("employee_schedules", {
  ...mk(), employee_id: fk(() => employees.id).notNull(), weekday: integer().notNull(), start_time: text().notNull(), end_time: text().notNull(),
}, (t) => [uniqueIndex("emp_sched_uq").on(t.employee_id, t.weekday), check("emp_sched_wd_ck", sql`${t.weekday} between 0 and 6`)]);
export const employee_availability = sqliteTable("employee_availability", {
  ...mk(), employee_id: fk(() => employees.id).notNull(), kind: text().notNull().default("leave"), date_from: text().notNull(), date_to: text().notNull(), reason: text(),
}, (t) => [index("emp_avail_ix").on(t.employee_id, t.date_from)]);
export const attendance = sqliteTable("attendance", {
  ...mk(), employee_id: fk(() => employees.id).notNull(), day: text().notNull(), check_in_at: integer(), check_out_at: integer(), corrected_by: text(), correction_reason: text(),
}, (t) => [uniqueIndex("attendance_uq").on(t.employee_id, t.day), check("attendance_ck", sql`${t.check_out_at} is null or ${t.check_out_at} >= ${t.check_in_at}`)]);

/* ───────────── Geography ───────────── */
export const operating_regions = sqliteTable("operating_regions", {
  ...mk(), name_en: text().notNull(), name_ar: text().notNull(), west: real().notNull(), south: real().notNull(), east: real().notNull(), north: real().notNull(), active: flag(0),
});
export const districts = sqliteTable("districts", {
  ...mk(), region_id: fk(() => operating_regions.id), zone_id: fk(() => zones.id), name_en: text().notNull(), name_ar: text().notNull(),
  lat: real(), lng: real(), // reference point only; never a boundary
  source: text(), verified: flag(0), active: flag(1),
});
export const zones = sqliteTable("zones", {
  ...mk(), region_id: fk(() => operating_regions.id), code: text().notNull(), name_en: text().notNull(), name_ar: text().notNull(), color: text().notNull().default("#35559E"),
  active: flag(0), priority: num(), // overlap winner: highest priority, then smallest area, then code
  geometry: text(), area_km2: real(), west: real(), south: real(), east: real(), north: real(), approved: flag(0), synthetic: flag(0),
  open_time: text(), close_time: text(), daily_capacity: integer(), travel_fee_minor: minor(), min_order_minor: minor(), deleted_at: integer(),
}, (t) => [uniqueIndex("zones_code_uq").on(t.code), index("zones_bbox_ix").on(t.active, t.west, t.east)]);
export const zone_services = sqliteTable("zone_services", {
  zone_id: text().notNull().references(() => zones.id, { onDelete: "cascade" }), service_id: fk(() => services.id).notNull(), available: flag(1),
}, (t) => [primaryKey({ columns: [t.zone_id, t.service_id] })]);
export const route_plans = sqliteTable("route_plans", {
  ...mk(), day: text().notNull(), name: text(), team_id: fk(() => teams.id), employee_id: fk(() => employees.id), status: text().notNull().default("draft"), provider: text().notNull(), approximate: flag(1),
  distance_m: num(), duration_s: num(), fuel_cost_minor: minor(), geometry: text(), created_by: text(),
}, (t) => [index("route_day_ix").on(t.day)]);
export const route_stops = sqliteTable("route_stops", {
  id: id(), plan_id: text().notNull().references(() => route_plans.id, { onDelete: "cascade" }), order_id: fk(() => orders.id).notNull(), seq: integer().notNull(), distance_m: num(), duration_s: num(),
}, (t) => [uniqueIndex("route_stops_uq").on(t.plan_id, t.order_id)]);
export const travel_estimates = sqliteTable("travel_estimates", { key: id(), distance_m: integer().notNull(), duration_s: integer().notNull(), provider: text().notNull(), approximate: integer().notNull(), expires_at: integer().notNull() });
export const geo_aggregates = sqliteTable("geo_aggregates", {
  day: text().notNull(), zone_id: text().notNull(), district_id: text().notNull(), orders: integer().notNull(), completed: integer().notNull(), cancelled: integer().notNull(), revenue_minor: integer().notNull(), computed_at: ts(),
}, (t) => [primaryKey({ columns: [t.day, t.zone_id, t.district_id] })]);

/** How many customer vehicles one visit needs, depending on whether it falls inside the anchor zone. Rows are never rewritten for past orders: each order keeps the numbers it was confirmed under. */
export const geo_rules = sqliteTable("geo_rules", {
  ...mk(), name_en: text().notNull(), name_ar: text().notNull(), zone_id: fk(() => zones.id).notNull(), min_inside: num(1), min_outside: num(3),
  effective_from: text().notNull(), effective_to: text(), active: flag(1), allow_exceptions: flag(1), explanation_en: text().notNull(), explanation_ar: text().notNull(),
}, (t) => [check("geo_rule_ck", sql`${t.min_inside} between 1 and 50 and ${t.min_outside} between 1 and 50`)]);

/* ───────────── Orders ───────────── */
export const orders = sqliteTable("orders", {
  ...mk(),
  ref: text().notNull(),
  customer_id: fk(() => customers.id).notNull(), vehicle_id: fk(() => vehicles.id), vehicle_category_id: fk(() => vehicle_categories.id),
  status: text().notNull().default("draft"),
  payment_status: text().notNull().default("unpaid"), // unpaid | partial | paid | refunded
  source: text().notNull().default("manual"), campaign_id: fk(() => campaigns.id), conversation_id: fk(() => conversations.id),
  ai_generated: flag(0), confirmed_by: text(), priority: num(),
  scheduled_start: integer(), scheduled_end: integer(),
  address: text(), lat: real(), lng: real(), location_source: text(), location_status: text().notNull().default("missing"), // missing | unverified | verified
  original_location: text(), h3: text(),
  district_id: fk(() => districts.id), district_estimated: flag(0), zone_id: fk(() => zones.id), coverage: text().notNull().default("unknown"), // unknown | inside | outside
  employee_id: fk(() => employees.id), team_id: fk(() => teams.id), accepted_at: integer(),
  subtotal_minor: minor(), travel_fee_minor: minor(), discount_minor: minor(), tax_minor: minor(), total_minor: minor(), vat_bp: num(), promotion_id: fk(() => promotions.id),
  paid_minor: minor(), refunded_minor: minor(), payment_method: text(), subscription_id: fk(() => subscriptions.id), subscription_value_minor: minor(),
  customer_notes: text(), internal_notes: text(), cancel_reason: text(),
  travel_distance_m: integer(), travel_duration_s: integer(), travel_estimated: flag(1),
  departed_at: integer(), arrived_at: integer(), started_at: integer(), washed_at: integer(), completed_at: integer(), cancelled_at: integer(),
  recurring_id: fk(() => recurring_bookings.id), idempotency_key: text(), version: num(1), rating: integer(), rating_comment: text(),
  vehicle_count: num(1), fleet_vehicle_id: fk(() => fleet_vehicles.id),
  area_status: text().notNull().default("review"), // inside | outside | review | out_of_coverage, relative to the rule's zone
  area_reviewed: flag(0), rule_id: fk(() => geo_rules.id), required_vehicles: num(1), rule_exception: flag(0),
  travel_fee_set: flag(0), travel_vat: text(), // included | added | none, copied from the setting when the fee is entered
  // Arrival time as said in the conversation. scheduled_start stays the agreed appointment; an estimate never replaces it by itself.
  eta_at: integer(), eta_by: text(), eta_status: text(), eta_approx: flag(0), eta_confidence: integer(), eta_message_id: text(), eta_confirmed_at: integer(), eta_confirmed_by: text(), // by: staff | customer; status: proposed | confirmed
  requested: text(), // what the conversation asked for, as JSON, until a person edits the booking
  count_unclear: flag(0), intent_ref: text(),
}, (t) => [
  uniqueIndex("orders_ref_uq").on(t.ref), uniqueIndex("orders_idem_uq").on(t.idempotency_key),
  index("orders_status_ix").on(t.status, t.scheduled_start), index("orders_sched_ix").on(t.scheduled_start), index("orders_created_ix").on(t.created_at),
  index("orders_customer_ix").on(t.customer_id, t.created_at), index("orders_zone_ix").on(t.zone_id, t.scheduled_start), index("orders_district_ix").on(t.district_id, t.scheduled_start),
  index("orders_emp_ix").on(t.employee_id, t.scheduled_start), index("orders_team_ix").on(t.team_id, t.scheduled_start), index("orders_completed_ix").on(t.completed_at), index("orders_day_ix").on(sql`COALESCE("scheduled_start", "created_at")`), index("orders_customer_done_ix").on(t.customer_id, t.completed_at), index("orders_h3_ix").on(t.h3),
  check("orders_status_ck", sql`${t.status} in ('draft','pending_confirmation','confirmed','scheduled','assigned','on_the_way','arrived','washing','quality_check','completed','cancelled')`),
  check("orders_money_ck", sql`${t.subtotal_minor} >= 0 and ${t.travel_fee_minor} >= 0 and ${t.discount_minor} >= 0 and ${t.tax_minor} >= 0 and ${t.total_minor} >= 0`),
  check("orders_paid_ck", sql`${t.paid_minor} >= 0 and ${t.paid_minor} - ${t.refunded_minor} <= ${t.total_minor}`),
  check("orders_refund_ck", sql`${t.refunded_minor} >= 0 and ${t.refunded_minor} <= ${t.paid_minor}`),
  check("orders_rating_ck", sql`${t.rating} is null or ${t.rating} between 1 and 5`),
]);
/** Customer vehicles washed in one visit. The order holds what they share: place, time, team and money. */
export const order_vehicles = sqliteTable("order_vehicles", {
  id: id(), created_at: ts(), order_id: fk(() => orders.id).notNull(), position: num(1), vehicle_id: fk(() => vehicles.id), vehicle_category_id: fk(() => vehicle_categories.id), label: text(),
  duration_min: num(40), subtotal_minor: minor(), status: text().notNull().default("pending"), // pending | washing | done | skipped
  started_at: integer(), finished_at: integer(), done_by: text(), skip_reason: text(),
  subscription_id: fk(() => subscriptions.id), covered_minor: minor(), subscription_value_minor: minor(), requested_plan_id: fk(() => subscription_plans.id),
}, (t) => [index("order_vehicles_order_ix").on(t.order_id, t.position), index("order_vehicles_vehicle_ix").on(t.vehicle_id), check("order_vehicle_ck", sql`${t.status} in ('pending','washing','done','skipped') and ${t.duration_min} > 0`)]);
/** Travel fees are decided by a manager for each booking. Every decision stays on record. */
export const travel_fee_decisions = sqliteTable("travel_fee_decisions", {
  id: id(), at: ts(), order_id: fk(() => orders.id).notNull(), from_minor: integer().notNull(), to_minor: integer().notNull(), suggested_minor: integer(), vat_treatment: text().notNull(), reason: text().notNull(), actor_id: text(),
}, (t) => [index("travel_fee_order_ix").on(t.order_id, t.at)]);
/** Area reviews and exceptions to the minimum vehicle rule. */
export const order_rule_decisions = sqliteTable("order_rule_decisions", {
  id: id(), at: ts(), order_id: fk(() => orders.id).notNull(), kind: text().notNull(), // review | exception
  value: text().notNull(), rule_id: text(), vehicle_count: integer().notNull(), required_vehicles: integer().notNull(), reason: text().notNull(), actor_id: text(),
}, (t) => [index("rule_decision_order_ix").on(t.order_id, t.at), index("rule_decision_at_ix").on(t.at)]);
export const order_items = sqliteTable("order_items", {
  order_vehicle_id: fk(() => order_vehicles.id),
  id: id(), order_id: fk(() => orders.id).notNull(), service_id: fk(() => services.id), kind: text().notNull(), name_en: text().notNull(), name_ar: text().notNull(),
  qty: num(1), unit_minor: integer().notNull(), total_minor: integer().notNull(), duration_min: num(), taxable: flag(1), material_cost_minor: minor(),
}, (t) => [index("oitems_order_ix").on(t.order_id), index("oitems_service_ix").on(t.service_id), check("oitems_ck", sql`${t.qty} > 0 and ${t.unit_minor} >= 0 and ${t.total_minor} = ${t.qty} * ${t.unit_minor}`)]);
export const order_status_history = sqliteTable("order_status_history", {
  id: id(), order_id: fk(() => orders.id).notNull(), at: ts(), from_status: text(), to_status: text().notNull(), actor_id: text(), reason: text(), override: flag(0),
}, (t) => [index("osh_order_ix").on(t.order_id, t.at)]);
export const order_assignments = sqliteTable("order_assignments", {
  id: id(), order_id: fk(() => orders.id).notNull(), at: ts(), employee_id: text(), team_id: text(), actor_id: text(), source: text().notNull().default("manual"),
}, (t) => [index("oasg_order_ix").on(t.order_id)]);
export const order_notes = sqliteTable("order_notes", {
  id: id(), order_id: fk(() => orders.id).notNull(), created_at: ts(), author_id: text(), body: text().notNull(),
}, (t) => [index("onotes_order_ix").on(t.order_id)]);
export const media_assets = sqliteTable("media_assets", {
  id: id(), created_at: ts(), r2_key: text().notNull(), mime: text().notNull(), size: integer().notNull(), kind: text().notNull(), // before | after | whatsapp | invoice | report
  sha256: text(), order_id: fk(() => orders.id), message_id: text(), uploaded_by: text(), deleted_at: integer(),
}, (t) => [uniqueIndex("media_key_uq").on(t.r2_key), index("media_order_ix").on(t.order_id)]);
/** One row per 15-minute slot a person or team is busy. The primary key is the double-booking guard. */
export const resource_slots = sqliteTable("resource_slots", {
  resource: text().notNull(), // 'e:<employee>' | 't:<team>'
  slot: integer().notNull(), order_id: fk(() => orders.id).notNull(),
}, (t) => [primaryKey({ columns: [t.resource, t.slot] }), index("slots_order_ix").on(t.order_id)]);
export const recurring_bookings = sqliteTable("recurring_bookings", {
  ...mk(), customer_id: fk(() => customers.id).notNull(), vehicle_id: fk(() => vehicles.id), location_id: fk(() => customer_locations.id), service_id: fk(() => services.id).notNull(),
  interval_days: integer().notNull(), time: text().notNull(), next_on: text().notNull(), ends_on: text(), active: flag(1),
}, (t) => [check("recur_ck", sql`${t.interval_days} between 1 and 365`)]);
export const closures = sqliteTable("closures", { ...mk(), name: text().notNull(), kind: text().notNull().default("holiday"), date_from: text().notNull(), date_to: text().notNull(), zone_id: fk(() => zones.id) });
export const incidents = sqliteTable("incidents", {
  ...mk(), order_id: fk(() => orders.id), employee_id: fk(() => employees.id), severity: text().notNull().default("low"), body: text().notNull(), status: text().notNull().default("open"), resolution: text(),
});

/* ───────────── WhatsApp ───────────── */
export const whatsapp_accounts = sqliteTable("whatsapp_accounts", { ...mk(), phone_number_id: text().notNull(), display_phone: text(), adapter: text().notNull(), active: flag(1) }, (t) => [uniqueIndex("wa_acc_uq").on(t.phone_number_id)]);
export const conversations = sqliteTable("conversations", {
  ...mk(), customer_id: fk(() => customers.id).notNull(), phone: text().notNull(), status: text().notNull().default("open"), // open | pending | closed
  assigned_to: fk(() => users.id), unread: num(), last_message_at: integer(), last_inbound_at: integer(), last_preview: text(), summary: text(), intent: text(),
}, (t) => [uniqueIndex("conv_phone_uq").on(t.phone), index("conv_last_ix").on(t.last_message_at)]);
export const conversation_assignments = sqliteTable("conversation_assignments", { id: id(), at: ts(), conversation_id: fk(() => conversations.id).notNull(), user_id: text(), actor_id: text() });
export const messages = sqliteTable("messages", {
  id: id(), created_at: ts(), conversation_id: fk(() => conversations.id).notNull(), direction: text().notNull(), // in | out | note
  type: text().notNull(), body: text(), payload: text(), provider_id: text(), idempotency_key: text(), template_id: text(), media_id: text(),
  status: text().notNull().default("received"), // received | queued | sending | sent | delivered | read | failed
  error: text(), attempts: num(), author_id: text(), provider_at: integer(), order_id: text(),
}, (t) => [uniqueIndex("msg_provider_uq").on(t.provider_id), uniqueIndex("msg_idem_uq").on(t.idempotency_key), index("msg_conv_ix").on(t.conversation_id, t.created_at), index("msg_status_ix").on(t.status)]);
/** What fixed rules read in each chat: moments and counts, never message text. A chat is read again when rev moves past read_rev. */
export const chat_facts = sqliteTable("chat_facts", {
  conversation_id: text().primaryKey().references(() => conversations.id, { onDelete: "cascade" }), rev: num(1), read_rev: num(), read_at: integer(),
  inbound: num(), outbound: num(), first_at: integer(), last_at: integer(), waiting_since: integer(), marks: text().notNull().default("[]"), replies: text().notNull().default("[]"),
}, (t) => [index("chat_unread_ix").on(t.rev).where(sql`${t.rev} > ${t.read_rev}`)]);
export const message_events = sqliteTable("message_events", {
  id: id(), at: ts(), message_id: fk(() => messages.id).notNull(), status: text().notNull(), provider_at: integer(), detail: text(),
}, (t) => [uniqueIndex("msg_event_uq").on(t.message_id, t.status)]);
export const message_templates = sqliteTable("message_templates", {
  ...mk(), name: text().notNull(), language: text().notNull().default("ar"), category: text().notNull().default("utility"), body: text().notNull(),
  approval: text().notNull().default("draft"), // draft | submitted | approved | rejected; approval itself happens in Meta
  purpose: text(), active: flag(1),
}, (t) => [uniqueIndex("tpl_uq").on(t.name, t.language)]);
export const quick_replies = sqliteTable("quick_replies", { ...mk(), title: text().notNull(), body_ar: text().notNull(), body_en: text().notNull(), sort: num(), active: flag(1) });
export const webhook_events = sqliteTable("webhook_events", {
  id: id(), received_at: ts(), provider: text().notNull(), event_key: text().notNull(), payload: text(), status: text().notNull().default("pending"), // pending | done | failed | dead
  attempts: num(), error: text(), processed_at: integer(), correlation_id: text(),
}, (t) => [uniqueIndex("wh_key_uq").on(t.provider, t.event_key), index("wh_status_ix").on(t.status, t.received_at)]);
export const integration_health = sqliteTable("integration_health", {
  key: id(), status: text().notNull(), adapter: text().notNull(), detail: text(), last_ok_at: integer(), last_error_at: integer(), last_error: text(), error_count: num(), checked_at: ts(),
});

/* ───────────── Operational automation ───────────── */
/** A basket the website priced. It is not a booking: it expires unless its reference arrives in a real WhatsApp message. */
export const booking_intents = sqliteTable("booking_intents", {
  id: id(), created_at: ts(), ref: text().notNull(), status: text().notNull().default("open"), // open | used
  basket: text().notNull(), message: text().notNull(), language: text().notNull(), cars: integer().notNull(), total_minor: integer().notNull(), plans_minor: minor(), expires_at: integer().notNull(), used_at: integer(), order_id: text(), message_id: text(),
}, (t) => [uniqueIndex("intent_ref_uq").on(t.ref), index("intent_expires_ix").on(t.status, t.expires_at), check("intent_status_ck", sql`${t.status} in ('open','used')`)]);
/** Evidence for every automatic step. Append-only. The message itself stays in messages and is linked by id. */
export const automation_events = sqliteTable("automation_events", {
  id: id(), at: ts(), message_id: text(), conversation_id: text(), order_id: text(), message_at: integer(), action: text().notNull(), rule: text().notNull(),
  basis: text().notNull(), // confirmed | ai | estimated | corrected
  confidence: integer(), extracted: text(), before: text(), after: text(), result: text().notNull(), actor_id: text(),
}, (t) => [index("auto_order_ix").on(t.order_id, t.at), index("auto_message_ix").on(t.message_id), index("auto_at_ix").on(t.at), check("auto_basis_ck", sql`${t.basis} in ('confirmed','ai','estimated','corrected')`)]);
/** Things a person has to decide. What can be read from the booking itself is worked out on the screen and not stored here. */
export const order_exceptions = sqliteTable("order_exceptions", {
  id: id(), created_at: ts(), kind: text().notNull(), order_id: text(), conversation_id: text(), message_id: text(), detail: text(), status: text().notNull().default("open"), // open | resolved | dismissed
  resolved_at: integer(), resolved_by: text(), dedupe_key: text().notNull(),
}, (t) => [uniqueIndex("exception_dedupe_uq").on(t.dedupe_key), index("exception_status_ix").on(t.status, t.created_at), index("exception_order_ix").on(t.order_id, t.status), check("exception_status_ck", sql`${t.status} in ('open','resolved','dismissed')`)]);
/** One row. Triggers raise the revision whenever a booking, payment or exception changes; open screens watch it. */
export const live_state = sqliteTable("live_state", { id: integer().primaryKey(), revision: integer().notNull(), changed_at: integer().notNull() });

/* ───────────── Finance ───────────── */
export const payments = sqliteTable("payments", {
  id: id(), created_at: ts(), order_id: fk(() => orders.id), subscription_id: fk(() => subscriptions.id), customer_id: fk(() => customers.id), amount_minor: integer().notNull(), refunded_minor: minor(),
  method: text().notNull(), received_at: integer().notNull(), reference: text(), note: text(), idempotency_key: text().notNull(), recorded_by: text(), reconciliation_id: fk(() => reconciliations.id), provider: text().notNull().default("manual"),
}, (t) => [uniqueIndex("pay_idem_uq").on(t.idempotency_key), index("pay_order_ix").on(t.order_id), index("pay_at_ix").on(t.received_at), check("pay_ck", sql`${t.amount_minor} > 0 and ${t.refunded_minor} >= 0 and ${t.refunded_minor} <= ${t.amount_minor}`)]);
export const refunds = sqliteTable("refunds", {
  id: id(), created_at: ts(), payment_id: fk(() => payments.id).notNull(), order_id: fk(() => orders.id), amount_minor: integer().notNull(), method: text().notNull(), reason: text().notNull(), idempotency_key: text().notNull(), recorded_by: text(),
}, (t) => [uniqueIndex("refund_idem_uq").on(t.idempotency_key), index("refund_pay_ix").on(t.payment_id), check("refund_ck", sql`${t.amount_minor} > 0`)]);
export const expense_categories = sqliteTable("expense_categories", {
  ...mk(), name_en: text().notNull(), name_ar: text().notNull(), kind: text().notNull().default("operating"), // direct = cost of service | operating
  code: text(), active: flag(1),
}, (t) => [uniqueIndex("expcat_code_uq").on(t.code)]);
export const expenses = sqliteTable("expenses", {
  ...mk(), category_id: fk(() => expense_categories.id).notNull(), amount_minor: integer().notNull(), spent_on: text().notNull(), description: text(), method: text().notNull().default("cash"),
  order_id: fk(() => orders.id), employee_id: fk(() => employees.id), team_id: fk(() => teams.id), district_id: fk(() => districts.id), zone_id: fk(() => zones.id), vehicle_label: text(),
  fleet_vehicle_id: fk(() => fleet_vehicles.id), campaign_id: fk(() => campaigns.id), supplier_id: fk(() => suppliers.id), recorded_by: text(), voided_at: integer(), void_reason: text(), idempotency_key: text(),
}, (t) => [uniqueIndex("exp_idem_uq").on(t.idempotency_key), index("exp_on_ix").on(t.spent_on), check("exp_ck", sql`${t.amount_minor} > 0`)]);
/** Append-only ledger. Every money movement writes exactly one row, in the same batch as its source record. */
export const financial_transactions = sqliteTable("financial_transactions", {
  id: id(), at: ts(), kind: text().notNull(), // payment | refund | expense | expense_void | adjustment
  source_id: text().notNull(), order_id: text(), amount_minor: integer().notNull(), // signed: money in is positive
  method: text(), actor_id: text(), note: text(),
}, (t) => [uniqueIndex("ft_source_uq").on(t.kind, t.source_id), index("ft_at_ix").on(t.at)]);
export const invoices = sqliteTable("invoices", {
  id: id(), created_at: ts(), number: text().notNull(), kind: text().notNull().default("invoice"), // invoice | receipt
  order_id: fk(() => orders.id), payment_id: fk(() => payments.id), customer_id: fk(() => customers.id), language: text().notNull(), snapshot: text().notNull(), total_minor: integer().notNull(),
  media_id: fk(() => media_assets.id), issued_by: text(), voided_at: integer(), auto_key: text(), // set when the system issued it, so the same event cannot issue it twice
}, (t) => [uniqueIndex("inv_number_uq").on(t.number), uniqueIndex("inv_auto_uq").on(t.auto_key), index("inv_order_ix").on(t.order_id)]);
export const invoice_items = sqliteTable("invoice_items", {
  id: id(), invoice_id: fk(() => invoices.id).notNull(), name_en: text().notNull(), name_ar: text().notNull(), qty: integer().notNull(), unit_minor: integer().notNull(), total_minor: integer().notNull(),
});
export const reconciliations = sqliteTable("reconciliations", {
  id: id(), created_at: ts(), day: text().notNull(), method: text().notNull(), expected_minor: integer().notNull(), counted_minor: integer().notNull(), difference_minor: integer().notNull(), note: text(), closed_by: text(),
}, (t) => [uniqueIndex("recon_uq").on(t.day, t.method), check("recon_ck", sql`${t.difference_minor} = ${t.counted_minor} - ${t.expected_minor}`)]);
export const counters = sqliteTable("counters", { key: id(), value: integer().notNull() });

/* ───────────── Growth ───────────── */
export const subscription_plans = sqliteTable("subscription_plans", {
  ...mk(), name_en: text().notNull(), name_ar: text().notNull(), period: text().notNull().default("monthly"), // weekly | monthly | prepaid
  valid_days: num(30), credits: integer().notNull(), price_minor: integer().notNull(), max_vehicles: num(1), vehicle_category_id: fk(() => vehicle_categories.id), service_id: fk(() => services.id), cancellation_policy: text(), active: flag(1),
}, (t) => [check("plan_ck", sql`${t.credits} > 0 and ${t.price_minor} >= 0 and ${t.valid_days} > 0`)]);
export const subscriptions = sqliteTable("subscriptions", {
  ...mk(), customer_id: fk(() => customers.id).notNull(), plan_id: fk(() => subscription_plans.id).notNull(), status: text().notNull().default("active"), // pending | active | redeemed | expired | cancelled
  starts_on: text().notNull(), expires_on: text().notNull(), // both empty until the first completed wash
  valid_days: num(30), credits_reserved: num(), opening_used: num(), // washes used before this system existed (imported)
  activated_at: integer(), activated_by_order_id: text(), vat_bp: num(), import_key: text(),
  credits_total: integer().notNull(), credits_used: num(), price_minor: integer().notNull(), paid_minor: minor(), renewed_from_id: text(), cancel_reason: text(),
}, (t) => [index("subs_customer_ix").on(t.customer_id), uniqueIndex("subs_renew_uq").on(t.renewed_from_id), uniqueIndex("subs_import_uq").on(t.import_key), check("subs_credits_ck", sql`${t.credits_used} >= 0 and ${t.credits_used} <= ${t.credits_total}`), check("subs_paid_ck", sql`${t.paid_minor} >= 0 and ${t.paid_minor} <= ${t.price_minor}`)]);
export const subscription_vehicles = sqliteTable("subscription_vehicles", { subscription_id: fk(() => subscriptions.id).notNull(), vehicle_id: fk(() => vehicles.id).notNull() }, (t) => [primaryKey({ columns: [t.subscription_id, t.vehicle_id] })]);
export const subscription_usage = sqliteTable("subscription_usage", {
  id: id(), at: ts(), subscription_id: fk(() => subscriptions.id).notNull(), order_id: fk(() => orders.id).notNull(), delta: integer().notNull(), actor_id: text(), order_vehicle_id: fk(() => order_vehicles.id),
}, (t) => [uniqueIndex("subs_usage_vehicle_uq").on(t.order_vehicle_id, t.delta), index("subs_usage_order_ix").on(t.order_id)]);
/** A wash promised to a future booking. It becomes a used credit only when that vehicle is actually washed. */
export const subscription_reservations = sqliteTable("subscription_reservations", {
  id: id(), created_at: ts(), updated_at: ts(), subscription_id: fk(() => subscriptions.id).notNull(), order_id: fk(() => orders.id).notNull(), order_vehicle_id: fk(() => order_vehicles.id).notNull(),
  status: text().notNull().default("held"), // held | consumed | released
  actor_id: text(),
}, (t) => [uniqueIndex("subs_hold_uq").on(t.order_vehicle_id).where(sql`${t.status} <> 'released'`), index("subs_hold_sub_ix").on(t.subscription_id, t.status), check("subs_hold_ck", sql`${t.status} in ('held','consumed','released')`)]);
export const loyalty_accounts = sqliteTable("loyalty_accounts", {
  customer_id: text().primaryKey().references(() => customers.id), balance: num(), referral_code: text().notNull(), created_at: ts(),
}, (t) => [uniqueIndex("loy_code_uq").on(t.referral_code), check("loy_ck", sql`${t.balance} >= 0`)]);
export const loyalty_transactions = sqliteTable("loyalty_transactions", {
  id: id(), at: ts(), customer_id: fk(() => customers.id).notNull(), kind: text().notNull(), // earn | redeem | referral | adjust
  points: integer().notNull(), source_key: text().notNull(), order_id: text(), reward_id: text(), note: text(), actor_id: text(),
}, (t) => [uniqueIndex("loy_src_uq").on(t.source_key), index("loy_customer_ix").on(t.customer_id)]);
export const rewards = sqliteTable("rewards", { ...mk(), name_en: text().notNull(), name_ar: text().notNull(), points: integer().notNull(), value_minor: minor(), active: flag(1) }, (t) => [check("rewards_ck", sql`${t.points} > 0`)]);
export const referrals = sqliteTable("referrals", {
  id: id(), created_at: ts(), referrer_id: fk(() => customers.id).notNull(), referred_id: fk(() => customers.id).notNull(), status: text().notNull().default("pending"), rewarded_at: integer(),
}, (t) => [uniqueIndex("referred_uq").on(t.referred_id), check("ref_self_ck", sql`${t.referrer_id} <> ${t.referred_id}`)]);
export const campaigns = sqliteTable("campaigns", {
  ...mk(), name: text().notNull(), channel: text().notNull().default("whatsapp"), tracking_code: text(), starts_on: text(), ends_on: text(), budget_minor: minor(), status: text().notNull().default("draft"), // draft | active | ended
  audience: text().notNull().default("inactive"), template_id: fk(() => message_templates.id), zone_id: fk(() => zones.id), notes: text(),
}, (t) => [uniqueIndex("camp_code_uq").on(t.tracking_code)]);
export const campaign_attribution = sqliteTable("campaign_attribution", {
  id: id(), at: ts(), campaign_id: fk(() => campaigns.id).notNull(), customer_id: fk(() => customers.id).notNull(), order_id: fk(() => orders.id), evidence: text().notNull(), // tracking_code | promo_code | staff
}, (t) => [uniqueIndex("attr_order_uq").on(t.order_id)]);
export const campaign_sends = sqliteTable("campaign_sends", { campaign_id: fk(() => campaigns.id).notNull(), customer_id: fk(() => customers.id).notNull(), message_id: text(), at: ts() }, (t) => [primaryKey({ columns: [t.campaign_id, t.customer_id] })]);

/* ───────────── Inventory ───────────── */
export const suppliers = sqliteTable("suppliers", { ...mk(), name: text().notNull(), phone: text(), email: text(), notes: text(), active: flag(1) });
export const inventory_items = sqliteTable("inventory_items", {
  ...mk(), name_en: text().notNull(), name_ar: text().notNull(), kind: text().notNull().default("consumable"), // product | chemical | consumable | tool
  unit: text().notNull().default("pcs"), stock: num(), reorder_at: num(), unit_cost_minor: minor(), supplier_id: fk(() => suppliers.id), usage_per_order: real(), active: flag(1),
}, (t) => [check("inv_stock_ck", sql`${t.stock} >= 0`)]);
export const team_stock = sqliteTable("team_stock", { team_id: fk(() => teams.id).notNull(), item_id: fk(() => inventory_items.id).notNull(), qty: num() }, (t) => [primaryKey({ columns: [t.team_id, t.item_id] }), check("team_stock_ck", sql`${t.qty} >= 0`)]);
export const purchases = sqliteTable("purchases", {
  id: id(), created_at: ts(), supplier_id: fk(() => suppliers.id), item_id: fk(() => inventory_items.id).notNull(), qty: integer().notNull(), total_minor: integer().notNull(), purchased_on: text().notNull(), expense_id: fk(() => expenses.id), recorded_by: text(), idempotency_key: text().notNull(),
}, (t) => [uniqueIndex("purchase_idem_uq").on(t.idempotency_key), check("purchase_ck", sql`${t.qty} > 0 and ${t.total_minor} >= 0`)]);
export const stock_movements = sqliteTable("stock_movements", {
  id: id(), at: ts(), item_id: fk(() => inventory_items.id).notNull(), kind: text().notNull(), // purchase | consume | allocate | return | adjust | waste
  qty: integer().notNull(), unit_cost_minor: minor(), team_id: fk(() => teams.id), order_id: fk(() => orders.id), note: text(), actor_id: text(), idempotency_key: text().notNull(),
}, (t) => [uniqueIndex("sm_idem_uq").on(t.idempotency_key), index("sm_item_ix").on(t.item_id, t.at)]);
export const equipment = sqliteTable("equipment", {
  ...mk(), name: text().notNull(), serial: text(), status: text().notNull().default("available"), // available | assigned | maintenance | retired
  team_id: fk(() => teams.id), fleet_vehicle_id: fk(() => fleet_vehicles.id), purchased_on: text(), cost_minor: minor(), next_maintenance_on: text(), notes: text(),
});
export const equipment_assignments = sqliteTable("equipment_assignments", { id: id(), at: ts(), equipment_id: fk(() => equipment.id).notNull(), team_id: fk(() => teams.id), actor_id: text() });
export const maintenance_records = sqliteTable("maintenance_records", {
  ...mk(), equipment_id: fk(() => equipment.id).notNull(), done_on: text().notNull(), kind: text().notNull().default("service"), cost_minor: minor(), next_due_on: text(), notes: text(),
});

/* ───────────── System ───────────── */
export const notifications = sqliteTable("notifications", {
  id: id(), at: ts(), category: text().notNull(), severity: text().notNull().default("info"), user_id: fk(() => users.id), permission: text(), params: text(), link: text(), dedupe_key: text(),
}, (t) => [uniqueIndex("notif_dedupe_uq").on(t.dedupe_key), index("notif_at_ix").on(t.at)]);
export const notification_reads = sqliteTable("notification_reads", { notification_id: text().notNull().references(() => notifications.id, { onDelete: "cascade" }), user_id: text().notNull().references(() => users.id, { onDelete: "cascade" }), at: ts() }, (t) => [primaryKey({ columns: [t.notification_id, t.user_id] })]);
export const notification_prefs = sqliteTable("notification_prefs", { user_id: text().notNull().references(() => users.id, { onDelete: "cascade" }), category: text().notNull(), enabled: flag(1) }, (t) => [primaryKey({ columns: [t.user_id, t.category] })]);
export const background_jobs = sqliteTable("background_jobs", {
  id: id(), created_at: ts(), kind: text().notNull(), payload: text(), status: text().notNull().default("pending"), // pending | done | failed | dead
  attempts: num(), error: text(), finished_at: integer(), correlation_id: text(), dedupe_key: text(),
}, (t) => [uniqueIndex("jobs_dedupe_uq").on(t.dedupe_key), index("jobs_status_ix").on(t.status, t.created_at)]);
export const idempotency_keys = sqliteTable("idempotency_keys", { key: id(), created_at: ts(), user_id: text(), request_hash: text().notNull(), response: text(), status: integer() });
export const report_definitions = sqliteTable("report_definitions", {
  ...mk(), name: text().notNull(), kind: text().notNull().default("daily"), language: text().notNull().default("ar"), hour: num(21), recipients: text(), active: flag(0),
}, (t) => [check("repdef_ck", sql`${t.hour} between 0 and 23 and ${t.kind} in ('daily','weekly','monthly')`)]);
export const generated_reports = sqliteTable("generated_reports", {
  id: id(), created_at: ts(), definition_id: fk(() => report_definitions.id), kind: text().notNull(), language: text().notNull(), period_from: text().notNull(), period_to: text().notNull(), data: text().notNull(), media_id: fk(() => media_assets.id), dedupe_key: text(),
}, (t) => [uniqueIndex("genrep_uq").on(t.dedupe_key)]);
export const imports = sqliteTable("imports", {
  id: id(), created_at: ts(), kind: text().notNull(), filename: text(), status: text().notNull(), total: integer().notNull(), inserted: num(), skipped: num(), failed: num(), errors: text(), created_ids: text(), actor_id: text(), rolled_back_at: integer(),
});
export const ai_requests = sqliteTable("ai_requests", { id: id(), at: ts(), actor_id: text(), purpose: text().notNull(), provider: text().notNull(), ok: integer().notNull(), detail: text(), duration_ms: integer() }, (t) => [index("ai_at_ix").on(t.at)]);
export const request_metrics = sqliteTable("request_metrics", {
  hour: integer().notNull(), route: text().notNull(), requests: num(), errors: num(), auth_failures: num(), total_ms: num(), max_ms: num(),
}, (t) => [primaryKey({ columns: [t.hour, t.route] })]);
/** A row with ok=0 violates the check and aborts the whole D1 batch: our compare-and-set primitive. */
export const batch_guards = sqliteTable("batch_guards", { ok: integer().notNull() }, (t) => [check("batch_guard_ck", sql`${t.ok} = 1`)]);

/* ───────────── AI agent ─────────────
   Provider keys are stored only as AES-GCM ciphertext; the key that opens them is a Worker secret. Provider prices and usage are integer micro-dollars; budgets are fils. */
export const ai_connections = sqliteTable("ai_connections", {
  ...mk(), provider: text().notNull(), // openai | anthropic | gemini | workers_ai | brave | instagram | tiktok
  account: text(), external_id: text(), credential: text(), credential_hint: text(), refresh_credential: text(), client_id: text(), client_credential: text(), scopes: text(),
  status: text().notNull().default("not_connected"), // not_connected | untested | connected | error | expired
  expires_at: integer(), last_tested_at: integer(), last_error: text(), connected_by: text(), enabled: flag(1),
}, (t) => [uniqueIndex("aicon_uq").on(t.provider, t.account)]);
export const ai_oauth_states = sqliteTable("ai_oauth_states", { id: id(), created_at: ts(), connection_id: fk(() => ai_connections.id).notNull(), user_id: fk(() => users.id).notNull(), redirect_uri: text().notNull(), expires_at: integer().notNull(), used_at: integer() });
export const ai_models = sqliteTable("ai_models", {
  ...mk(), provider: text().notNull(), model: text().notNull(), label: text().notNull(), kind: text().notNull(), // text | image | video | voice
  caps: text().notNull().default("{}"), price: text(), price_source: text(), price_checked_on: text(), tier: text().notNull().default("balanced"), // economy | balanced | quality
  enabled: flag(1), available: flag(0), // available: the provider listed it for this account
  discovered_at: integer(),
}, (t) => [uniqueIndex("aimodel_uq").on(t.provider, t.model), check("aimodel_ck", sql`${t.kind} in ('text','image','video','voice') and ${t.tier} in ('economy','balanced','quality')`)]);
export const ai_conversations = sqliteTable("ai_conversations", {
  ...mk(), user_id: fk(() => users.id).notNull(), title: text().notNull(), model: text(), web: flag(0), summary: text(), summary_upto: integer(), assumptions: text().notNull().default("{}"), archived_at: integer(),
}, (t) => [index("aiconv_user_ix").on(t.user_id, t.updated_at)]);
export const ai_messages = sqliteTable("ai_messages", {
  id: id(), created_at: ts(), conversation_id: text().notNull().references(() => ai_conversations.id, { onDelete: "cascade" }), role: text().notNull(), body: text().notNull().default(""), blocks: text().notNull().default("[]"), attachments: text().notNull().default("[]"), task_id: text(), provider: text(), model: text(),
}, (t) => [index("aimsg_conv_ix").on(t.conversation_id, t.created_at), check("aimsg_ck", sql`${t.role} in ('user','assistant')`)]);
export const ai_tasks = sqliteTable("ai_tasks", {
  ...mk(), user_id: fk(() => users.id).notNull(), conversation_id: text().notNull().references(() => ai_conversations.id, { onDelete: "cascade" }), message_id: text(), goal: text().notNull(), kind: text().notNull().default("general"), language: text().notNull().default("ar"),
  provider: text(), model: text(), requested_model: text(), web: flag(0), status: text().notNull().default("created"), plan: text().notNull().default("[]"), transcript: text().notNull().default("[]"), draft: text().notNull().default(""),
  steps: num(), max_steps: num(12), spend_cap_micros: integer(), est_micros: num(), cost_micros: num(), error: text(), result: text(), cancel_requested: flag(0), lease_until: integer(), attempts: num(), started_at: integer(), finished_at: integer(), idempotency_key: text().notNull(), retry_of: text(),
}, (t) => [uniqueIndex("aitask_idem_uq").on(t.idempotency_key), index("aitask_user_ix").on(t.user_id, t.created_at), index("aitask_status_ix").on(t.status, t.lease_until), index("aitask_conv_ix").on(t.conversation_id),
  check("aitask_ck", sql`${t.status} in ('created','planning','running','waiting_approval','executing','verifying','completed','failed','cancelled')`)]);
export const ai_task_steps = sqliteTable("ai_task_steps", { id: id(), at: ts(), task_id: text().notNull().references(() => ai_tasks.id, { onDelete: "cascade" }), kind: text().notNull(), label: text().notNull(), status: text().notNull().default("done"), detail: text(), finished_at: integer() }, (t) => [index("aistep_ix").on(t.task_id, t.at)]);
export const ai_tool_calls = sqliteTable("ai_tool_calls", {
  id: id(), at: ts(), task_id: text().notNull().references(() => ai_tasks.id, { onDelete: "cascade" }), user_id: text().notNull(), call_id: text().notNull(), tool: text().notNull(), risk: text().notNull(), input: text().notNull(), output: text(), status: text().notNull().default("running"), error: text(), finished_at: integer(),
}, (t) => [uniqueIndex("aicall_uq").on(t.task_id, t.call_id), index("aicall_tool_ix").on(t.tool, t.at)]);
export const ai_artifacts = sqliteTable("ai_artifacts", {
  id: id(), created_at: ts(), user_id: fk(() => users.id).notNull(), conversation_id: text().references(() => ai_conversations.id, { onDelete: "set null" }), task_id: text(), kind: text().notNull(), title: text().notNull(), media_id: fk(() => media_assets.id), body: text(), permission: text(),
}, (t) => [index("aiart_user_ix").on(t.user_id, t.created_at)]);
export const ai_approvals = sqliteTable("ai_approvals", {
  ...mk(), action: text().notNull(), task_id: text(), conversation_id: text(), requested_by: fk(() => users.id).notNull(), reason: text(), payload: text().notNull(), payload_hash: text().notNull(), preview: text().notNull(),
  status: text().notNull().default("pending"), // pending | approved | rejected | cancelled | expired | superseded | invalidated | executing | executed | failed
  expires_at: integer().notNull(), decided_by: text(), decided_at: integer(), note: text(), approved_hash: text(), executed_at: integer(), result: text(), supersedes_id: text(),
}, (t) => [index("aiapp_status_ix").on(t.status, t.created_at), index("aiapp_task_ix").on(t.task_id)]);
/** Every request, decision and execution, append-only. */
export const ai_approval_events = sqliteTable("ai_approval_events", { id: id(), at: ts(), approval_id: text().notNull(), kind: text().notNull(), actor_id: text(), payload_hash: text().notNull(), note: text() }, (t) => [index("aiappev_ix").on(t.approval_id, t.at)]);
export const ai_usage = sqliteTable("ai_usage", {
  id: id(), at: ts(), day: text().notNull(), key: text().notNull(), user_id: text(), task_id: text(), conversation_id: text(), provider: text().notNull(), model: text().notNull(), feature: text().notNull(), // chat | image | video | voice | research | whatsapp
  status: text().notNull().default("reserved"), // reserved | settled | released | failed
  est_micros: integer(), cost_micros: integer(), estimated: flag(0), aed_rate_e4: integer().notNull(), input_tokens: num(), cached_tokens: num(), output_tokens: num(), units: real(), approval_id: text(), settled_at: integer(),
}, (t) => [uniqueIndex("aiuse_key_uq").on(t.key), index("aiuse_day_ix").on(t.day), index("aiuse_task_ix").on(t.task_id), check("aiuse_ck", sql`${t.status} in ('reserved','settled','released','failed')`)]);
export const ai_budgets = sqliteTable("ai_budgets", {
  ...mk(), scope: text().notNull(), scope_id: text().notNull().default(""), limit_minor: integer().notNull(), warn_bp: num(8000), hard: flag(1), active: flag(1), updated_by: text(),
}, (t) => [uniqueIndex("aibud_uq").on(t.scope, t.scope_id), check("aibud_ck", sql`${t.scope} in ('monthly','daily','provider','model','user','task','image','video','voice','whatsapp','research') and ${t.limit_minor} >= 0 and ${t.warn_bp} between 0 and 10000`)]);
export const ai_memory_categories = sqliteTable("ai_memory_categories", { id: id(), enabled: flag(1) });
export const ai_memories = sqliteTable("ai_memories", {
  ...mk(), category: fk(() => ai_memory_categories.id).notNull(), title: text().notNull(), body: text().notNull(), source: text().notNull().default("owner"), // owner | agent
  source_ref: text(), status: text().notNull().default("approved"), version: num(1), created_by: text(), approved_by: text(), approved_at: integer(),
}, (t) => [index("aimem_ix").on(t.status, t.category), check("aimem_ck", sql`${t.status} in ('proposed','approved','rejected','deleted')`)]);
export const ai_memory_revisions = sqliteTable("ai_memory_revisions", { id: id(), at: ts(), memory_id: fk(() => ai_memories.id).notNull(), version: integer().notNull(), title: text().notNull(), body: text().notNull(), status: text().notNull(), actor_id: text() }, (t) => [index("aimemrev_ix").on(t.memory_id, t.at)]);
export const kb_documents = sqliteTable("kb_documents", {
  ...mk(), title: text().notNull(), filename: text().notNull(), mime: text().notNull(), media_id: fk(() => media_assets.id), sha256: text().notNull(), version: num(1), replaces_id: text(), status: text().notNull().default("indexed"), // indexed | failed | replaced | deleted
  permission: text(), chunks: num(), chars: num(), retain_until: text(), uploaded_by: text(), error: text(),
}, (t) => [index("kbdoc_ix").on(t.status, t.created_at)]);
export const kb_chunks = sqliteTable("kb_chunks", { id: id(), document_id: text().notNull().references(() => kb_documents.id, { onDelete: "cascade" }), seq: integer().notNull(), locator: text().notNull(), body: text().notNull(), folded: text().notNull() }, (t) => [index("kbchunk_ix").on(t.document_id, t.seq)]);
export const creative_projects = sqliteTable("creative_projects", {
  ...mk(), user_id: fk(() => users.id).notNull(), conversation_id: text(), task_id: text(), kind: text().notNull(), title: text().notNull(), format: text().notNull().default("post"), content: text().notNull().default("{}"), version: num(1), current_asset_id: text(), archived_at: integer(),
}, (t) => [index("crea_ix").on(t.archived_at, t.updated_at), check("crea_ck", sql`${t.kind} in ('image','video','caption','calendar','brief')`)]);
export const creative_assets = sqliteTable("creative_assets", {
  id: id(), created_at: ts(), project_id: text().notNull().references(() => creative_projects.id, { onDelete: "cascade" }), project_version: integer().notNull(), kind: text().notNull(), // image | background | video | clip | voice | subtitles
  media_id: fk(() => media_assets.id).notNull(), origin: text().notNull(), // composed | provider | browser | upload
  provider: text(), model: text(), prompt: text(), width: integer(), height: integer(), duration_ms: integer(), checks: text(), created_by: text(),
}, (t) => [index("creasset_ix").on(t.project_id, t.created_at)]);
export const media_jobs = sqliteTable("media_jobs", {
  ...mk(), project_id: text().notNull().references(() => creative_projects.id, { onDelete: "cascade" }), user_id: text().notNull(), approval_id: text(), kind: text().notNull(), provider: text().notNull(), model: text().notNull(), status: text().notNull().default("queued"), // queued | submitted | done | failed | cancelled | unknown
  request: text().notNull(), provider_job_id: text(), usage_key: text().notNull(), attempts: num(), error: text(), asset_id: text(), finished_at: integer(),
}, (t) => [uniqueIndex("mediajob_uq").on(t.usage_key), index("mediajob_ix").on(t.status, t.updated_at)]);
export const social_publications = sqliteTable("social_publications", {
  ...mk(), approval_id: text().notNull(), connection_id: fk(() => ai_connections.id).notNull(), asset_id: fk(() => creative_assets.id).notNull(), project_id: text().notNull(), caption: text().notNull(), options: text().notNull().default("{}"), status: text().notNull().default("queued"), // queued | processing | published | failed | unknown
  container_id: text(), provider_ref: text(), permalink: text(), response: text(), error: text(), attempts: num(), published_at: integer(),
}, (t) => [uniqueIndex("socpub_app_uq").on(t.approval_id), index("socpub_ix").on(t.status, t.updated_at)]);
export const ai_campaigns = sqliteTable("ai_campaigns", {
  ...mk(), user_id: fk(() => users.id).notNull(), task_id: text(), conversation_id: text(), name: text().notNull(), segment: text().notNull(), template_ar: fk(() => message_templates.id), template_en: fk(() => message_templates.id), status: text().notNull().default("draft"), // draft | approved | sending | sent | cancelled
  version: num(1), eligible: num(), excluded: text().notNull().default("{}"), est_cost_micros: integer(), campaign_id: fk(() => campaigns.id), finished_at: integer(),
}, (t) => [index("aicamp_ix").on(t.status, t.created_at)]);
export const ai_campaign_recipients = sqliteTable("ai_campaign_recipients", {
  campaign_id: text().notNull().references(() => ai_campaigns.id, { onDelete: "cascade" }), customer_id: fk(() => customers.id).notNull(), language: text().notNull(), template_id: text().notNull(), body: text().notNull(), status: text().notNull().default("planned"), // planned | queued | skipped
  skip_reason: text(), message_id: text(), at: integer(),
}, (t) => [primaryKey({ columns: [t.campaign_id, t.customer_id] })]);
/** Security, connection, budget and tool events of the agent: ids and codes only, append-only. */
export const ai_events = sqliteTable("ai_events", { id: id(), at: ts(), user_id: text(), task_id: text(), kind: text().notNull(), severity: text().notNull().default("info"), code: text().notNull(), detail: text() }, (t) => [index("aiev_ix").on(t.at), index("aiev_kind_ix").on(t.kind, t.at)]);
