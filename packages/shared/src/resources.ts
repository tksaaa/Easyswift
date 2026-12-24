/**
 * Declarative definitions for record types that are plain "list + form" screens.
 * The Worker derives validation, SQL access and permissions from this file and the dashboard derives
 * its tables and forms, so the two can never disagree. Anything with real rules (orders, money, stock,
 * credits, zones, messages) has its own service instead.
 */
import { z } from "zod";
import type { FeatureFlag, Permission } from "./access";
import { isDay } from "./time";
import { normalizePhone } from "./phone";

export type FieldType = "text" | "textarea" | "int" | "real" | "money" | "percent" | "bool" | "date" | "time" | "select" | "ref" | "phone" | "email" | "color" | "ts";
export interface Field {
  key: string; type: FieldType; required?: boolean; options?: readonly string[]; ref?: string; min?: number; max?: number;
  list?: boolean; readonly?: boolean; default?: string | number; filter?: boolean;
}
export interface Resource {
  name: string; read: Permission; write: Permission; flag?: FeatureFlag; fields: Field[]; search: string[]; sort: string; desc?: boolean;
  /** How rows leave the system: hard delete, switched to active=0, or never. */
  remove: "delete" | "deactivate" | "none"; label: string; create?: boolean;
}
const L = { list: true } as const, R = { required: true } as const;
const f = (key: string, type: FieldType, o: Partial<Field> = {}): Field => ({ key, type, ...o });
const names = [f("name_en", "text", { ...L, ...R }), f("name_ar", "text", { ...L, ...R })];
const active = f("active", "bool", { ...L, default: 1, filter: true });
const sort = f("sort", "int", { default: 0, min: 0, max: 9999 });
const money = (key: string, o: Partial<Field> = {}) => f(key, "money", { min: 0, ...o });

const list: Resource[] = [
  { name: "vehicle_categories", read: "catalog.read", write: "catalog.write", fields: [...names, sort, active], search: ["name_en", "name_ar"], sort: "sort", remove: "deactivate", label: "name" },
  { name: "service_categories", read: "catalog.read", write: "catalog.write", fields: [...names, sort, active], search: ["name_en", "name_ar"], sort: "sort", remove: "deactivate", label: "name" },
  { name: "services", read: "catalog.read", write: "catalog.write", search: ["name_en", "name_ar"], sort: "sort", remove: "deactivate", label: "name", fields: [
    ...names, f("kind", "select", { ...L, ...R, options: ["service", "package", "addon"], default: "service", filter: true }), f("category_id", "ref", { ...L, ref: "service_categories" }),
    f("duration_min", "int", { ...L, ...R, default: 0, min: 0, max: 1440 }), f("description_en", "textarea"), f("description_ar", "textarea"), money("material_cost_minor", { default: 0 }),
    f("taxable", "bool", { default: 1 }), f("is_public", "bool", { ...L, default: 0 }), sort, active] },
  { name: "package_items", read: "catalog.read", write: "catalog.write", search: [], sort: "created_at", desc: true, remove: "delete", label: "id", fields: [f("package_id", "ref", { ...L, ...R, ref: "services", filter: true }), f("service_id", "ref", { ...L, ...R, ref: "services" }), f("qty", "int", { ...L, ...R, default: 1, min: 1, max: 100 })] },
  { name: "service_prices", read: "catalog.read", write: "catalog.write", search: [], sort: "effective_from", desc: true, remove: "delete", label: "id", fields: [
    f("service_id", "ref", { ...L, ...R, ref: "services", filter: true }), f("vehicle_category_id", "ref", { ...L, ref: "vehicle_categories" }), money("price_minor", { ...L, ...R }), f("effective_from", "date", { ...L, ...R }), f("effective_to", "date", L)] },
  { name: "promotions", read: "growth.read", write: "growth.write", search: ["code", "name"], sort: "created_at", desc: true, remove: "deactivate", label: "code", fields: [
    f("code", "text", { ...L, ...R }), f("name", "text", { ...L, ...R }), f("kind", "select", { ...L, ...R, options: ["percent", "fixed"], default: "percent" }), f("value", "int", { ...L, ...R, min: 0 }), money("min_order_minor", { default: 0 }),
    f("max_uses", "int", { min: 1 }), f("used_count", "int", { ...L, readonly: true }), f("starts_on", "date", L), f("ends_on", "date", L), f("campaign_id", "ref", { ref: "campaigns" }), active] },
  { name: "vehicles", read: "customers.read", write: "customers.write", search: ["make", "model", "plate"], sort: "created_at", desc: true, remove: "deactivate", label: "vehicle", fields: [
    f("customer_id", "ref", { ...L, ...R, ref: "customers", filter: true }), f("make", "text", { ...L, ...R }), f("model", "text", L), f("category_id", "ref", { ...L, ref: "vehicle_categories" }), f("color", "text", L), f("plate", "text"), f("preferred_service_id", "ref", { ref: "services" }), f("notes", "textarea"), active] },
  { name: "customer_locations", read: "customers.read", write: "customers.write", search: ["label", "address"], sort: "created_at", desc: true, remove: "delete", label: "label", fields: [
    f("customer_id", "ref", { ...L, ...R, ref: "customers", filter: true }), f("label", "text", { ...L, ...R }), f("address", "text", L), f("lat", "real", { ...L, min: -90, max: 90 }), f("lng", "real", { ...L, min: -180, max: 180 }), f("source", "select", { ...L, options: ["manual_pin", "whatsapp", "map_link", "import"], default: "manual_pin" }), f("verified", "bool", { ...L, default: 0 })] },
  { name: "employees", read: "workforce.read", write: "workforce.write", search: ["name", "phone"], sort: "name", remove: "none", label: "name", fields: [
    f("name", "text", { ...L, ...R }), f("phone", "phone", L), f("email", "email"), f("job_title", "text", L), f("status", "select", { ...L, ...R, options: ["active", "on_leave", "terminated"], default: "active", filter: true }), f("zone_id", "ref", { ...L, ref: "zones" }), f("available", "bool", { ...L, default: 1 }), f("hired_on", "date"), f("notes", "textarea")] },
  { name: "teams", read: "workforce.read", write: "workforce.write", search: ["name"], sort: "name", remove: "deactivate", label: "name", fields: [
    f("name", "text", { ...L, ...R }), f("leader_id", "ref", { ...L, ref: "employees" }), f("zone_id", "ref", { ...L, ref: "zones" }), f("fleet_vehicle_id", "ref", { ...L, ref: "fleet_vehicles" }), f("daily_capacity", "int", { ...L, ...R, default: 8, min: 1, max: 100 }), f("available", "bool", { ...L, default: 1 }), active] },
  { name: "fleet_vehicles", read: "workforce.read", write: "workforce.write", search: ["name_en", "name_ar", "plate"], sort: "name_en", remove: "none", label: "name", fields: [...names, f("plate", "text", L), f("make", "text"), f("model", "text"), f("year", "int", { min: 1980, max: 2100 }), f("status", "select", { ...L, ...R, options: ["active", "maintenance", "inactive"], default: "active", filter: true }), f("registration_expires_on", "date", L), f("insurance_expires_on", "date"), f("daily_capacity", "int", { ...L, min: 1, max: 500 }), f("odometer_km", "int", { min: 0 }), f("fuel_l_per_100km", "real", { min: 0, max: 100 }), f("next_maintenance_on", "date", L), f("notes", "textarea")] },
  { name: "fleet_maintenance", read: "workforce.read", write: "workforce.write", search: ["notes"], sort: "done_on", desc: true, remove: "none", label: "id", fields: [f("fleet_vehicle_id", "ref", { ...L, ...R, ref: "fleet_vehicles", filter: true }), f("done_on", "date", { ...L, ...R }), f("kind", "select", { ...L, ...R, options: ["service", "repair", "inspection"], default: "service" }), f("odometer_km", "int", { ...L, min: 0 }), money("cost_minor", { ...L, default: 0 }), f("next_due_on", "date", L), f("notes", "textarea", L)] },
  { name: "work_breaks", read: "workforce.read", write: "workforce.write", search: ["name"], sort: "start_time", remove: "delete", label: "name", fields: [f("name", "text", { ...L, ...R }), f("team_id", "ref", { ...L, ref: "teams" }), f("start_time", "time", { ...L, ...R }), f("end_time", "time", { ...L, ...R }), active] },
  { name: "geo_rules", read: "geo.read", write: "geo.write", search: ["name_en", "name_ar"], sort: "effective_from", desc: true, remove: "deactivate", label: "name", fields: [...names, f("zone_id", "ref", { ...L, ...R, ref: "zones" }), f("min_inside", "int", { ...L, ...R, default: 1, min: 1, max: 50 }), f("min_outside", "int", { ...L, ...R, default: 3, min: 1, max: 50 }), f("effective_from", "date", { ...L, ...R }), f("effective_to", "date", L), f("allow_exceptions", "bool", { ...L, default: 1 }), f("explanation_ar", "textarea", R), f("explanation_en", "textarea", R), active] },
  { name: "team_members", read: "workforce.read", write: "workforce.write", search: [], sort: "created_at", desc: true, remove: "delete", label: "id", fields: [f("team_id", "ref", { ...L, ...R, ref: "teams", filter: true }), f("employee_id", "ref", { ...L, ...R, ref: "employees" })] },
  { name: "employee_schedules", read: "workforce.read", write: "workforce.write", search: [], sort: "weekday", remove: "delete", label: "id", fields: [f("employee_id", "ref", { ...L, ...R, ref: "employees", filter: true }), f("weekday", "select", { ...L, ...R, options: ["0", "1", "2", "3", "4", "5", "6"] }), f("start_time", "time", { ...L, ...R }), f("end_time", "time", { ...L, ...R })] },
  { name: "employee_availability", read: "workforce.read", write: "workforce.write", search: ["reason"], sort: "date_from", desc: true, remove: "delete", label: "id", fields: [f("employee_id", "ref", { ...L, ...R, ref: "employees", filter: true }), f("kind", "select", { ...L, ...R, options: ["leave", "sick", "absent", "unavailable"], default: "leave" }), f("date_from", "date", { ...L, ...R }), f("date_to", "date", { ...L, ...R }), f("reason", "text", L)] },
  { name: "districts", read: "geo.read", write: "geo.write", search: ["name_en", "name_ar"], sort: "name_en", remove: "deactivate", label: "name", fields: [...names, f("zone_id", "ref", { ...L, ref: "zones" }), f("lat", "real", { min: -90, max: 90 }), f("lng", "real", { min: -180, max: 180 }), f("source", "text", L), f("verified", "bool", { ...L, default: 0 }), active] },
  { name: "operating_regions", read: "geo.read", write: "geo.write", search: ["name_en", "name_ar"], sort: "name_en", remove: "none", label: "name", fields: [...names, f("west", "real", { ...L, ...R, min: -180, max: 180 }), f("south", "real", { ...L, ...R, min: -90, max: 90 }), f("east", "real", { ...L, ...R, min: -180, max: 180 }), f("north", "real", { ...L, ...R, min: -90, max: 90 }), f("active", "bool", { ...L, default: 0 })] },
  { name: "closures", read: "orders.read", write: "settings.write", search: ["name"], sort: "date_from", desc: true, remove: "delete", label: "name", fields: [f("name", "text", { ...L, ...R }), f("kind", "select", { ...L, ...R, options: ["holiday", "closure"], default: "holiday" }), f("date_from", "date", { ...L, ...R }), f("date_to", "date", { ...L, ...R }), f("zone_id", "ref", { ...L, ref: "zones" })] },
  { name: "recurring_bookings", read: "orders.read", write: "orders.write", flag: "recurring_bookings", search: [], sort: "next_on", remove: "deactivate", label: "id", fields: [
    f("customer_id", "ref", { ...L, ...R, ref: "customers" }), f("vehicle_id", "ref", { ref: "vehicles" }), f("location_id", "ref", { ref: "customer_locations" }), f("service_id", "ref", { ...L, ...R, ref: "services" }), f("interval_days", "int", { ...L, ...R, default: 7, min: 1, max: 365 }), f("time", "time", { ...L, ...R }), f("next_on", "date", { ...L, ...R }), f("ends_on", "date", L), active] },
  { name: "incidents", read: "orders.read", write: "orders.write", search: ["body"], sort: "created_at", desc: true, remove: "none", label: "id", fields: [f("created_at", "ts", { ...L, readonly: true }), f("order_id", "ref", { ...L, ref: "orders" }), f("employee_id", "ref", { ...L, ref: "employees" }), f("severity", "select", { ...L, ...R, options: ["low", "medium", "high"], default: "low" }), f("body", "textarea", { ...L, ...R }), f("status", "select", { ...L, ...R, options: ["open", "resolved"], default: "open", filter: true }), f("resolution", "textarea")] },
  { name: "quick_replies", read: "whatsapp.read", write: "whatsapp.write", search: ["title"], sort: "sort", remove: "deactivate", label: "title", fields: [f("title", "text", { ...L, ...R }), f("body_ar", "textarea", { ...L, ...R }), f("body_en", "textarea", { ...L, ...R }), sort, active] },
  { name: "message_templates", read: "whatsapp.read", write: "settings.write", search: ["name", "body"], sort: "name", remove: "deactivate", label: "name", fields: [f("name", "text", { ...L, ...R }), f("language", "select", { ...L, ...R, options: ["ar", "en"], default: "ar" }), f("category", "select", { ...L, ...R, options: ["utility", "marketing"], default: "utility" }), f("purpose", "select", { ...L, options: ["booking_confirmation", "booking_reminder", "invoice", "reengagement", "survey", "subscription_expiry"] }), f("body", "textarea", { ...L, ...R }), f("approval", "select", { ...L, ...R, options: ["draft", "submitted", "approved", "rejected"], default: "draft", filter: true }), active] },
  { name: "expense_categories", read: "finance.read", write: "finance.write", search: ["name_en", "name_ar"], sort: "name_en", remove: "deactivate", label: "name", fields: [...names, f("kind", "select", { ...L, ...R, options: ["direct", "operating"], default: "operating" }), active] },
  { name: "suppliers", read: "inventory.read", write: "inventory.write", flag: "inventory", search: ["name", "phone"], sort: "name", remove: "deactivate", label: "name", fields: [f("name", "text", { ...L, ...R }), f("phone", "phone", L), f("email", "email", L), f("notes", "textarea"), active] },
  { name: "inventory_items", read: "inventory.read", write: "inventory.write", flag: "inventory", search: ["name_en", "name_ar"], sort: "name_en", remove: "deactivate", label: "name", fields: [...names, f("kind", "select", { ...L, ...R, options: ["product", "chemical", "consumable", "tool"], default: "consumable", filter: true }), f("unit", "text", { ...L, ...R, default: "pcs" }), f("stock", "int", { ...L, readonly: true }), f("reorder_at", "int", { ...L, default: 0, min: 0 }), money("unit_cost_minor", { ...L, default: 0 }), f("usage_per_order", "real", { min: 0 }), f("supplier_id", "ref", { ref: "suppliers" }), active] },
  { name: "equipment", read: "inventory.read", write: "inventory.write", flag: "inventory", search: ["name", "serial"], sort: "name", remove: "none", label: "name", fields: [f("name", "text", { ...L, ...R }), f("serial", "text", L), f("status", "select", { ...L, ...R, options: ["available", "assigned", "maintenance", "retired"], default: "available", filter: true }), f("team_id", "ref", { ...L, ref: "teams" }), f("fleet_vehicle_id", "ref", { ...L, ref: "fleet_vehicles" }), f("purchased_on", "date"), money("cost_minor", { default: 0 }), f("next_maintenance_on", "date", L), f("notes", "textarea")] },
  { name: "maintenance_records", read: "inventory.read", write: "inventory.write", flag: "inventory", search: ["notes"], sort: "done_on", desc: true, remove: "none", label: "id", fields: [f("equipment_id", "ref", { ...L, ...R, ref: "equipment", filter: true }), f("done_on", "date", { ...L, ...R }), f("kind", "select", { ...L, ...R, options: ["service", "repair", "inspection"], default: "service" }), money("cost_minor", { ...L, default: 0 }), f("next_due_on", "date", L), f("notes", "textarea", L)] },
  { name: "subscription_plans", read: "growth.read", write: "growth.write", flag: "subscriptions", search: ["name_en", "name_ar"], sort: "name_en", remove: "deactivate", label: "name", fields: [...names, f("period", "select", { ...L, ...R, options: ["weekly", "monthly", "prepaid"], default: "monthly" }), f("valid_days", "int", { ...L, ...R, default: 30, min: 1, max: 730 }), f("credits", "int", { ...L, ...R, min: 1, max: 1000 }), money("price_minor", { ...L, ...R }), f("max_vehicles", "int", { ...L, default: 1, min: 1, max: 50 }), f("vehicle_category_id", "ref", { ref: "vehicle_categories" }), f("service_id", "ref", { ref: "services" }), f("cancellation_policy", "textarea"), active] },
  { name: "rewards", read: "growth.read", write: "growth.write", flag: "loyalty", search: ["name_en", "name_ar"], sort: "points", remove: "deactivate", label: "name", fields: [...names, f("points", "int", { ...L, ...R, min: 1 }), money("value_minor", { ...L, default: 0 }), active] },
  { name: "campaigns", read: "growth.read", write: "growth.write", search: ["name", "tracking_code"], sort: "created_at", desc: true, remove: "none", label: "name", fields: [f("name", "text", { ...L, ...R }), f("channel", "select", { ...L, ...R, options: ["whatsapp", "instagram", "google", "flyer", "referral", "other"], default: "whatsapp" }), f("tracking_code", "text", L), f("starts_on", "date", L), f("ends_on", "date", L), money("budget_minor", { ...L, default: 0 }), f("status", "select", { ...L, ...R, options: ["draft", "active", "ended"], default: "draft", filter: true }), f("audience", "select", { ...R, options: ["inactive", "returning", "vip", "all_consented"], default: "inactive" }), f("zone_id", "ref", { ref: "zones" }), f("template_id", "ref", { ref: "message_templates" }), f("notes", "textarea")] },
  { name: "report_definitions", read: "reports.read", write: "reports.write", flag: "scheduled_reports", search: ["name"], sort: "name", remove: "delete", label: "name", fields: [f("name", "text", { ...L, ...R }), f("kind", "select", { ...L, ...R, options: ["daily", "weekly", "monthly"], default: "daily" }), f("language", "select", { ...L, ...R, options: ["ar", "en"], default: "ar" }), f("hour", "int", { ...L, ...R, default: 21, min: 0, max: 23 }), f("recipients", "text", L), f("active", "bool", { ...L, default: 0 })] },
];
export const RESOURCES: Record<string, Resource> = Object.fromEntries(list.map((r) => [r.name, r]));
export const resource = (n: string): Resource => { const r = RESOURCES[n]; if (!r) throw new Error("unknown resource " + n); return r; };

const time = /^([01]\d|2[0-3]):[0-5]\d$/;
const blank = (v: unknown) => (v === "" || v === undefined ? null : v);
function fieldSchema(x: Field): z.ZodType {
  let s: z.ZodType;
  switch (x.type) {
    case "int": case "money": case "percent": case "ts": s = z.number().int().min(x.min ?? -9e12).max(x.max ?? 9e12); break;
    case "real": s = z.number().min(x.min ?? -1e9).max(x.max ?? 1e9); break;
    case "bool": s = z.preprocess((v) => (v === true ? 1 : v === false ? 0 : v), z.union([z.literal(0), z.literal(1)])); break;
    case "date": s = z.string().refine(isDay, "date"); break;
    case "time": s = z.string().regex(time, "time"); break;
    case "select": s = z.preprocess((v) => (typeof v === "number" ? String(v) : v), z.enum(x.options as [string, ...string[]])); break;
    case "phone": s = z.string().transform((v, c) => { const p = normalizePhone(v); if (!p) c.addIssue({ code: "custom", message: "phone" }); return p; }); break;
    case "email": s = z.email().transform((v) => v.toLowerCase()); break;
    case "color": s = z.string().regex(/^#[0-9a-f]{6}$/i); break;
    case "textarea": s = z.string().trim().max(4000); break;
    default: s = z.string().trim().max(300);
  }
  if (x.required) return x.type === "text" || x.type === "textarea" ? z.string().trim().min(1, "required").max(x.type === "text" ? 300 : 4000) : s;
  return z.preprocess(blank, s.nullable());
}
export function resourceSchema(r: Resource, partial = false) {
  const shape: Record<string, z.ZodType> = {};
  for (const x of r.fields) {
    if (x.readonly) continue;
    const s = fieldSchema(x);
    shape[x.key] = partial ? s.optional() : x.default !== undefined ? z.preprocess((v) => (v === undefined || v === null || v === "" ? x.default : v), s) : x.required ? s : s.optional();
  }
  return z.strictObject(shape);
}
