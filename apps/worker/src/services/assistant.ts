import { resolveRange } from "@easyswift/shared/time";
import { all, ApiError, can, type Ctx, type Row } from "../lib";
import { byArea, byService, capacityToday, kpis, peak, recommendations } from "./analytics";

/** The only things the assistant can do: ten read-only questions, each checked against the asker's own permissions. */
export const ASSISTANT_TOOLS = ["demand_areas", "profitable_areas", "top_services", "team_capacity", "travel_costs", "due_customers", "demand_days", "marketing_areas", "revenue_change", "team_allocation"] as const;
export type ToolId = (typeof ASSISTANT_TOOLS)[number];
const MONEY: ToolId[] = ["profitable_areas", "travel_costs", "revenue_change"];
export interface Answer { basis: "actual" | "estimate"; range: { from: string; to: string }; columns: string[]; rows: Row[]; facts: Row }

export async function runTool(c: Ctx, id: ToolId): Promise<Answer> {
  if (!can(c, "analytics.read")) throw new ApiError(403, "forbidden", { permission: "analytics.read" });
  if (MONEY.includes(id) && !can(c, "finance.read")) throw new ApiError(403, "forbidden", { permission: "finance.read" });
  if (id === "due_customers" && !can(c, "customers.read")) throw new ApiError(403, "forbidden", { permission: "customers.read" });
  const { range, previous } = resolveRange("last30", c.now), out = (basis: Answer["basis"], columns: string[], rows: Row[], facts: Row = {}): Answer => ({ basis, range, columns, rows: rows.slice(0, 10), facts: { count: rows.length, top_en: rows[0]?.name_en ?? rows[0]?.name ?? null, top_ar: rows[0]?.name_ar ?? rows[0]?.name ?? null, ...facts } });
  switch (id) {
    case "demand_areas": return out("actual", ["name", "orders", "growth"], (await byArea(c, "district", range, previous)).filter((r) => r.orders).sort((a, b) => b.orders - a.orders));
    case "profitable_areas": return out("estimate", ["name", "revenue_minor", "estimated_contribution_minor"], (await byArea(c, "district", range, previous)).filter((r) => r.completed).sort((a, b) => b.estimated_contribution_minor - a.estimated_contribution_minor));
    case "travel_costs": return out("estimate", ["name", "avg_travel_m", "fuel_cost_minor"], (await byArea(c, "zone", range, previous)).filter((r) => r.avg_travel_m).sort((a, b) => b.avg_travel_m - a.avg_travel_m));
    case "top_services": { const money = can(c, "finance.read"), r = await byService(c, range); return out("actual", money ? ["name", "orders", "revenue_minor"] : ["name", "orders"], money ? r.sort((a, b) => b.revenue_minor - a.revenue_minor) : r.sort((a, b) => b.orders - a.orders).map(({ revenue_minor: _r, ...x }) => x)); }
    case "team_capacity": return out("actual", ["name", "booked", "daily_capacity", "free"], (await capacityToday(c)).sort((a, b) => b.free - a.free));
    case "due_customers": return out("estimate", ["name", "completed", "days_since", "usual_gap_days"], await all(c.env, `SELECT * FROM (SELECT c.id,c.name,COUNT(*) completed,CAST((?1-MAX(o.completed_at))/86400000 AS INT) days_since,CAST((MAX(o.completed_at)-MIN(o.completed_at))/86400000/(COUNT(*)-1) AS INT) usual_gap_days FROM customers c JOIN orders o ON o.customer_id=c.id AND o.status='completed' WHERE c.status='active' GROUP BY c.id HAVING COUNT(*)>=2) WHERE usual_gap_days>=3 AND days_since>=usual_gap_days AND days_since<=usual_gap_days*4 ORDER BY days_since*1.0/usual_gap_days DESC LIMIT 50`, c.now));
    case "demand_days": { const p = await peak(c, range), days = Array.from({ length: 7 }, (_, d) => ({ weekday: d, orders: p.filter((x) => x.weekday === d).reduce((s, x) => s + x.orders, 0) })); return out("actual", ["weekday", "orders"], days.filter((d) => d.orders).sort((a, b) => b.orders - a.orders)); }
    case "marketing_areas": return out("estimate", ["name", "reason", "evidence"], (await recommendations(c, range, previous)).filter((r) => r.kind === "marketing"));
    case "team_allocation": return out("estimate", ["name", "reason", "evidence"], (await recommendations(c, range, previous)).filter((r) => r.kind === "add_team"));
    case "revenue_change": {
      const [a, b] = await Promise.all([kpis(c, range), kpis(c, previous)]), f = (r: Row) => ({ completed: r.completed, average: r.avg_order_minor ?? 0, revenue: r.revenue_minor }), x = f(a), y = f(b);
      // exact split: volume effect at last period's average, value effect at this period's volume
      const volume = Math.round((x.completed - y.completed) * y.average), value = x.revenue - y.revenue - volume;
      return out("actual", ["name", "current", "previous", "effect_minor"], [{ name_en: "Completed orders", name_ar: "الطلبات المكتملة", current: x.completed, previous: y.completed, effect_minor: volume }, { name_en: "Average value (AED)", name_ar: "متوسط القيمة (د.إ)", current: Math.round(x.average) / 100, previous: Math.round(y.average) / 100, effect_minor: value }], { change_minor: x.revenue - y.revenue, revenue_minor: x.revenue, previous_minor: y.revenue, top_en: Math.abs(volume) >= Math.abs(value) ? "order volume" : "average order value", top_ar: Math.abs(volume) >= Math.abs(value) ? "عدد الطلبات" : "متوسط قيمة الطلب" });
    }
  }
}
