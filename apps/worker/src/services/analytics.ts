import { cellToBoundary } from "h3-js";
import { fuelCostMinor } from "@easyswift/shared/geo";
import { fillDays, forecastDaily, segmentsOf, type CustomerFacts, type Segment } from "@easyswift/shared/insight";
import { addDays, DAY, dayOf, dayStart, minutesOf, rangeMs, weekday, type Range } from "@easyswift/shared/time";
import { all, can, one, type Ctx, type Row } from "../lib";
import { getSettings } from "./settings";

/* Definitions live in docs/METRICS.md. An order belongs to the day it is scheduled for (or was created, if unscheduled);
   revenue belongs to the day the service was completed and excludes VAT. */
/* A "+" keeps a condition but stops SQLite choosing its index: "completed" matches most orders, so the date index is the better start.
   YEAR does the same to the date index, because a year covers most orders and reading the table straight through is faster. */
const SVC = "COALESCE(o.scheduled_start,o.created_at)", IN = `${SVC}>=?1 AND ${SVC}<?2`, YEAR = `+${SVC}>=?1 AND +${SVC}<?2`, DONE = "+o.status='completed' AND o.completed_at>=?1 AND o.completed_at<?2";
export const REV = "(o.total_minor-o.tax_minor+o.subscription_value_minor)";
const localDay = (x: string) => `date(${x}/1000+14400,'unixepoch')`;
const ratio = (a: number, b: number) => (b ? a / b : null);

export async function kpis(c: Ctx, r: Range): Promise<Row> {
  const { start: a, end: b } = rangeMs(r), len = b - a, s = await getSettings(c.env), late = s.delay_threshold_min * 60_000, money = can(c, "finance.read");
  const [o, d, cust, ret, wf, resp] = await Promise.all([
    one(c.env, `SELECT COUNT(*) total,SUM(o.status IN ('draft','pending_confirmation')) pending,SUM(o.status='draft') new_bookings,SUM(o.status='confirmed') confirmed,SUM(o.status='scheduled') scheduled,SUM(o.status IN ('assigned','on_the_way','arrived','washing','quality_check')) active,SUM(o.status='completed') done,SUM(o.status='cancelled') cancelled,
      SUM(o.status IN ('confirmed','scheduled') AND o.employee_id IS NULL AND o.team_id IS NULL) unassigned,SUM(o.status IN ('scheduled','assigned','on_the_way') AND o.scheduled_start<?3) delayed,SUM(o.arrived_at IS NOT NULL AND o.scheduled_start IS NOT NULL) arrivals,SUM(o.arrived_at<=o.scheduled_start+?4) on_time FROM orders o WHERE ${IN}`, a, b, c.now - late, late),
    one(c.env, `SELECT COUNT(*) completed,COUNT(DISTINCT o.customer_id) customers,COALESCE(SUM(${REV}),0) revenue,AVG(CASE WHEN o.washed_at>o.started_at THEN o.washed_at-o.started_at END) service_ms,AVG(CASE WHEN o.arrived_at>o.departed_at THEN o.arrived_at-o.departed_at END) travel_ms,AVG(o.rating) rating,COUNT(o.rating) ratings,COALESCE(SUM(o.travel_distance_m),0) distance,COALESCE(SUM((SELECT SUM(i.material_cost_minor) FROM order_items i WHERE i.order_id=o.id)),0) materials FROM orders o WHERE ${DONE}`, a, b),
    one(c.env, `SELECT (SELECT COUNT(*) FROM customers WHERE status IN ('active','blocked') AND created_at<?2) total,(SELECT COUNT(*) FROM customers WHERE status IN ('active','blocked') AND created_at>=?1 AND created_at<?2) fresh,(SELECT COUNT(*) FROM (SELECT customer_id FROM orders o WHERE ${DONE} AND EXISTS (SELECT 1 FROM orders p WHERE p.customer_id=o.customer_id AND p.status='completed' AND p.completed_at<o.completed_at) GROUP BY customer_id)) returning_n,
      (SELECT COUNT(*) FROM (SELECT customer_id FROM orders WHERE +status='completed' AND completed_at<?2 GROUP BY customer_id HAVING COUNT(*)>=2)) repeaters,(SELECT COUNT(DISTINCT customer_id) FROM orders WHERE +status='completed' AND completed_at<?2) ever`, a, b),
    one(c.env, `SELECT COUNT(*) base,SUM(EXISTS (SELECT 1 FROM orders o WHERE o.customer_id=p.customer_id AND ${DONE})) kept FROM (SELECT DISTINCT customer_id FROM orders WHERE +status='completed' AND completed_at>=?3 AND completed_at<?1) p`, a, b, a - len),
    workforceTotals(c, r),
    responseTime(c, a, b),
  ]);
  const out: Row = {
    orders: o!.total, pending: o!.pending ?? 0, new_bookings: o!.new_bookings ?? 0, confirmed: o!.confirmed ?? 0, scheduled: o!.scheduled ?? 0, active: o!.active ?? 0, completed: d!.completed, cancelled: o!.cancelled ?? 0, unassigned: o!.unassigned ?? 0, delayed: o!.delayed ?? 0,
    completion_rate: ratio(o!.done ?? 0, (o!.done ?? 0) + (o!.cancelled ?? 0)), on_time_rate: ratio(o!.on_time ?? 0, o!.arrivals ?? 0), avg_service_min: d!.service_ms ? d!.service_ms / 60_000 : null, avg_travel_min: d!.travel_ms ? d!.travel_ms / 60_000 : null,
    customers: cust!.total, new_customers: cust!.fresh, returning_customers: cust!.returning_n, active_customers: d!.customers, retention_rate: ratio(ret!.kept ?? 0, ret!.base ?? 0), repeat_rate: ratio(cust!.repeaters, cust!.ever), satisfaction: d!.rating, ratings: d!.ratings, avg_response_min: resp, ...wf,
  };
  if (!money) return out;
  const f = await one(c.env, `SELECT (SELECT COALESCE(SUM(amount_minor),0) FROM payments WHERE received_at>=?1 AND received_at<?2) collected,(SELECT COALESCE(SUM(amount_minor),0) FROM refunds WHERE created_at>=?1 AND created_at<?2) refunds,(SELECT COALESCE(SUM(total_minor-paid_minor+refunded_minor),0) FROM orders WHERE status NOT IN ('draft','pending_confirmation','cancelled') AND payment_status IN ('unpaid','partial') AND +COALESCE(scheduled_start,created_at)<?2) outstanding,
    (SELECT COALESCE(SUM(e.amount_minor),0) FROM expenses e JOIN expense_categories k ON k.id=e.category_id WHERE e.voided_at IS NULL AND e.spent_on>=?3 AND e.spent_on<=?4 AND k.kind='direct') direct,(SELECT COALESCE(SUM(amount_minor),0) FROM expenses WHERE voided_at IS NULL AND spent_on>=?3 AND spent_on<=?4) expenses,(SELECT COALESCE(SUM(r.amount_minor),0) FROM refunds r JOIN orders o ON o.id=r.order_id WHERE o.status='completed' AND r.created_at>=?1 AND r.created_at<?2) service_refunds`, a, b, r.from, r.to);
  const fuel = s.fuel_l_per_100km && s.fuel_price_fils ? fuelCostMinor(d!.distance, s.fuel_l_per_100km, s.fuel_price_fils) : null, net = d!.revenue - f!.service_refunds;
  return { ...out, revenue_minor: d!.revenue, collected_minor: f!.collected, outstanding_minor: f!.outstanding, expenses_minor: f!.expenses, direct_expenses_minor: f!.direct, gross_profit_minor: net - f!.direct, net_profit_minor: net - f!.expenses, refunds_minor: f!.refunds, avg_order_minor: d!.completed ? d!.revenue / d!.completed : null, avg_customer_minor: d!.customers ? d!.revenue / d!.customers : null, estimated_cost_minor: fuel == null ? null : fuel + d!.materials, estimated_materials_minor: d!.materials };
}
/** Minutes from the first unanswered customer message to the next reply by a person. */
async function responseTime(c: Ctx, a: number, b: number): Promise<number | null> {
  const r = await one(c.env, `WITH m AS (SELECT conversation_id,direction,created_at,LAG(direction) OVER w prev FROM messages WHERE direction IN ('in','out') AND created_at>=?1-86400000 AND created_at<?2 WINDOW w AS (PARTITION BY conversation_id ORDER BY created_at,rowid)) SELECT AVG(reply-created_at) v FROM (SELECT m.created_at,(SELECT MIN(x.created_at) FROM messages x WHERE x.conversation_id=m.conversation_id AND x.direction='out' AND x.created_at>=m.created_at) reply FROM m WHERE m.direction='in' AND (m.prev IS NULL OR m.prev='out') AND m.created_at>=?1) WHERE reply IS NOT NULL`, a, b);
  return r?.v == null ? null : r.v / 60_000;
}
async function shiftMinutes(c: Ctx, r: Range) {
  const m = new Map<string, number>(), days = Array.from({ length: Math.round((dayStart(r.to) - dayStart(r.from)) / DAY) + 1 }, (_, i) => weekday(addDays(r.from, i)));
  for (const s of await all(c.env, "SELECT * FROM employee_schedules")) m.set(s.employee_id, (m.get(s.employee_id) ?? 0) + days.filter((d) => d === s.weekday).length * Math.max(0, minutesOf(s.end_time, true) - minutesOf(s.start_time)));
  return m;
}
async function workforceTotals(c: Ctx, r: Range) {
  const w = await workforce(c, r), t = await one(c.env, "SELECT (SELECT COUNT(*) FROM employees WHERE status='active') active_employees,(SELECT COUNT(*) FROM employees e WHERE status='active' AND available=1 AND NOT EXISTS (SELECT 1 FROM employee_availability a WHERE a.employee_id=e.id AND a.date_from<=?1 AND a.date_to>=?1)) available_employees,(SELECT COUNT(*) FROM teams WHERE active=1) active_teams,(SELECT COALESCE(SUM(daily_capacity),0) FROM teams WHERE active=1 AND available=1) team_capacity", dayOf(c.now));
  const shift = w.employees.reduce((s, e) => s + (e.shift_min ?? 0), 0), busy = w.employees.reduce((s, e) => s + (e.shift_min ? e.busy_min : 0), 0);
  return { ...t, utilization: ratio(busy, shift), orders_per_team: t!.active_teams ? w.teams.reduce((s, x) => s + x.completed, 0) / t!.active_teams : null };
}
export async function workforce(c: Ctx, r: Range) {
  const { start: a, end: b } = rangeMs(r), late = (await getSettings(c.env)).delay_threshold_min * 60_000, shift = await shiftMinutes(c, r), money = can(c, "finance.read");
  const cols = `COUNT(o.id) assigned,COALESCE(SUM(o.status='completed'),0) completed,COALESCE(SUM(o.status='cancelled'),0) cancelled,AVG(CASE WHEN o.washed_at>o.started_at THEN (o.washed_at-o.started_at)/60000.0 END) avg_service_min,AVG(CASE WHEN o.arrived_at>o.departed_at THEN (o.arrived_at-o.departed_at)/60000.0 END) avg_travel_min,COALESCE(SUM(o.arrived_at<=o.scheduled_start+?3),0) on_time,COALESCE(SUM(o.arrived_at IS NOT NULL),0) arrivals,AVG(o.rating) rating,COUNT(o.rating) ratings,COALESCE(SUM(CASE WHEN o.status='completed' THEN ${REV} END),0) revenue_minor,
    COALESCE(SUM(CASE WHEN o.status='completed' THEN (o.scheduled_end-o.scheduled_start)/60000 END),0) planned_min,COALESCE(SUM(CASE WHEN o.status='completed' AND o.completed_at>COALESCE(o.departed_at,o.started_at) THEN (o.completed_at-COALESCE(o.departed_at,o.started_at))/60000 END),0) busy_min`;
  const [emp, teams] = await Promise.all([
    all(c.env, `WITH w AS MATERIALIZED (SELECT o.id,o.employee_id,o.team_id FROM orders o WHERE ${IN}), who AS (SELECT employee_id eid,id oid FROM w WHERE employee_id IS NOT NULL UNION ALL SELECT m.employee_id,w.id FROM w JOIN team_members m ON m.team_id=w.team_id WHERE w.employee_id IS NULL)
      SELECT e.id,e.name,e.status,${cols} FROM employees e LEFT JOIN who ON who.eid=e.id LEFT JOIN orders o ON o.id=who.oid WHERE e.status<>'terminated' GROUP BY e.id ORDER BY completed DESC,e.name`, a, b, late),
    all(c.env, `SELECT t.id,t.name,t.daily_capacity,${cols} FROM teams t LEFT JOIN orders o ON o.team_id=t.id AND ${IN} WHERE t.active=1 GROUP BY t.id ORDER BY completed DESC,t.name`, a, b, late),
  ]);
  const fin = (x: Row): Row => { const y: Row = { ...x, on_time_rate: ratio(x.on_time, x.arrivals), completion_rate: ratio(x.completed, x.completed + x.cancelled), shift_min: shift.get(x.id) ?? null, utilization: shift.get(x.id) ? x.busy_min / shift.get(x.id)! : null, service_index: x.avg_service_min && x.completed ? x.avg_service_min / (x.planned_min / x.completed || 1) : null }; if (!money) delete y.revenue_minor; return y; };
  return { employees: emp.map(fin), teams: teams.map(fin) };
}
export async function capacityToday(c: Ctx) {
  const a = dayStart(dayOf(c.now));
  return (await all(c.env, "SELECT t.id,t.name,t.daily_capacity,(SELECT COALESCE(SUM(o.vehicle_count),0) FROM orders o WHERE o.team_id=t.id AND o.status<>'cancelled' AND o.scheduled_start>=?1 AND o.scheduled_start<?2) booked FROM teams t WHERE t.active=1 AND t.available=1", a, a + DAY)).map((t) => ({ ...t, free: Math.max(0, t.daily_capacity - t.booked) })) as Row[];
}

export async function trends(c: Ctx, r: Range, bucket: "day" | "week" | "month") {
  const { start: a, end: b } = rangeMs(r), money = can(c, "finance.read"), key = (d: string) => (bucket === "month" ? d.slice(0, 7) : bucket === "week" ? addDays(d, -((weekday(d) + 6) % 7)) : d);
  const [o, d, n, p, e, refunds] = await Promise.all([
    all(c.env, `SELECT ${localDay(SVC)} day,COUNT(*) orders,SUM(o.status='cancelled') cancelled FROM orders o WHERE ${IN} GROUP BY day`, a, b), all(c.env, `SELECT ${localDay("o.completed_at")} day,COUNT(*) completed,SUM(${REV}) revenue_minor FROM orders o WHERE ${DONE} GROUP BY day`, a, b),
    all(c.env, `SELECT ${localDay("created_at")} day,COUNT(*) new_customers FROM customers WHERE status<>'merged' AND created_at>=?1 AND created_at<?2 GROUP BY day`, a, b),
    money ? all(c.env, `SELECT ${localDay("received_at")} day,SUM(amount_minor) collected_minor FROM payments WHERE received_at>=?1 AND received_at<?2 GROUP BY day`, a, b) : [], money ? all(c.env, "SELECT spent_on day,SUM(amount_minor) expenses_minor FROM expenses WHERE voided_at IS NULL AND spent_on>=? AND spent_on<=? GROUP BY day", r.from, r.to) : [],
    money ? all(c.env, `SELECT ${localDay("r.created_at")} day,SUM(r.amount_minor) service_refunds_minor
      FROM refunds r JOIN orders o ON o.id=r.order_id
      WHERE o.status='completed' AND r.created_at>=?1 AND r.created_at<?2 GROUP BY day`, a, b) : [],
  ]);
  const zero = (): Row => ({ orders: 0, cancelled: 0, completed: 0, new_customers: 0, ...(money ? { revenue_minor: 0, collected_minor: 0, expenses_minor: 0, service_refunds_minor: 0 } : {}) }), m = new Map<string, Row>();
  for (let x = r.from; x <= r.to; x = addDays(x, 1)) if (!m.has(key(x))) m.set(key(x), zero());
  for (const row of [...o, ...d, ...n, ...p, ...e, ...refunds]) { const t = m.get(key(row.day)); if (t) for (const [k, v] of Object.entries(row)) if (k !== "day" && k in t) t[k] += v ?? 0; }
  return [...m].map(([day, v]) => ({ day, ...v, ...(money ? { profit_minor: v.revenue_minor - v.expenses_minor - v.service_refunds_minor } : {}) }));
}
export async function byService(c: Ctx, r: Range): Promise<Row[]> {
  const { start: a, end: b } = rangeMs(r);
  // Split each visit by cumulative integer shares. Adjacent boundaries cancel,
  // so the last line closes the visit to the exact fils, including zero-price lines.
  return all(c.env, `WITH lines AS (
    SELECT i.*,o.customer_id,${REV} revenue,
      CASE WHEN o.washed_at>o.started_at THEN (o.washed_at-o.started_at)/60000.0 END minutes,
      SUM(i.total_minor) OVER (PARTITION BY i.order_id) weight,
      SUM(i.total_minor) OVER (PARTITION BY i.order_id ORDER BY i.id ROWS UNBOUNDED PRECEDING) upto,
      ROW_NUMBER() OVER (PARTITION BY i.order_id ORDER BY i.id) pos
    FROM orders o JOIN order_items i ON i.order_id=o.id WHERE ${DONE}
  )
  SELECT service_id id,MAX(kind) kind,MAX(name_en) name_en,MAX(name_ar) name_ar,SUM(qty) orders,
    SUM(CASE WHEN weight=0 THEN CASE WHEN pos=1 THEN revenue ELSE 0 END
      ELSE (upto*revenue)/weight - ((upto-total_minor)*revenue)/weight END) revenue_minor,
    AVG(minutes) avg_service_min,COUNT(DISTINCT customer_id) customers
    FROM lines GROUP BY service_id ORDER BY revenue_minor DESC`, a, b);
}
export async function breakdowns(c: Ctx, r: Range) {
  const { start: a, end: b } = rangeMs(r), money = can(c, "finance.read"), strip = (x: Row[]) => (money ? x : x.map(({ revenue_minor: _r, ...y }) => y));
  const [services, cancel, sources, methods, exp] = await Promise.all([
    byService(c, r), all(c.env, `SELECT COALESCE(NULLIF(trim(o.cancel_reason),''),'—') name,COUNT(*) orders FROM orders o WHERE o.status='cancelled' AND ${IN} GROUP BY name ORDER BY orders DESC LIMIT 8`, a, b), all(c.env, `SELECT o.source name,COUNT(*) orders FROM orders o WHERE ${IN} GROUP BY o.source ORDER BY orders DESC`, a, b),
    money ? all(c.env, "SELECT method name,COUNT(*) payments,SUM(amount_minor) amount_minor FROM payments WHERE received_at>=? AND received_at<? GROUP BY method ORDER BY amount_minor DESC", a, b) : [], money ? all(c.env, "SELECT k.name_en,k.name_ar,k.kind,SUM(e.amount_minor) amount_minor FROM expenses e JOIN expense_categories k ON k.id=e.category_id WHERE e.voided_at IS NULL AND e.spent_on>=? AND e.spent_on<=? GROUP BY k.id ORDER BY amount_minor DESC", r.from, r.to) : [],
  ]);
  return { services: strip(services), addons: strip(services.filter((x) => x.kind === "addon")), cancel_reasons: cancel, sources, payment_methods: methods, expenses: exp };
}
export const peak = (c: Ctx, r: Range, zone?: string) => { const { start: a, end: b } = rangeMs(r); return all<{ weekday: number; hour: number; orders: number }>(c.env, `SELECT CAST(strftime('%w',${SVC}/1000+14400,'unixepoch') AS INT) weekday,CAST(strftime('%H',${SVC}/1000+14400,'unixepoch') AS INT) hour,COUNT(*) orders FROM orders o WHERE ${IN} AND o.status<>'cancelled' AND (?3 IS NULL OR o.zone_id=?3) GROUP BY 1,2`, a, b, zone ?? null); };

/* ── Geography ── */
export async function byArea(c: Ctx, dim: "zone" | "district", r: Range, prev: Range): Promise<Row[]> {
  const { start: a, end: b } = rangeMs(r), p = rangeMs(prev), col = `${dim}_id`, table = dim + "s", s = await getSettings(c.env), money = can(c, "finance.read");
  const rows = await all(c.env, `SELECT k.id,k.name_en,k.name_ar,${dim === "zone" ? "k.color,k.active,k.approved," : ""}COUNT(o.id) orders,COALESCE(SUM(o.status='completed'),0) completed,COALESCE(SUM(o.status='cancelled'),0) cancelled,COUNT(DISTINCT o.customer_id) customers,COALESCE(SUM(CASE WHEN o.status='completed' THEN ${REV} END),0) revenue_minor,
    AVG(CASE WHEN o.washed_at>o.started_at THEN (o.washed_at-o.started_at)/60000.0 END) avg_service_min,AVG(o.travel_distance_m) avg_travel_m,AVG(CASE WHEN o.arrived_at>o.departed_at THEN (o.arrived_at-o.departed_at)/60000.0 ELSE o.travel_duration_s/60.0 END) avg_travel_min,COALESCE(SUM(o.travel_distance_m),0) distance_m,COALESCE(SUM(CASE WHEN o.status='completed' THEN (SELECT SUM(i.material_cost_minor) FROM order_items i WHERE i.order_id=o.id) END),0) materials_minor,
    (SELECT COUNT(DISTINCT x.customer_id) FROM orders x WHERE x.${col}=k.id AND x.status='completed' AND x.completed_at>=?1 AND x.completed_at<?2 AND EXISTS (SELECT 1 FROM orders y WHERE y.customer_id=x.customer_id AND y.status='completed' AND y.completed_at<x.completed_at)) returning_customers,
    (SELECT COUNT(*) FROM orders q WHERE q.${col}=k.id AND COALESCE(q.scheduled_start,q.created_at)>=?3 AND COALESCE(q.scheduled_start,q.created_at)<?4) previous_orders,
    (SELECT COALESCE(SUM(e.amount_minor),0) FROM expenses e WHERE e.voided_at IS NULL AND e.${col}=k.id AND e.spent_on>=?5 AND e.spent_on<=?6) expenses_minor
    FROM ${table} k LEFT JOIN orders o ON o.${col}=k.id AND ${IN} WHERE ${dim === "zone" ? "(k.deleted_at IS NULL OR o.id IS NOT NULL)" : "k.active=1"} GROUP BY k.id ORDER BY orders DESC,k.name_en`, a, b, p.start, p.end, r.from, r.to);
  const [hours, svc] = await Promise.all([
    all(c.env, `SELECT o.${col} id,CAST(strftime('%H',${SVC}/1000+14400,'unixepoch') AS INT) hour,COUNT(*) n FROM orders o WHERE ${IN} AND o.${col} IS NOT NULL AND o.status<>'cancelled' GROUP BY 1,2 ORDER BY n DESC`, a, b),
    all(c.env, `SELECT o.${col} id,i.name_en,i.name_ar,COUNT(*) n FROM orders o JOIN order_items i ON i.order_id=o.id WHERE ${IN} AND o.${col} IS NOT NULL AND i.kind<>'addon' GROUP BY 1,i.service_id ORDER BY n DESC`, a, b)]);
  return rows.map((x) => {
    const litres = s.fuel_l_per_100km ? (x.distance_m / 100_000) * s.fuel_l_per_100km : null, fuel = litres != null && s.fuel_price_fils ? Math.round(litres * s.fuel_price_fils) : null, top = svc.find((v) => v.id === x.id);
    const out: Row = { ...x, avg_order_minor: x.completed ? x.revenue_minor / x.completed : null, growth: x.previous_orders ? (x.orders - x.previous_orders) / x.previous_orders : null, peak_hour: hours.find((h) => h.id === x.id)?.hour ?? null, top_service_en: top?.name_en ?? null, top_service_ar: top?.name_ar ?? null, retention: ratio(x.returning_customers, x.customers), fuel_litres: litres, fuel_cost_minor: fuel, contribution_minor: x.revenue_minor - x.expenses_minor, estimated_contribution_minor: x.revenue_minor - (fuel ?? 0) - x.materials_minor };
    if (!money) for (const k of Object.keys(out)) if (k.endsWith("_minor")) delete out[k];
    return out;
  });
}
export const HEAT = ["orders", "revenue", "contribution", "customers", "returning"] as const;
/** Hexagon totals. Cells with very few customers are withheld, so a single home cannot be read off the map. */
export async function heatmap(c: Ctx, r: Range, metric: (typeof HEAT)[number], service?: string) {
  const { start: a, end: b } = rangeMs(r), s = await getSettings(c.env), k = s.min_cell_customers, fuel = s.fuel_l_per_100km && s.fuel_price_fils ? (s.fuel_l_per_100km * s.fuel_price_fils) / 100_000 : 0;
  const val = { orders: "COUNT(*)", customers: "COUNT(DISTINCT o.customer_id)", returning: "COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM orders y WHERE y.customer_id=o.customer_id AND y.status='completed' AND y.completed_at<o.created_at) THEN o.customer_id END)", revenue: `COALESCE(SUM(CASE WHEN o.status='completed' THEN ${REV} END),0)`, contribution: `COALESCE(SUM(CASE WHEN o.status='completed' THEN ${REV}-COALESCE(o.travel_distance_m,0)*${fuel}-(SELECT COALESCE(SUM(material_cost_minor),0) FROM order_items i WHERE i.order_id=o.id) END),0)` }[metric];
  const rows = await all(c.env, `SELECT o.h3,${val} v,COUNT(DISTINCT o.customer_id) people,COUNT(*) n FROM orders o WHERE ${IN} AND o.h3 IS NOT NULL AND o.status<>'cancelled' AND (?3 IS NULL OR EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.service_id=?3)) GROUP BY o.h3`, a, b, service ?? null), shown = rows.filter((x) => x.people >= k);
  return { type: "FeatureCollection", withheld: rows.length - shown.length, minimum: k, max: Math.max(0, ...shown.map((x) => x.v)), features: shown.map((x) => { const ring = cellToBoundary(x.h3, true); if (ring[0]![0] !== ring.at(-1)![0] || ring[0]![1] !== ring.at(-1)![1]) ring.push(ring[0]!); return { type: "Feature", properties: { value: Math.round(x.v), orders: x.n }, geometry: { type: "Polygon", coordinates: [ring] } }; }) };
}
export async function coverageGaps(c: Ctx, r: Range) {
  const { start: a, end: b } = rangeMs(r);
  return { outside: await all(c.env, `SELECT d.id,d.name_en,d.name_ar,COUNT(*) orders,COUNT(DISTINCT o.customer_id) customers,SUM(o.status='cancelled') cancelled FROM orders o LEFT JOIN districts d ON d.id=o.district_id WHERE ${IN} AND o.coverage='outside' GROUP BY o.district_id ORDER BY orders DESC`, a, b), unlocated: (await one(c.env, `SELECT COUNT(*) n FROM orders o WHERE ${IN} AND o.lat IS NULL AND o.status<>'cancelled'`, a, b))!.n };
}
/** Rules with visible evidence. Below the minimum sample nothing is recommended. */
export async function recommendations(c: Ctx, r: Range, prev: Range): Promise<Row[]> {
  const [zones, districts, staff, gaps] = await Promise.all([byArea(c, "zone", r, prev), byArea(c, "district", r, prev), all(c.env, "SELECT z.id,(SELECT COUNT(*) FROM teams t WHERE t.zone_id=z.id AND t.active=1) teams,(SELECT COALESCE(SUM(daily_capacity),0) FROM teams t WHERE t.zone_id=z.id AND t.active=1) capacity FROM zones z"), coverageGaps(c, r)]);
  const out: Row[] = [], days = Math.round((dayStart(r.to) - dayStart(r.from)) / DAY) + 1, push = (kind: string, x: Row, reason: string, evidence: Row, basis = "actual") => out.push({ kind, id: x.id, name_en: x.name_en, name_ar: x.name_ar, reason, evidence, basis }), MIN = 10;
  const travels = zones.filter((z) => z.avg_travel_m && z.orders >= MIN).map((z) => z.avg_travel_m as number).sort((a, b) => a - b), median = travels[Math.floor(travels.length / 2)];
  for (const z of zones.filter((x) => x.orders >= MIN)) {
    const s = staff.find((x) => x.id === z.id), use = s?.capacity ? z.orders / days / s.capacity : null;
    if (!s?.teams) push("add_team", z, "no_team_based_here", { orders: z.orders }); else if (use != null && use > 0.8) push("add_team", z, "near_capacity", { capacity_used: use }, "estimate");
    if (median && z.avg_travel_m > median * 1.5) push("travel_cost", z, "long_trips", { avg_km: z.avg_travel_m / 1000, median_km: median / 1000 }, "estimate");
  }
  for (const d of districts) {
    if (d.orders >= MIN && d.growth != null && d.growth >= 0.25) push("growing", d, "demand_up", { orders: d.orders, previous: d.previous_orders, growth: d.growth });
    if (d.customers >= 5 && d.retention != null && d.retention >= 0.4 && d.orders < 30) push("marketing", d, "loyal_but_small", { customers: d.customers, retention: d.retention }); else if (d.previous_orders >= MIN && d.orders < d.previous_orders * 0.75) push("marketing", d, "demand_down", { orders: d.orders, previous: d.previous_orders });
  }
  for (const g of gaps.outside) if (g.id && g.orders >= 5) push("expand", g, "requests_outside_coverage", { orders: g.orders, customers: g.customers });
  return out;
}

/* ── Customers ── */
export async function customerFacts(c: Ctx): Promise<(CustomerFacts & Row)[]> {
  return all(c.env, `SELECT c.id,c.name,c.vip,c.created_at,c.source,COUNT(o.id) completed,COALESCE(SUM(${REV}),0) spent_minor,MAX(o.completed_at) last_completed_at,MIN(o.completed_at) first_completed_at,EXISTS (SELECT 1 FROM subscriptions s WHERE s.customer_id=c.id AND s.status='active' AND s.expires_on>=?) has_subscription FROM customers c LEFT JOIN orders o ON o.customer_id=c.id AND o.status='completed' WHERE c.status IN ('active','blocked') GROUP BY c.id`, dayOf(c.now)) as Promise<(CustomerFacts & Row)[]>;
}
export async function customerAnalytics(c: Ctx, r: Range) {
  const rules = (await getSettings(c.env)).segment_rules, money = can(c, "finance.read"), facts = await customerFacts(c), seg: Record<string, number> = {}, buyers = facts.filter((f) => f.completed > 0);
  for (const f of facts) for (const s of segmentsOf(f, c.now, rules)) seg[s] = (seg[s] ?? 0) + 1;
  const multi = buyers.filter((f) => f.completed >= 2), gap = multi.map((f) => (f.last_completed_at! - f.first_completed_at) / DAY / (f.completed - 1));
  const cohorts = await all(c.env, `WITH f AS (SELECT customer_id,MIN(completed_at) first FROM orders WHERE status='completed' GROUP BY customer_id) SELECT strftime('%Y-%m',f.first/1000+14400,'unixepoch') cohort,(CAST(strftime('%Y',o.completed_at/1000+14400,'unixepoch') AS INT)-CAST(strftime('%Y',f.first/1000+14400,'unixepoch') AS INT))*12+CAST(strftime('%m',o.completed_at/1000+14400,'unixepoch') AS INT)-CAST(strftime('%m',f.first/1000+14400,'unixepoch') AS INT) month,COUNT(DISTINCT o.customer_id) customers FROM f JOIN orders o ON o.customer_id=f.customer_id AND o.status='completed' WHERE f.first>=?1 GROUP BY 1,2 ORDER BY 1,2`, c.now - 183 * DAY);
  const { start: a, end: b } = rangeMs(r), freq = [1, 2, 3, 4, 5].map((n) => ({ name: n === 5 ? "5+" : String(n), customers: buyers.filter((f) => (n === 5 ? f.completed >= 5 : f.completed === n)).length }));
  return { segments: seg, buyers: buyers.length, repeat_rate: ratio(multi.length, buyers.length), avg_gap_days: gap.length >= 3 ? gap.reduce((s, x) => s + x, 0) / gap.length : null, at_risk: multi.filter((f, i) => (c.now - f.last_completed_at!) / DAY > Math.max(14, gap[i]! * 2)).length, frequency: freq, cohorts, sources: await all(c.env, "SELECT COALESCE(source,'unknown') name,COUNT(*) customers FROM customers WHERE status<>'merged' AND created_at>=? AND created_at<? GROUP BY 1 ORDER BY customers DESC", a, b), lifetime_value_minor: money && buyers.length >= 20 ? buyers.reduce((s, f) => s + f.spent_minor, 0) / buyers.length : null, lifetime_sample: buyers.length };
}
export async function customersInSegment(c: Ctx, segment: Segment) { const rules = (await getSettings(c.env)).segment_rules; return (await customerFacts(c)).filter((f) => segmentsOf(f, c.now, rules).includes(segment)); }

export async function communications(c: Ctx, r: Range) {
  const { start: a, end: b } = rangeMs(r);
  return { avg_response_min: await responseTime(c, a, b), totals: await one(c.env, "SELECT COALESCE(SUM(direction='in'),0) received,COALESCE(SUM(direction='out'),0) sent,COALESCE(SUM(direction='out' AND status IN ('delivered','read')),0) delivered,COALESCE(SUM(status='read'),0) read,COALESCE(SUM(status='failed'),0) failed,COUNT(DISTINCT conversation_id) conversations FROM messages WHERE direction<>'note' AND created_at>=? AND created_at<?", a, b), by_day: await all(c.env, `SELECT ${localDay("created_at")} day,SUM(direction='in') received,SUM(direction='out') sent FROM messages WHERE created_at>=? AND created_at<? GROUP BY 1 ORDER BY 1`, a, b), by_hour: await all(c.env, "SELECT CAST(strftime('%H',created_at/1000+14400,'unixepoch') AS INT) hour,COUNT(*) messages FROM messages WHERE direction='in' AND created_at>=? AND created_at<? GROUP BY 1 ORDER BY 1", a, b), drafts: (await one(c.env, "SELECT COUNT(*) n,SUM(status NOT IN ('draft','cancelled')) confirmed FROM orders WHERE source='whatsapp' AND created_at>=? AND created_at<?", a, b))! };
}
export async function marketing(c: Ctx, r: Range) {
  const { start: a, end: b } = rangeMs(r), money = can(c, "finance.read");
  const camps = await all(c.env, `SELECT k.id,k.name,k.channel,k.status,k.budget_minor,(SELECT COUNT(*) FROM campaign_attribution t JOIN orders o ON o.id=t.order_id WHERE t.campaign_id=k.id AND o.status<>'cancelled' AND o.created_at>=?1 AND o.created_at<?2) bookings,(SELECT COALESCE(SUM(${REV}),0) FROM campaign_attribution t JOIN orders o ON o.id=t.order_id WHERE t.campaign_id=k.id AND ${DONE}) revenue_minor,(SELECT COALESCE(SUM(e.amount_minor),0) FROM expenses e WHERE e.campaign_id=k.id AND e.voided_at IS NULL AND e.spent_on>=?3 AND e.spent_on<=?4) spend_minor,(SELECT COUNT(DISTINCT t.customer_id) FROM campaign_attribution t JOIN customers c ON c.id=t.customer_id WHERE t.campaign_id=k.id AND c.created_at>=?1 AND c.created_at<?2 AND NOT EXISTS (SELECT 1 FROM orders p WHERE p.customer_id=c.id AND p.created_at<t.at AND p.id<>t.order_id)) new_customers,(SELECT COUNT(*) FROM campaign_sends s WHERE s.campaign_id=k.id) sent FROM campaigns k ORDER BY k.created_at DESC`, a, b, r.from, r.to);
  const promo = await all(c.env, "SELECT p.code,p.name,COUNT(o.id) orders,COALESCE(SUM(o.discount_minor),0) discount_minor FROM promotions p LEFT JOIN orders o ON o.promotion_id=p.id AND o.status<>'cancelled' AND o.created_at>=? AND o.created_at<? GROUP BY p.id ORDER BY orders DESC LIMIT 20", a, b);
  const areas = await all(c.env, `SELECT d.id,d.name_en,d.name_ar,COUNT(DISTINCT CASE WHEN c.created_at>=?1 THEN c.id END) new_customers,COUNT(DISTINCT CASE WHEN c.created_at<?1 THEN c.id END) returning_customers FROM orders o JOIN customers c ON c.id=o.customer_id JOIN districts d ON d.id=o.district_id WHERE ${IN} AND o.status<>'cancelled' GROUP BY d.id ORDER BY new_customers DESC`, a, b);
  const attributed = (await one(c.env, "SELECT COUNT(*) total,SUM(campaign_id IS NOT NULL) attributed FROM orders WHERE status<>'cancelled' AND created_at>=? AND created_at<?", a, b))!;
  return { campaigns: camps.map((k) => (money ? { ...k, cac_minor: k.new_customers && k.spend_minor ? k.spend_minor / k.new_customers : null, profit_minor: k.revenue_minor - k.spend_minor } : { id: k.id, name: k.name, channel: k.channel, status: k.status, bookings: k.bookings, new_customers: k.new_customers, sent: k.sent })), promotions: promo, areas, attributed };
}
export async function forecast(c: Ctx, o: { zone?: string; district?: string; horizon: number }) {
  const to = addDays(dayOf(c.now), -1), first = await one(c.env, "SELECT MIN(COALESCE(scheduled_start,created_at)) v FROM orders WHERE status<>'cancelled' AND (?1 IS NULL OR zone_id=?1) AND (?2 IS NULL OR district_id=?2)", o.zone ?? null, o.district ?? null);
  const from = first?.v ? [dayOf(first.v), addDays(to, -364)].sort()[1]! : to;
  const rows = first?.v ? await all<{ day: string; value: number }>(c.env, `SELECT ${localDay(SVC)} day,COUNT(*) value FROM orders o WHERE ${YEAR} AND o.status<>'cancelled' AND (?3 IS NULL OR o.zone_id=?3) AND (?4 IS NULL OR o.district_id=?4) GROUP BY 1`, dayStart(from), dayStart(to) + DAY, o.zone ?? null, o.district ?? null) : [];
  const series = first?.v && from <= to ? fillDays(rows, from, to) : [], f = forecastDaily(series, o.horizon), cap = await one(c.env, "SELECT AVG(daily_capacity) v FROM teams WHERE active=1");
  const months = new Map<string, number>(); for (const x of series) months.set(x.day.slice(0, 7), (months.get(x.day.slice(0, 7)) ?? 0) + x.value);
  // Seasonality needs the same month in two different years; below that it is reported as unknown.
  return { ...f, history: series.slice(-56), weekly: f.ok ? Array.from({ length: Math.floor(f.points.length / 7) }, (_, i) => { const w = f.points.slice(i * 7, i * 7 + 7); return { day: w[0]!.day, mean: Math.round(w.reduce((s, x) => s + x.mean, 0)) }; }) : [], staffing: f.ok && cap?.v ? f.points.map((p) => ({ day: p.day, teams: Math.ceil(p.mean / cap.v), teams_high: Math.ceil(p.high / cap.v) })) : [], months: [...months].map(([month, orders]) => ({ month, orders })), seasonality: series.length >= 400 ? "available" : "insufficient_data" };
}
