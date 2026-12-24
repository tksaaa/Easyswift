import { basketSchema, orderMessage, type Basket, type Priced } from "@easyswift/shared/basket";
import { computeTotals } from "@easyswift/shared/orders";
import { REF_ALPHABET } from "@easyswift/shared/talk";
import { DAY, dayOf } from "@easyswift/shared/time";
import { all, ApiError, bad, insert, one, rateLimit, uid, type Ctx } from "../lib";
import { priceItems } from "./pricing";
import { getSettings } from "./settings";

export const INTENT_DAYS = 7;
/** Prices a basket from the catalogue. Only services shown on the website can be ordered through it. */
export async function priceBasket(c: Ctx, b: Basket): Promise<Priced> {
  const day = dayOf(c.now), s = await getSettings(c.env), cats = await all(c.env, "SELECT id,name_en,name_ar FROM vehicle_categories WHERE active=1"), shown = new Map((await all(c.env, "SELECT id,kind FROM services WHERE active=1 AND is_public=1")).map((x) => [x.id as string, x.kind as string]));
  const lines: Priced["lines"] = [], raw: { unit_minor: number; qty: number; taxable: boolean }[] = [];
  for (const l of b.lines) {
    const cat = cats.find((x) => x.id === l.category_id); if (!cat) throw bad("category_not_found");
    if (!shown.has(l.service_id) || shown.get(l.service_id) === "addon" || l.addons.some((a) => shown.get(a.service_id) !== "addon")) throw bad("service_not_found");
    const [main, ...extra] = await priceItems(c, [{ service_id: l.service_id, qty: l.qty }, ...l.addons], l.category_id, day);
    raw.push(...[main!, ...extra].map((x) => ({ unit_minor: x.unit_minor as number, qty: x.qty as number, taxable: !!x.taxable })));
    lines.push({ name: { ar: main!.name_ar, en: main!.name_en }, category: { ar: cat.name_ar, en: cat.name_en }, qty: l.qty, unit_minor: main!.unit_minor, addons: extra.map((x) => ({ name: { ar: x.name_ar, en: x.name_en }, qty: x.qty, unit_minor: x.unit_minor })), total_minor: [main!, ...extra].reduce((n, x) => n + x.total_minor, 0) });
  }
  const plans: Priced["plans"] = [];
  for (const p of b.plans) {
    const x = await one(c.env, "SELECT * FROM subscription_plans WHERE id=? AND active=1", p.plan_id);
    if (!x) throw bad("plan_not_found");
    if (p.addons.some((a) => shown.get(a.service_id) !== "addon")) throw bad("service_not_found");
    // A plan covers the main wash. Extras belong to this visit, once per selected car.
    const extras = p.addons.length ? await priceItems(c, p.addons, x.vehicle_category_id, day) : [];
    raw.push(...extras.map((a) => ({ unit_minor: a.unit_minor as number, qty: a.qty as number, taxable: !!a.taxable })));
    plans.push({ name: { ar: x.name_ar, en: x.name_en }, qty: p.qty, credits: x.credits, unit_minor: x.price_minor, total_minor: x.price_minor * p.qty,
      addons: extras.map((a) => ({ name: { ar: a.name_ar, en: a.name_en }, qty: a.qty, unit_minor: a.unit_minor })) });
  }
  const t = computeTotals({ lines: raw, travel_fee_minor: 0, vat_bp: s.vat_enabled ? s.vat_bp : 0, prices_include_vat: s.prices_include_vat });
  return { lines, plans, cars: b.lines.reduce((n, l) => n + l.qty, 0) + b.plans.reduce((n, p) => n + p.qty, 0), total_minor: t.total_minor, plans_minor: plans.reduce((n, p) => n + p.total_minor, 0), vat_included: s.vat_enabled && s.prices_include_vat };
}
/** Always holds a letter, which tells it apart from an order number. */
const reference = () => { const a = REF_ALPHABET, s = [...crypto.getRandomValues(new Uint8Array(5))].map((x) => a[x % a.length]!); if (!s.some((x) => /[A-Z]/.test(x))) s[0] = "K"; return `ES-${s.join("")}`; };
/** Saves a priced basket under a reference. No customer, booking or revenue exists until that reference arrives in a WhatsApp message. */
export async function saveBasket(c: Ctx, input: unknown, ip: string) {
  await rateLimit(c.env, "basket:" + ip, 20, 600_000, c.now);
  const r = basketSchema.safeParse(input); if (!r.success) throw bad("validation", r.error.issues.slice(0, 5).map((x) => ({ path: x.path.join("."), message: x.message })));
  const b = r.data, p = await priceBasket(c, b), s = await getSettings(c.env); if (!s.whatsapp_phone) throw new ApiError(503, "whatsapp_not_connected");
  for (let i = 0; i < 5; i++) {
    const ref = reference(), message = orderMessage(p, ref, b.language, (b.language === "ar" ? s.business_name_ar : s.business_name_en) as string);
    const n = (await insert(c.env, "booking_intents", { id: uid("int"), created_at: c.now, ref, basket: JSON.stringify(b), message, language: b.language, cars: p.cars, total_minor: p.total_minor, plans_minor: p.plans_minor, expires_at: c.now + INTENT_DAYS * DAY }, "ON CONFLICT DO NOTHING").run()).meta.changes;
    if (n) return { ref, message, url: `https://wa.me/${String(s.whatsapp_phone).replace(/\D/g, "")}?text=${encodeURIComponent(message)}`, total_minor: p.total_minor + p.plans_minor };
  }
  throw new ApiError(503, "try_again");
}
