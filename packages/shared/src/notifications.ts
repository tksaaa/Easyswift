export const NOTIFICATION_CATEGORIES = ["message", "booking", "pending", "unassigned", "upcoming", "delayed", "assignment", "cancelled", "missing_location", "out_of_coverage", "outstanding", "low_stock", "maintenance", "subscription_expiry", "integration", "job_failed", "security", "summary"] as const;
export type NotifCategory = (typeof NOTIFICATION_CATEGORIES)[number];
