import { z } from "zod";
import { resolveRange } from "@easyswift/shared/time";
import { day, id, router } from "../http";
import { bad, can, type Ctx } from "../lib";
import { answer } from "../services/ai";
import { ASSISTANT_TOOLS, runTool } from "../services/assistant";
import { breakdowns, byArea, capacityToday, communications, coverageGaps, customerAnalytics, forecast, HEAT, heatmap, kpis, marketing, peak, recommendations, trends, workforce } from "../services/analytics";
import { businessKpis, dayCapacity, fleetPerformance } from "../services/capacity";
import { rangeQ } from "./geo";
import { insert, rateLimit, uid } from "../lib";

export const analyticsRoutes = router();
const r = analyticsRoutes;
const span = (c: Ctx, q: z.output<typeof rangeQ>) => { try { const x = resolveRange(q.preset, c.now, q.from && q.to ? { from: q.from, to: q.to } : undefined); if (Date.parse(x.range.to) - Date.parse(x.range.from) > 800 * 86400_000) throw new RangeError(); return x; } catch { throw bad("invalid_range"); } };

r.get("/analytics/overview", { perm: "dashboard.read", summary: "KPIs with the previous equal period", query: rangeQ }, async (c, { query }) => { const s = span(c, query); const [a, b, x, y] = await Promise.all([kpis(c, s.range), kpis(c, s.previous), businessKpis(c, s.range), businessKpis(c, s.previous)]); return { ...s, previous_range: s.previous, current: { ...a, ...x }, previous: { ...b, ...y } }; });
r.get("/capacity", { perm: "orders.read", summary: "Cars each team can still take on a day", query: z.object({ day }) }, (c, { query }) => dayCapacity(c, query.day));
r.get("/fleet/performance", { perm: "workforce.read", summary: "What each service vehicle did, earned and cost", query: rangeQ }, async (c, { query }) => { const s = span(c, query); return { ...s, rows: await fleetPerformance(c, s.range) }; });
r.get("/analytics/trends", { perm: "dashboard.read", summary: "Orders, customers and money over time", query: rangeQ.extend({ bucket: z.enum(["day", "week", "month"]).default("day") }) }, async (c, { query }) => ({ rows: await trends(c, span(c, query).range, query.bucket) }));
r.get("/analytics/breakdowns", { perm: "dashboard.read", summary: "Services, cancellations, payment methods, expenses", query: rangeQ }, (c, { query }) => breakdowns(c, span(c, query).range));
r.get("/analytics/peak", { perm: "dashboard.read", summary: "Orders by weekday and hour", query: rangeQ.extend({ zone: id.optional() }) }, async (c, { query }) => ({ rows: await peak(c, span(c, query).range, query.zone) }));
r.get("/analytics/areas", { perm: "geo.read", summary: "Zone or district performance", query: rangeQ.extend({ by: z.enum(["zone", "district"]).default("zone") }) }, async (c, { query }) => { const s = span(c, query); return { ...s, rows: await byArea(c, query.by, s.range, s.previous) }; });
r.get("/analytics/heatmap", { perm: "geo.read", summary: "Aggregated hexagons. Small cells are withheld", query: rangeQ.extend({ metric: z.enum(HEAT).default("orders"), service: id.optional() }) }, (c, { query }) => { if (["revenue", "contribution"].includes(query.metric) && !can(c, "finance.read")) throw bad("forbidden"); return heatmap(c, span(c, query).range, query.metric, query.service); });
r.get("/analytics/gaps", { perm: "geo.read", summary: "Requests outside coverage", query: rangeQ }, (c, { query }) => coverageGaps(c, span(c, query).range));
r.get("/analytics/recommendations", { perm: "geo.read", summary: "Rule-based suggestions with evidence", query: rangeQ }, async (c, { query }) => { const s = span(c, query); return { rows: await recommendations(c, s.range, s.previous) }; });
r.get("/analytics/workforce", { perm: "workforce.read", summary: "People and team performance", query: rangeQ }, async (c, { query }) => ({ ...(await workforce(c, span(c, query).range)), capacity: await capacityToday(c) }));
r.get("/analytics/customers", { perm: "analytics.read", summary: "Segments, retention and frequency", query: rangeQ }, (c, { query }) => customerAnalytics(c, span(c, query).range));
r.get("/analytics/communications", { perm: "whatsapp.read", summary: "Message volume, delivery and response time", query: rangeQ }, (c, { query }) => communications(c, span(c, query).range));
r.get("/analytics/marketing", { perm: "growth.read", summary: "Campaign results from tracked bookings only", query: rangeQ }, (c, { query }) => marketing(c, span(c, query).range));
r.get("/analytics/forecast", { perm: "analytics.read", flag: "forecasting", summary: "Demand forecast with an uncertainty band", query: z.object({ zone: id.optional(), district: id.optional(), horizon: z.coerce.number().int().min(7).max(56).default(14) }) }, (c, { query }) => forecast(c, query));

r.post("/assistant/ask", { perm: "ai.use", flag: "ai_assistant", summary: "Ask a business question. Answers come from fixed read-only tools", body: z.object({ question: z.string().trim().min(2).max(500) }) }, async (c, { body }) => { await rateLimit(c.env, "ai:" + c.actor.id, 30, 600_000, c.now); return answer(c, body.question); });
r.get("/assistant/tools/:tool", { perm: "ai.use", flag: "ai_assistant", summary: "Run one assistant tool directly" }, async (c, { param }) => { const t = z.enum(ASSISTANT_TOOLS).safeParse(param("tool")); if (!t.success) throw bad("validation"); await insert(c.env, "ai_requests", { id: uid("air"), at: c.now, actor_id: c.actor.id, purpose: "tool:" + t.data, provider: "rules", ok: 1, duration_ms: 0 }).run(); return { tool: t.data, source: "rules", ...(await runTool(c, t.data)) }; });
