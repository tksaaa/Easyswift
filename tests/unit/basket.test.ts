import { describe, expect, it } from "vitest";
import { basketSchema, orderMessage, type Priced } from "../../packages/shared/src/basket";

const line = (o = {}) => ({ service_id: "svc_full", category_id: "vcat_suv", qty: 2, addons: [{ service_id: "svc_incense", qty: 1 }], ...o });
describe("website basket", () => {
  it("accepts ids and quantities only", () => {
    const r = basketSchema.parse({ language: "ar", lines: [{ ...line(), price: 1, name: "x" }], total: 1 }); expect(JSON.stringify(r)).not.toMatch(/price|total|name/);
  });
  it("refuses an empty basket, more extras than cars, a repeated extra and more than 20 cars", () => {
    for (const bad of [{ lines: [] }, { lines: [line({ addons: [{ service_id: "svc_incense", qty: 3 }] })] }, { lines: [line({ addons: [{ service_id: "a", qty: 1 }, { service_id: "a", qty: 1 }] })] }, { lines: [line({ qty: 15, addons: [] }), line({ qty: 6, addons: [] })] }, { lines: [line({ qty: 0, addons: [] })] }]) expect(basketSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
  it("writes how many cars get each extra and never adds VAT twice", () => {
    const p: Priced = { lines: [{ name: { ar: "غسيل خارجي وداخلي", en: "Full wash" }, category: { ar: "فورويل", en: "SUV" }, qty: 2, unit_minor: 5000, addons: [{ name: { ar: "تبخير المركبة", en: "Car incense" }, qty: 1, unit_minor: 1000 }], total_minor: 11000 }], plans: [], cars: 2, total_minor: 11000, plans_minor: 0, vat_included: true };
    const ar = orderMessage(p, "ES-K2345", "ar", "إيزي سويفت"), en = orderMessage(p, "ES-K2345", "en", "EasySwift"); expect(ar).toContain("ES-K2345"); expect(ar).toContain("- تبخير المركبة × 1"); expect(ar).toContain("الإجمالي: 110 درهم شامل"); expect(en).toContain("- Car incense × 1"); expect(en).toContain("Total: AED 110 including VAT");
  });
});
