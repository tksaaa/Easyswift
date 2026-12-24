import { z } from "zod";
/** What the website may send: ids and quantities. A price or a name sent along is ignored, because the server looks both up. */
const id = z.string().min(1).max(60).regex(/^[\w-]+$/), qty = z.number().int().min(1).max(20);
const addons = z.array(z.object({ service_id: id, qty })).max(20).default([]);
export const basketSchema = z.object({
  language: z.enum(["ar", "en"]).default("ar"),
  lines: z.array(z.object({ service_id: id, category_id: id, qty, addons })).max(20).default([]),
  plans: z.array(z.object({ plan_id: id, qty: qty.max(5), addons })).max(5).default([]),
}).refine((b) => b.lines.length + b.plans.length > 0, "empty")
  .refine((b) => [...b.lines, ...b.plans].reduce((n, l) => n + l.qty, 0) <= 20, "too_many_vehicles")
  .refine((b) => [...b.lines, ...b.plans].every((l) => l.addons.every((a) => a.qty <= l.qty) && new Set(l.addons.map((a) => a.service_id)).size === l.addons.length), "addon_qty");
export type Basket = z.output<typeof basketSchema>;
export interface Named { ar: string; en: string }
export interface PricedLine { name: Named; category: Named; qty: number; unit_minor: number; addons: { name: Named; qty: number; unit_minor: number }[]; total_minor: number }
export interface PricedPlan { addons: PricedLine["addons"]; name: Named; qty: number; credits: number; unit_minor: number; total_minor: number }
export interface Priced { lines: PricedLine[]; plans: PricedPlan[]; cars: number; total_minor: number; plans_minor: number; vat_included: boolean }

const aed = (m: number, l: "ar" | "en") => { const n = (m / 100).toFixed(m % 100 ? 2 : 0); return l === "ar" ? `${n} درهم` : `AED ${n}`; };
/** The message the customer sends. It is written once, on the server, and compared with what arrives. */
export function orderMessage(p: Priced, ref: string, l: "ar" | "en", brand: string): string {
  const ar = l === "ar", many = p.lines.length > 1, out = [ar ? `السلام عليكم، أريد حجز غسيل من ${brand}.` : `Hello, I would like to book a wash with ${brand}.`, ar ? `رقم الطلب: ${ref}` : `Request number: ${ref}`];
  p.lines.forEach((x, i) => {
    out.push("", `${many ? `${i + 1}) ` : ""}${ar ? "الخدمة" : "Service"}: ${x.name[l]}`, `${ar ? "نوع السيارة" : "Car type"}: ${x.category[l]}`, `${ar ? "عدد السيارات" : "Number of cars"}: ${x.qty}`);
    if (x.addons.length) out.push(ar ? "الإضافات:" : "Extras:", ...x.addons.map((a) => `- ${a.name[l]}${x.qty > 1 ? ` × ${a.qty}` : ""}`));
    out.push(`${ar ? "المجموع" : "Subtotal"}: ${aed(x.total_minor, l)}`);
  });
  for (const x of p.plans) {
    out.push("", `${ar ? "الاشتراك" : "Subscription"}: ${x.name[l]}${x.qty > 1 ? ` × ${x.qty}` : ""}`, ar ? `عدد الغسلات: ${x.credits} لسيارة واحدة` : `Washes: ${x.credits} for one car`, `${ar ? "السعر" : "Price"}: ${aed(x.total_minor, l)}`);
    if (x.addons.length) out.push(ar ? "إضافات الغسلة الأولى:" : "First-wash extras:", ...x.addons.map((a) => `- ${a.name[l]} × ${a.qty} · ${aed(a.unit_minor * a.qty, l)}`));
  }
  const total = aed(p.total_minor + p.plans_minor, l);
  out.push("", ar ? `الإجمالي: ${total}${p.vat_included ? " شامل ضريبة القيمة المضافة" : ""}.` : `Total: ${total}${p.vat_included ? " including VAT" : ""}.`, ar ? "رسوم التنقل تحدد حسب الموقع." : "The travel fee depends on the location.", ar ? "أرجو تحديد أقرب موعد متاح." : "Please tell me the nearest available time.");
  return out.join("\n");
}
