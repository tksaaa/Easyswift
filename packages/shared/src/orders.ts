export const ORDER_STATUSES = ["draft", "pending_confirmation", "confirmed", "scheduled", "assigned", "on_the_way", "arrived", "washing", "quality_check", "completed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ACTIVE_STATUSES: OrderStatus[] = ["assigned", "on_the_way", "arrived", "washing", "quality_check"];
/** Statuses that occupy a person's or team's calendar. */
export const BLOCKING_STATUSES: OrderStatus[] = [...ACTIVE_STATUSES];

const NEXT: Record<OrderStatus, readonly OrderStatus[]> = {
  draft: ["pending_confirmation", "confirmed", "cancelled"],
  pending_confirmation: ["confirmed", "cancelled"],
  confirmed: ["scheduled", "cancelled"],
  scheduled: ["assigned", "cancelled"],
  assigned: ["on_the_way", "scheduled", "cancelled"],
  on_the_way: ["arrived", "assigned", "cancelled"],
  arrived: ["washing", "cancelled"],
  washing: ["quality_check"],
  quality_check: ["completed", "washing"],
  completed: [],
  cancelled: [],
};
/** Transitions a supervisor may force, always with a reason. Completed is terminal: money and credits depend on it. */
const OVERRIDE: Partial<Record<OrderStatus, readonly OrderStatus[]>> = {
  cancelled: ["draft"], assigned: ["arrived", "washing"], on_the_way: ["washing"], arrived: ["on_the_way"], washing: ["arrived", "cancelled"], quality_check: ["cancelled"],
};
export const nextStatuses = (s: OrderStatus): readonly OrderStatus[] => NEXT[s];
export const overrideStatuses = (s: OrderStatus): readonly OrderStatus[] => OVERRIDE[s] ?? [];
export const canTransition = (from: OrderStatus, to: OrderStatus, override = false) => NEXT[from].includes(to) || (override && overrideStatuses(from).includes(to));

/** Field staff move their own job forward only; cancelling and re-planning stay with the office. */
export const FIELD_NEXT: Partial<Record<OrderStatus, OrderStatus>> = { assigned: "on_the_way", on_the_way: "arrived", arrived: "washing", washing: "quality_check", quality_check: "completed" };

export const STATUS_TIMESTAMP: Partial<Record<OrderStatus, string>> = { on_the_way: "departed_at", arrived: "arrived_at", washing: "started_at", quality_check: "washed_at", completed: "completed_at", cancelled: "cancelled_at" };

/** Map colours are defined by the brief; icons and labels always accompany them. */
export const STATUS_COLOR: Record<OrderStatus, string> = {
  draft: "#7b8494", pending_confirmation: "#2f6fd6", confirmed: "#2f6fd6", scheduled: "#7a4fc9", assigned: "#0e94ad", on_the_way: "#c79200", arrived: "#c79200", washing: "#dd6b20", quality_check: "#dd6b20", completed: "#1f8f4d", cancelled: "#cf3a3a",
};
export const PAYMENT_METHODS = ["cash", "card", "bank_transfer"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function paymentStatus(total: number, paid: number, refunded: number): "unpaid" | "partial" | "paid" | "refunded" {
  const net = paid - refunded;
  if (refunded > 0 && net === 0) return "refunded";
  if (net >= total && (total > 0 || paid > 0)) return "paid";
  return net > 0 ? "partial" : "unpaid";
}

/** How VAT applies to the travel fee. The owner decides it in settings; nothing is assumed. */
export type TravelVat = "included" | "added" | "none";
/* ── Pricing ──
   Rounding: each VAT amount is rounded once to the nearest fils, half up, on the taxable sum. Net is gross minus VAT, so the two always add up. */
export interface PriceLine { unit_minor: number; qty: number; taxable: boolean }
export interface PriceInput { lines: PriceLine[]; travel_fee_minor: number; discount_minor?: number; promo?: { kind: "percent" | "fixed"; value: number; min_order_minor: number } | null; vat_bp: number; prices_include_vat: boolean; travel_vat?: TravelVat; covered_minor?: number }
export interface PriceResult { subtotal_minor: number; travel_fee_minor: number; discount_minor: number; tax_minor: number; total_minor: number }
const isMinor = (n: number) => Number.isSafeInteger(n) && n >= 0;

export const promoDiscount = (payable: number, p: NonNullable<PriceInput["promo"]>) => (payable < p.min_order_minor ? 0 : Math.min(payable, p.kind === "percent" ? Math.round((payable * p.value) / 10000) : p.value));
export function computeTotals(i: PriceInput): PriceResult {
  for (const l of i.lines) if (!isMinor(l.unit_minor) || !Number.isInteger(l.qty) || l.qty < 1) throw new RangeError("invalid price line");
  if (!isMinor(i.travel_fee_minor) || !isMinor(i.discount_minor ?? 0) || !isMinor(i.vat_bp)) throw new RangeError("invalid amounts");
  const subtotal = i.lines.reduce((s, l) => s + l.unit_minor * l.qty, 0);
  let discount = i.discount_minor ?? 0;
  const payable = subtotal - Math.min(subtotal, i.covered_minor ?? 0);
  if (i.promo) discount += promoDiscount(payable, i.promo);
  // Washes paid for by a subscription come off first; a discount can only reduce what is left. Travel is never discounted.
  discount = Math.min(discount + (i.covered_minor ?? 0), subtotal);
  const taxableSub = i.lines.reduce((s, l) => s + (l.taxable ? l.unit_minor * l.qty : 0), 0);
  const taxableDiscount = subtotal ? Math.round((discount * taxableSub) / subtotal) : 0;
  const base = taxableSub - taxableDiscount, services = subtotal - discount, travel = i.travel_fee_minor, treat = i.travel_vat ?? (i.prices_include_vat ? "included" : "added");
  const inside = (n: number) => Math.round((n * i.vat_bp) / (10000 + i.vat_bp)), onTop = (n: number) => Math.round((n * i.vat_bp) / 10000);
  if (i.vat_bp > 0 && i.prices_include_vat === (treat === "included") && treat !== "none") { // one treatment, one rounding
    const tax = i.prices_include_vat ? inside(base + travel) : onTop(base + travel);
    return { subtotal_minor: subtotal, travel_fee_minor: travel, discount_minor: discount, tax_minor: tax, total_minor: services + travel + (i.prices_include_vat ? 0 : tax) };
  }
  const serviceTax = i.prices_include_vat ? inside(base) : onTop(base), travelTax = treat === "none" ? 0 : treat === "included" ? inside(travel) : onTop(travel);
  return { subtotal_minor: subtotal, travel_fee_minor: travel, discount_minor: discount, tax_minor: serviceTax + travelTax, total_minor: services + travel + (i.prices_include_vat ? 0 : serviceTax) + (treat === "added" ? travelTax : 0) };
}

/* ── Time on site ── */
/** Washing time of one car: its services, or the standard wash when a main service has no time of its own. Extras add nothing unless they have a time. */
export function washMinutes(items: { kind: string; qty: number; duration_min: number }[], standard: number): number {
  const sum = items.reduce((s, i) => s + (i.duration_min || (i.kind === "addon" ? 0 : standard)) * i.qty, 0);
  return sum || standard;
}
/** Cars are washed one after another unless the business says it can wash several at once. Travel is never part of this. */
export function visitMinutes(cars: number[], o: { prep_min?: number; parallel?: number } = {}): number {
  const lanes = Array.from({ length: Math.max(1, o.parallel ?? 1) }, () => 0);
  for (const m of [...cars].sort((a, b) => b - a)) { const k = lanes.indexOf(Math.min(...lanes)); lanes[k]! += m; }
  return (o.prep_min ?? 0) + Math.max(...lanes);
}

/* ── Calendar slots ── */
export const SLOT_MS = 15 * 60_000;
export function slotsFor(start: number, end: number): number[] {
  if (end <= start) throw new RangeError("end must be after start");
  const out: number[] = [];
  for (let s = Math.floor(start / SLOT_MS); s * SLOT_MS < end; s++) out.push(s);
  return out;
}
