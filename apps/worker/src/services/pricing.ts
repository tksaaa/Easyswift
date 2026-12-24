import { bad, one, type Ctx, type Row } from "../lib";
import { getSettings } from "./settings";

export interface ItemInput { service_id: string; qty: number }
/** Price valid on the service day; a price for the vehicle category beats the base price. */
export async function priceItems(c: Ctx, items: ItemInput[], categoryId: string | null, onDay: string) {
  const out: Row[] = [], standard = (await getSettings(c.env)).standard_wash_min as number;
  for (const i of items) {
    const s = await one(c.env, `SELECT s.*, (SELECT price_minor FROM service_prices p WHERE p.service_id=s.id AND (p.vehicle_category_id=?2 OR p.vehicle_category_id IS NULL) AND p.effective_from<=?3 AND (p.effective_to IS NULL OR p.effective_to>=?3)
      ORDER BY (p.vehicle_category_id IS NOT NULL) DESC, p.effective_from DESC, p.created_at DESC LIMIT 1) price FROM services s WHERE s.id=?1 AND s.active=1`, i.service_id, categoryId, onDay);
    if (!s) throw bad("service_not_found", { service_id: i.service_id });
    if (s.price == null) throw bad("price_missing", { service_id: s.id, name_en: s.name_en, name_ar: s.name_ar });
    out.push({ service_id: s.id, kind: s.kind, name_en: s.name_en, name_ar: s.name_ar, qty: i.qty, unit_minor: s.price, total_minor: s.price * i.qty, duration_min: s.duration_min || (s.kind === "addon" ? 0 : standard), taxable: s.taxable, material_cost_minor: s.material_cost_minor * i.qty });
  }
  return out;
}
