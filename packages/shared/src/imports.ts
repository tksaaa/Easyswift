export type ImportType = "text" | "phone" | "aed" | "date" | "time" | "int" | "real" | "customer" | "service" | "category" | "expense" | "status" | "method" | "plan" | "vehicle";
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
  subscriptions: [f("external_ref", "text", "SUB-101", true), who, f("vehicle", "vehicle", "A 12345", true), f("plan", "plan", "Monthly package, sedan", true), f("starts_on", "date", "2026-01-15"), f("used", "int", "2"), f("paid", "aed", "150.00"), f("method", "method", "cash")],
} satisfies Record<string, Col[]>;
export type ImportKind = keyof typeof IMPORTS;
export const IMPORT_KINDS = Object.keys(IMPORTS) as ImportKind[];

/** Column titles people actually use, so most files map themselves. Compared after folding case, spaces and Arabic letter forms. */
const WORDS: Record<string, string> = {
  name: "الاسم|اسم العميل|العميل|الاسم الكامل|customer|customer name|full name|اسم الموظف|employee", phone: "الهاتف|رقم الهاتف|الجوال|رقم الجوال|الموبايل|موبايل|رقم|mobile|phone number|contact|tel|whatsapp|واتساب", customer_phone: "الهاتف|رقم الهاتف|الجوال|رقم الجوال|الموبايل|هاتف العميل|رقم العميل|mobile|phone|phone number|customer mobile|whatsapp|واتساب",
  language: "اللغة|lang", source: "المصدر|مصدر العميل", notes: "ملاحظات|ملاحظة|الملاحظات|note|remarks|comments", make: "الشركة|نوع السيارة|السيارة|الماركة|car|brand|car make|vehicle", model: "الموديل|الطراز|car model", category: "الفئة|التصنيف|فئة السيارة|type|car type|بند المصروف|نوع المصروف|expense type", color: "اللون|colour", plate: "رقم اللوحة|اللوحة|plate number|plate no|reg no",
  label: "التسمية|اسم الموقع|location name", address: "العنوان|الموقع|المنطقة|location|area", lat: "خط العرض|latitude", lng: "خط الطول|longitude|long", name_en: "الاسم بالانجليزية|english name|service", name_ar: "الاسم بالعربية|اسم الخدمة|arabic name", duration_min: "المدة|المدة بالدقائق|duration|minutes", price: "السعر|القيمة|amount|cost", job_title: "الوظيفة|المسمى الوظيفي|position|role", hired_on: "تاريخ التعيين|hire date|joining date",
  external_ref: "رقم الطلب|المرجع|رقم الحجز|رقم الاشتراك|رقم الفاتورة|ref|reference|id|no|order no|order number|booking no|invoice no|subscription no", order_ref: "رقم الطلب|المرجع|رقم الحجز|ref|order no|order number|booking no", service: "الخدمة|نوع الخدمة|نوع الغسيل|الباقة|wash type|package", date: "التاريخ|تاريخ الطلب|تاريخ الخدمة|تاريخ الدفع|order date|service date|payment date", time: "الوقت|الساعة|order time", status: "الحالة|حالة الطلب|order status", total: "الاجمالي|المبلغ|السعر|القيمة|المجموع|amount|price|total amount|total aed",
  amount: "المبلغ|القيمة|total|value|aed", method: "طريقة الدفع|الدفع|payment method|payment|payment type", reference: "المرجع|رقم العملية|transaction id|transaction", description: "الوصف|البيان|التفاصيل|details", vehicle: "السيارة|رقم اللوحة|اللوحة|car|plate|plate number", plan: "الباقة|الاشتراك|نوع الاشتراك|package|subscription", starts_on: "تاريخ البداية|تاريخ التفعيل|بداية الاشتراك|start date|activation date", used: "المستخدم|عدد الغسلات المستخدمة|الغسلات المستخدمة|washes used|used washes|redeemed", paid: "المدفوع|المبلغ المدفوع|amount paid",
};
export const foldTitle = (s: string) => s.trim().toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[_\-.:/()#*]+/g, " ").replace(/\s+/g, " ").trim();
/** Suggests which column feeds which field. Each column is used once and a person still confirms the result. */
export function guessMapping(kind: ImportKind, head: string[]): Record<string, string> {
  const left = head.map((h) => ({ h, k: foldTitle(h) })).filter((x) => x.k), out: Record<string, string> = {}, take = (key: string, test: (k: string) => boolean) => { const i = left.findIndex((x) => test(x.k)); if (i >= 0 && !out[key]) out[key] = left.splice(i, 1)[0]!.h; };
  const defs: Col[] = IMPORTS[kind]; for (const c of defs) take(c.key, (k) => k === foldTitle(c.key));
  for (const c of defs) for (const w of (WORDS[c.key] ?? "").split("|").filter(Boolean)) take(c.key, (k) => k === foldTitle(w));
  return out;
}
/** Titles are often not on the first line of a report. The header is the first of the opening rows with the most filled cells. */
export function headerRow(rows: string[][]): number { let best = 0, n = 0; rows.slice(0, 15).forEach((r, i) => { const c = r.filter((x) => x?.trim() && !/^[\d.,\s/:-]+$/.test(x)).length; if (c > n) { n = c; best = i; } }); return best; }
/** Accepts 2026-01-15, 15/1/2026 and 15-01-2026 (day first, as written in the UAE), with or without a time after it. */
export function parseDay(s: string): string | null {
  const t = s.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)), a = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/), b = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s.*)?$/), v = a ? `${a[1]}-${a[2]}-${a[3]}` : b ? `${b[3]}-${b[2]!.padStart(2, "0")}-${b[1]!.padStart(2, "0")}` : null;
  return v && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v ? v : null;
}
