/** The owner alone approves what the AI agent sends or publishes and connects its accounts. "ai.approve" can be given to a custom role later. */
/** Permission catalogue and the default role matrix. The backend enforces these; the UI only mirrors them. */
export const PERMISSIONS = [
  "dashboard.read", "orders.read", "orders.write", "orders.override", "dispatch.write",
  "customers.read", "customers.write", "customers.merge", "data.export", "data.erase", "data.import",
  "whatsapp.read", "whatsapp.write", "geo.read", "geo.write", "workforce.read", "workforce.write",
  "finance.read", "finance.write", "finance.refund", "catalog.read", "catalog.write",
  "analytics.read", "inventory.read", "inventory.write", "growth.read", "growth.write", "ai.use", "ai.approve", "ai.manage", "orders.travel_fee",
  "reports.read", "reports.write", "settings.read", "settings.write", "users.manage", "audit.read", "system.read", "team.portal",
] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const ROLES = ["owner", "administrator", "operations_manager", "dispatcher", "customer_support", "finance_manager", "employee", "analyst"] as const;
export type Role = (typeof ROLES)[number];

const ops: Permission[] = ["dashboard.read", "orders.read", "orders.write", "dispatch.write", "customers.read", "customers.write", "whatsapp.read", "whatsapp.write", "geo.read", "workforce.read", "catalog.read"];
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  administrator: PERMISSIONS.filter((p) => !["data.erase", "ai.approve", "ai.manage"].includes(p)),
  operations_manager: [...ops, "orders.override", "orders.travel_fee", "customers.merge", "geo.write", "workforce.write", "analytics.read", "inventory.read", "inventory.write", "growth.read", "ai.use", "reports.read"],
  dispatcher: ops.filter((p) => p !== "customers.write"),
  customer_support: ["orders.read", "orders.write", "customers.read", "customers.write", "whatsapp.read", "whatsapp.write", "catalog.read"],
  finance_manager: ["dashboard.read", "orders.read", "customers.read", "finance.read", "finance.write", "finance.refund", "catalog.read", "analytics.read", "geo.read", "workforce.read", "inventory.read", "reports.read", "reports.write"],
  employee: ["team.portal"],
  analyst: ["dashboard.read", "analytics.read", "geo.read", "reports.read"],
};

export const FEATURE_FLAGS = ["subscriptions", "loyalty", "referrals", "marketing_automation", "booking_reminders", "ai_assistant", "ai_whatsapp", "forecasting", "scheduled_reports", "report_delivery", "inventory", "recurring_bookings"] as const;
export type FeatureFlag = (typeof FEATURE_FLAGS)[number];
/** Internal tools start on; anything that messages customers or changes commercial terms starts off. */
export const FLAG_DEFAULTS: Record<FeatureFlag, boolean> = {
  subscriptions: false, loyalty: false, referrals: false, marketing_automation: false, booking_reminders: false,
  ai_assistant: false, ai_whatsapp: false, forecasting: true, scheduled_reports: true, report_delivery: false, inventory: true, recurring_bookings: true,
};
