import { addDays, DAY, dayOf, dayStart, minutesOf, rangeMs, type Range } from "@easyswift/shared/time";
import { all, can, one, type Ctx, type Row } from "../lib";
import { REV } from "./analytics";
import { getSettings } from "./settings";

/** How many cars fit in a stretch of work, when each visit also needs preparation and travel. */
export function carsThatFit(minutes: number, o: { wash_min: number; cars_per_visit: number; prep_min: number; travel_min: number; parallel?: number }) {
  const onSite = Math.ceil(o.cars_per_visit / Math.max(1, o.parallel ?? 1)) * o.wash_min; // whole rounds of washing
  const visit = onSite + o.prep_min + o.travel_min; return visit > 0 && minutes > 0 ? Math.floor((minutes / visit) * o.cars_per_visit) : 0;
}
/** Measured driving time between visits, or the planning buffer when too few trips were recorded. */
export async function planningFacts(c: Ctx) {
  const s = await getSettings(c.env), from = c.now - 90 * DAY;
  const m = (await one(c.env, "SELECT AVG(CASE WHEN arrived_at>departed_at AND arrived_at-departed_at<10800000 THEN (arrived_at-departed_at)/60000.0 END) travel,SUM(arrived_at>departed_at AND arrived_at-departed_at<10800000) trips,AVG(vehicle_count) cars,COUNT(*) visits,AVG(CASE WHEN washed_at>started_at THEN (washed_at-started_at)/60000.0/vehicle_count END) wash,SUM(washed_at>started_at) washes FROM orders WHERE +status='completed' AND completed_at>=?", from))!;
  const measured = (m.trips ?? 0) >= 20;
  return { wash_min: s.standard_wash_min as number, measured_wash_min: (m.washes ?? 0) >= 20 ? (m.wash as number) : null, travel_min: measured ? Math.max(m.travel, 5) : (s.travel_buffer_min as number), travel_measured: measured, cars_per_visit: (m.visits ?? 0) >= 20 ? Math.max(1, m.cars) : 1, visits: m.visits as number, prep_min: s.prep_min as number, parallel: s.parallel_vehicles as number, open: s.open_time as string, close: s.close_time as string };
}
/** Minutes a team can work on a day: opening hours minus breaks. A closed day has none. */
export async function workMinutes(c: Ctx, day: string, team: string | null) {
  const s = await getSettings(c.env), open = minutesOf(s.open_time), close = minutesOf(s.close_time, true);
  if (await one(c.env, "SELECT 1 x FROM closures WHERE date_from<=?1 AND date_to>=?1 AND zone_id IS NULL", day)) return { open: 0, net: 0 };
  const breaks = (await all(c.env, "SELECT start_time,end_time FROM work_breaks WHERE active=1 AND (team_id IS NULL OR team_id=?)", team)).reduce((a, b) => a + Math.max(0, Math.min(close, minutesOf(b.end_time, true)) - Math.max(open, minutesOf(b.start_time))), 0);
  return { open: Math.max(0, close - open), net: Math.max(0, close - open - breaks) };
}
/** Working days of a period and the minutes of an ordinary day, without asking the database once per day. */
async function openDays(c: Ctx, r: Range, length: number) {
  const s = await getSettings(c.env), open = minutesOf(s.open_time), close = minutesOf(s.close_time, true), shut = new Set<string>();
  for (const x of await all(c.env, "SELECT date_from,date_to FROM closures WHERE zone_id IS NULL AND date_from<=? AND date_to>=?", r.to, r.from)) for (let d: string = x.date_from < r.from ? r.from : x.date_from; d <= x.date_to && d <= r.to; d = addDays(d, 1)) shut.add(d);
  const breaks = (await all(c.env, "SELECT start_time,end_time FROM work_breaks WHERE active=1 AND team_id IS NULL")).reduce((a, b) => a + Math.max(0, Math.min(close, minutesOf(b.end_time, true)) - Math.max(open, minutesOf(b.start_time))), 0);
  return { net: Math.max(0, close - open - breaks), workdays: length - shut.size };
}
/** Capacity of each team for one day. "theoretical" is washing without a pause; "realistic" leaves room for travel, breaks and preparation. */
export async function dayCapacity(c: Ctx, day: string): Promise<Row> {
  const f = await planningFacts(c), a = dayStart(day), teams = await all(c.env, `SELECT t.id,t.name,t.daily_capacity,t.available,t.fleet_vehicle_id,v.name_en vehicle_en,v.name_ar vehicle_ar,COALESCE(v.status,'active') vehicle_status,v.daily_capacity vehicle_capacity,(SELECT COUNT(*) FROM team_members m JOIN employees e ON e.id=m.employee_id WHERE m.team_id=t.id AND e.status='active') members,
    (SELECT COALESCE(SUM(vehicle_count),0) FROM orders o WHERE o.team_id=t.id AND o.status<>'cancelled' AND o.scheduled_start>=?1 AND o.scheduled_start<?2) cars,(SELECT COUNT(*) FROM orders o WHERE o.team_id=t.id AND o.status<>'cancelled' AND o.scheduled_start>=?1 AND o.scheduled_start<?2) visits,(SELECT COALESCE(SUM(scheduled_end-scheduled_start),0)/60000 FROM orders o WHERE o.team_id=t.id AND o.status<>'cancelled' AND o.scheduled_start>=?1 AND o.scheduled_start<?2) busy_min FROM teams t LEFT JOIN fleet_vehicles v ON v.id=t.fleet_vehicle_id WHERE t.active=1 ORDER BY t.name`, a, a + DAY);
  const now = day === dayOf(c.now) ? Math.max(0, (c.now - a) / 60_000) : 0, open = minutesOf(f.open), close = minutesOf(f.close, true);
  const rows = await Promise.all(teams.map(async (t) => {
    const w = await workMinutes(c, day, t.id), usable = t.available && t.vehicle_status === "active", theoretical = usable ? Math.floor(w.open / f.wash_min) * f.parallel : 0, cap = Math.min(t.daily_capacity, t.vehicle_capacity ?? 9999);
    const realistic = usable ? Math.min(cap, carsThatFit(w.net, f)) : 0, share = now ? Math.max(0, Math.min(1, (close - Math.max(open, now)) / Math.max(1, close - open))) : day < dayOf(c.now) ? 0 : 1;
    return { ...t, work_min: w.net, theoretical, realistic, remaining: Math.max(0, Math.min(realistic - t.cars, Math.floor(realistic * share))), utilization: realistic ? t.cars / realistic : null };
  }));
  const waiting = (await one(c.env, "SELECT COALESCE(SUM(vehicle_count),0) n FROM orders WHERE team_id IS NULL AND employee_id IS NULL AND status IN ('confirmed','scheduled') AND scheduled_start>=? AND scheduled_start<?", a, a + DAY))!.n, sum = (k: string) => rows.reduce((x, r) => x + ((r as Row)[k] as number), 0);
  return { day, facts: f, teams: rows, theoretical: sum("theoretical"), realistic: sum("realistic"), booked: sum("cars") + waiting, unassigned: waiting, remaining: Math.max(0, sum("remaining") - waiting) };
}
/** What each service vehicle did and earned. Costs are the expenses recorded against it, never an estimate. */
export async function fleetPerformance(c: Ctx, r: Range): Promise<Row[]> {
  const { start: a, end: b } = rangeMs(r), money = can(c, "finance.read");
  const rows = await all(c.env, `SELECT v.*,(SELECT group_concat(t.name,'، ') FROM teams t WHERE t.fleet_vehicle_id=v.id AND t.active=1) teams,(SELECT group_concat(e.name,'، ') FROM equipment e WHERE e.fleet_vehicle_id=v.id AND e.status<>'retired') equipment,COUNT(o.id) visits,COALESCE(SUM(o.vehicle_count),0) cars,COUNT(DISTINCT o.zone_id) zones,COALESCE(SUM(o.travel_distance_m),0) distance_m,COALESCE(SUM(${REV}),0) revenue_minor,COALESCE(SUM(o.travel_fee_minor),0) travel_fee_minor,
    (SELECT COALESCE(SUM(amount_minor),0) FROM expenses e WHERE e.fleet_vehicle_id=v.id AND e.voided_at IS NULL AND e.spent_on>=?3 AND e.spent_on<=?4) expenses_minor,(SELECT COALESCE(SUM(e.amount_minor),0) FROM expenses e JOIN expense_categories k ON k.id=e.category_id WHERE e.fleet_vehicle_id=v.id AND k.code='fuel' AND e.voided_at IS NULL AND e.spent_on>=?3 AND e.spent_on<=?4) fuel_minor
    FROM fleet_vehicles v LEFT JOIN orders o ON o.fleet_vehicle_id=v.id AND +o.status='completed' AND o.completed_at>=?1 AND o.completed_at<?2 GROUP BY v.id ORDER BY v.name_en`, a, b, r.from, r.to);
  return rows.map((v) => { const x: Row = { ...v, contribution_minor: v.revenue_minor - v.expenses_minor }; if (!money) for (const k of Object.keys(x)) if (k.endsWith("_minor")) delete x[k]; return x; });
}
/** Numbers the owner asked to see separately: cars are not bookings, VAT is not revenue, and exceptions are not normal visits. */
export async function businessKpis(c: Ctx, r: Range): Promise<Row> {
  const { start: a, end: b } = rangeMs(r), money = can(c, "finance.read"), length = Math.round((dayStart(r.to) - dayStart(r.from)) / DAY) + 1;
  const [d, o, subs, vat, today, facts] = await Promise.all([
    one(c.env, `SELECT COALESCE(SUM(o.vehicle_count),0) cars,COALESCE(SUM(o.vehicle_count>1),0) multi,COALESCE(SUM(o.travel_fee_minor),0) travel,COALESCE(SUM(o.tax_minor),0) tax,COALESCE(SUM(o.total_minor),0) gross,COALESCE(SUM(${REV}),0) revenue,COUNT(*) visits FROM orders o WHERE +o.status='completed' AND o.completed_at>=?1 AND o.completed_at<?2`, a, b),
    one(c.env, "SELECT COALESCE(SUM(area_status='inside'),0) inside,COALESCE(SUM(area_status='outside'),0) outside,COALESCE(SUM(area_status='review'),0) review,COALESCE(SUM(area_status='out_of_coverage'),0) beyond,COALESCE(SUM(rule_exception),0) exceptions,COALESCE(SUM(vehicle_count),0) booked FROM orders WHERE COALESCE(scheduled_start,created_at)>=?1 AND COALESCE(scheduled_start,created_at)<?2 AND status<>'cancelled'", a, b),
    one(c.env, "SELECT COALESCE(SUM(status='pending'),0) pending,COALESCE(SUM(status='active'),0) active,COALESCE(SUM(status='redeemed'),0) redeemed,COALESCE(SUM(status='expired'),0) expired,COALESCE(SUM(CASE WHEN status IN ('active','pending') THEN credits_reserved END),0) reserved FROM subscriptions"),
    money ? one(c.env, "SELECT COALESCE(SUM(price_minor-CAST(ROUND(price_minor*10000.0/(10000+vat_bp)) AS INT)),0) v FROM subscriptions WHERE status<>'cancelled' AND created_at>=? AND created_at<?", a, b) : null,
    dayCapacity(c, dayOf(c.now)), planningFacts(c)]);
  const teams = (await one<{ n: number; cap: number }>(c.env, "SELECT COUNT(*) n,COALESCE(SUM(daily_capacity),0) cap FROM teams WHERE active=1 AND available=1"))!; const { net, workdays } = await openDays(c, r, length);
  const realistic = workdays * Math.min(teams.cap, carsThatFit(net, facts) * teams.n);
  return { cars_washed: d!.cars, multi_vehicle_visits: d!.multi, visits_completed: d!.visits, cars_booked: o!.booked, inside_visits: o!.inside, outside_visits: o!.outside, review_visits: o!.review, beyond_visits: o!.beyond, rule_exceptions: o!.exceptions, subs_pending: subs!.pending, subs_active: subs!.active, subs_redeemed: subs!.redeemed, subs_expired: subs!.expired, washes_reserved: subs!.reserved, capacity_realistic: realistic, capacity_used: realistic ? d!.cars / realistic : null, capacity_today: today.realistic, capacity_left_today: today.remaining,
    ...(money ? { sales_minor: d!.gross, per_car_minor: d!.cars ? d!.revenue / d!.cars : null, travel_fee_minor: d!.travel, vat_minor: d!.tax + (vat?.v ?? 0) } : {}) };
}
