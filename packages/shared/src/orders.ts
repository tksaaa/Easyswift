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

/* ── Pricing ── */
export interface PriceLine { unit_minor: number; qty: number; taxable: boolean }
export interface PriceInput { lines: PriceLine[]; travel_fee_minor: number; discount_minor?: number; promo?: { kind: "percent" | "fixed"; value: number; min_order_minor: number } | null; vat_bp: number; prices_include_vat: boolean }
export interface PriceResult { subtotal_minor: number; travel_fee_minor: number; discount_minor: number; tax_minor: number; total_minor: number }
const isMinor = (n: number) => Number.isSafeInteger(n) && n >= 0;

export function computeTotals(i: PriceInput): PriceResult {
  for (const l of i.lines) if (!isMinor(l.unit_minor) || !Number.isInteger(l.qty) || l.qty < 1) throw new RangeError("invalid price line");
  if (!isMinor(i.travel_fee_minor) || !isMinor(i.discount_minor ?? 0) || !isMinor(i.vat_bp)) throw new RangeError("invalid amounts");
  const subtotal = i.lines.reduce((s, l) => s + l.unit_minor * l.qty, 0);
  let discount = i.discount_minor ?? 0;
  if (i.promo && subtotal >= i.promo.min_order_minor) discount += i.promo.kind === "percent" ? Math.round((subtotal * i.promo.value) / 10000) : i.promo.value;
  discount = Math.min(discount, subtotal); // travel is never discounted below cost
  const taxableSub = i.lines.reduce((s, l) => s + (l.taxable ? l.unit_minor * l.qty : 0), 0);
  const taxableDiscount = subtotal ? Math.round((discount * taxableSub) / subtotal) : 0;
  const base = taxableSub - taxableDiscount + i.travel_fee_minor;
  const net = subtotal - discount + i.travel_fee_minor;
  const tax = i.vat_bp === 0 ? 0 : i.prices_include_vat ? Math.round((base * i.vat_bp) / (10000 + i.vat_bp)) : Math.round((base * i.vat_bp) / 10000);
  return { subtotal_minor: subtotal, travel_fee_minor: i.travel_fee_minor, discount_minor: discount, tax_minor: tax, total_minor: i.prices_include_vat ? net : net + tax };
}

/* ── Calendar slots ── */
export const SLOT_MS = 15 * 60_000;
export function slotsFor(start: number, end: number): number[] {
  if (end <= start) throw new RangeError("end must be after start");
  const out: number[] = [];
  for (let s = Math.floor(start / SLOT_MS); s * SLOT_MS < end; s++) out.push(s);
  return out;
}
