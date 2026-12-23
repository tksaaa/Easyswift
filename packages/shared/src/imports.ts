export type ImportType = "text" | "phone" | "aed" | "date" | "time" | "int" | "real" | "customer" | "service" | "category" | "expense" | "status" | "method";
interface Col { key: string; type: ImportType; required?: boolean; sample: string }
const f = (key: string, type: ImportType, sample: string, required = false): Col => ({ key, type, sample, required });
const who = f("customer_phone", "customer", "0500000001", true);
export const IMPORTS = {
  customers: [f("name", "text", "Sample Customer", true), f("phone", "phone", "0500000001", true), f("language", "text", "ar"), f("source", "text", "whatsapp"), f("notes", "text", "")],
  vehicles: [who, f("make", "text", "Toyota", true), f("model", "text", "Prado"), f("category", "category", "SUV"), f("color", "text", "white"), f("plate", "text", "")],
  addresses: [who, f("label", "text", "Home", true), f("address", "text", "Sample street"), f("lat", "real", "24.2075"), f("lng", "real", "55.7447")],
  services: [f("name_en", "text", "Sample wash", true), f("name_ar", "text", "غسيل تجريبي", true), f("duration_min", "int", "45"), f("price", "aed", "50.00")],
  employees: [f("name", "text", "Sample Employee", true), f("phone", "phone", "0500000002"), f("job_title", "text", "Washer"), f("hired_on", "date", "2026-01-01")],
  orders: [f("external_ref", "text", "OLD-1001", true), who, f("service", "service", "Sample wash", true), f("date", "date", "2026-01-15", true), f("time", "time", "16:30"), f("status", "status", "completed", true), f("total", "aed", "50.00", true), f("address", "text", ""), f("lat", "real", ""), f("lng", "real", ""), f("notes", "text", "")],
  payments: [f("order_ref", "text", "OLD-1001", true), f("amount", "aed", "50.00", true), f("method", "method", "cash", true), f("date", "date", "2026-01-15", true), f("reference", "text", "")],
  expenses: [f("category", "expense", "Fuel", true), f("amount", "aed", "120.00", true), f("date", "date", "2026-01-15", true), f("method", "method", "cash"), f("description", "text", "")],
} satisfies Record<string, Col[]>;
export type ImportKind = keyof typeof IMPORTS;
export const IMPORT_KINDS = Object.keys(IMPORTS) as ImportKind[];
