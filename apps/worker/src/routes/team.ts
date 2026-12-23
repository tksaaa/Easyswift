import { z } from "zod";
import { FIELD_NEXT, type OrderStatus, PAYMENT_METHODS } from "@easyswift/shared/orders";
import { addDays, dayOf, dayStart, DAY } from "@easyswift/shared/time";
import { idem, router } from "../http";
import { all, ApiError, audit, bad, batch, conflict, insert, notFound, one, rateLimit, run, st, uid, type Ctx, type Row } from "../lib";
import { plans } from "../services/dispatch";
import { recordPayment } from "../services/finance";
import { storeMedia } from "../services/media";
import { notify } from "../services/notify";
import { transition } from "../services/orders";
import { getSettings } from "../services/settings";

/** Field portal. Every query is limited to the signed-in person's own assignments, checked per order. */
export const team = router();
const r = team, P = "team.portal" as const, MINE = "(o.employee_id=?1 OR o.team_id IN (SELECT team_id FROM team_members WHERE employee_id=?1))";
const me = (c: Ctx) => { if (!c.actor.employee_id) throw new ApiError(403, "no_employee_profile"); return c.actor.employee_id; };
/** The phone number is shown only while the job is live. */
const COLS = "o.id,o.ref,o.status,o.payment_status,o.scheduled_start,o.scheduled_end,o.address,o.lat,o.lng,o.location_status,o.total_minor,o.total_minor-o.paid_minor+o.refunded_minor due_minor,o.customer_notes,o.accepted_at,o.completed_at,c.name customer_name,CASE WHEN o.status IN ('assigned','on_the_way','arrived','washing','quality_check') THEN c.phone END customer_phone,v.make,v.model,v.color,v.plate,k.name_en category_en,k.name_ar category_ar,t.name team_name,(SELECT group_concat(name_en,' + ') FROM order_items i WHERE i.order_id=o.id) services_en,(SELECT group_concat(name_ar,' + ') FROM order_items i WHERE i.order_id=o.id) services_ar";
const FROM = "FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN vehicles v ON v.id=o.vehicle_id LEFT JOIN vehicle_categories k ON k.id=o.vehicle_category_id LEFT JOIN teams t ON t.id=o.team_id";
async function own(c: Ctx, oid: string): Promise<Row> { const o = await one(c.env, `SELECT ${COLS},o.version ${FROM} WHERE ${MINE} AND o.id=?2`, me(c), oid); if (!o) throw notFound(); return o; }

r.get("/team/day", { perm: P, summary: "My work for a day", query: z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) }, async (c, { query }) => {
  const e = me(c), d = query.day ?? dayOf(c.now), a = dayStart(d), today = dayOf(c.now);
  if (d < addDays(today, -31) || d > addDays(today, 31)) throw bad("invalid_range");
  return { day: d, orders: await all(c.env, `SELECT ${COLS} ${FROM} WHERE ${MINE} AND o.scheduled_start>=?2 AND o.scheduled_start<?3 AND o.status IN ('assigned','on_the_way','arrived','washing','quality_check','completed') ORDER BY o.scheduled_start`, e, a, a + DAY), attendance: await one(c.env, "SELECT day,check_in_at,check_out_at FROM attendance WHERE employee_id=? AND day=?", e, today), schedule: await one(c.env, "SELECT start_time,end_time FROM employee_schedules WHERE employee_id=? AND weekday=?", e, new Date(d + "T00:00:00Z").getUTCDay()), routes: await plans(c, d, { employee_id: e }), payment_methods: (await getSettings(c.env)).payment_methods };
});
r.get("/team/upcoming", { perm: P, summary: "My next two weeks and recent completed work" }, async (c) => { const e = me(c), t = dayStart(dayOf(c.now)) + DAY; return { upcoming: await all(c.env, `SELECT ${COLS} ${FROM} WHERE ${MINE} AND o.scheduled_start>=?2 AND o.scheduled_start<?3 AND o.status='assigned' ORDER BY o.scheduled_start LIMIT 100`, e, t, t + 14 * DAY), completed: (await all(c.env, `SELECT ${COLS} ${FROM} WHERE ${MINE} AND o.status='completed' AND o.completed_at>=?2 ORDER BY o.completed_at DESC LIMIT 50`, e, c.now - 30 * DAY)).map((o) => ({ id: o.id, ref: o.ref, status: o.status, completed_at: o.completed_at, services_en: o.services_en, services_ar: o.services_ar })), attendance: await all(c.env, "SELECT day,check_in_at,check_out_at,correction_reason FROM attendance WHERE employee_id=? ORDER BY day DESC LIMIT 31", e) }; });
r.get("/team/orders/:id", { perm: P, summary: "One of my orders" }, async (c, { param }) => { const o = await own(c, param("id")); return { ...o, next: FIELD_NEXT[o.status as OrderStatus] ?? null, media: await all(c.env, "SELECT id,kind,created_at FROM media_assets WHERE order_id=? AND kind IN ('before','after') AND deleted_at IS NULL ORDER BY created_at", o.id), notes: await all(c.env, "SELECT body,created_at FROM order_notes WHERE order_id=? AND author_id=? ORDER BY created_at", o.id, c.actor.id) }; });
r.post("/team/orders/:id/accept", { perm: P, summary: "Accept an assignment" }, async (c, { param }) => { const o = await own(c, param("id")); if (o.status !== "assigned") throw conflict("order_locked"); await run(c.env, "UPDATE orders SET accepted_at=? WHERE id=? AND accepted_at IS NULL", c.now, o.id); });
r.post("/team/orders/:id/advance", { perm: P, summary: "Move my order one step forward. Repeating a step is safe", body: z.object({ to: z.enum(["on_the_way", "arrived", "washing", "quality_check", "completed"]), checklist: z.boolean().optional() }) }, async (c, { param, body }) => {
  const o = await own(c, param("id")); if (o.status === body.to) return { status: o.status };
  const chain = ["assigned", "on_the_way", "arrived", "washing", "quality_check", "completed"]; if (chain.indexOf(o.status) > chain.indexOf(body.to)) return { status: o.status }; // a late retry of an earlier step
  if (FIELD_NEXT[o.status as OrderStatus] !== body.to) throw conflict("invalid_transition", { from: o.status, to: body.to });
  if (body.to === "completed" && !body.checklist) throw bad("quality_check_required");
  return { status: (await transition(c, o.id, body.to)).status };
});
r.post("/team/orders/:id/media", { perm: P, summary: "Upload a photo for my order", query: z.object({ kind: z.enum(["before", "after"]) }) }, async (c, { param, query, http }) => { const o = await own(c, param("id")); if (!["arrived", "washing", "quality_check", "completed"].includes(o.status)) throw conflict("order_locked"); await rateLimit(c.env, "media:" + c.actor.id, 60, 600_000, c.now); if (Number(http.req.header("content-length") ?? 0) > 8_000_000) throw bad("file_too_large"); return { id: await storeMedia(c, await http.req.arrayBuffer(), query.kind, { order_id: o.id }) }; });
r.post("/team/orders/:id/notes", { perm: P, summary: "Add a note", body: z.object({ body: z.string().trim().min(1).max(2000) }) }, async (c, { param, body }) => { const o = await own(c, param("id")); await insert(c.env, "order_notes", { id: uid("nte"), order_id: o.id, created_at: c.now, author_id: c.actor.id, body: body.body }).run(); });
r.post("/team/orders/:id/incident", { perm: P, summary: "Report a problem", body: z.object({ severity: z.enum(["low", "medium", "high"]), body: z.string().trim().min(3).max(2000) }) }, async (c, { param, body }) => { const o = await own(c, param("id")); await batch(c.env, [insert(c.env, "incidents", { id: uid("inc"), created_at: c.now, order_id: o.id, employee_id: me(c), ...body }), audit(c, "incident.report", "order", o.id, { severity: body.severity })]); await notify(c, { category: "delayed", severity: body.severity === "high" ? "critical" : "warning", permission: "orders.write", params: { ref: o.ref, kind: "incident" }, link: `/orders/${o.id}` }); });
r.post("/team/orders/:id/payment", { perm: P, summary: "Record money collected on site, up to the amount due", body: z.object({ amount_minor: z.number().int().min(1).max(100_000_000), method: z.enum(PAYMENT_METHODS) }) }, async (c, { param, body, http }) => { const o = await own(c, param("id")), key = idem(http); if (!["arrived", "washing", "quality_check", "completed"].includes(o.status)) throw conflict("order_not_payable"); if (o.completed_at && c.now - o.completed_at > DAY) throw conflict("order_locked"); return recordPayment(c, { order_id: o.id, ...body }, key); });
r.post("/team/attendance", { perm: P, summary: "Check in or out", body: z.object({ action: z.enum(["in", "out"]) }) }, async (c, { body }) => {
  const e = me(c), d = dayOf(c.now);
  if (body.action === "in") await insert(c.env, "attendance", { id: uid("att"), employee_id: e, day: d, check_in_at: c.now }, "ON CONFLICT(employee_id,day) DO NOTHING").run();
  else if (!(await run(c.env, "UPDATE attendance SET check_out_at=?, updated_at=? WHERE employee_id=? AND day=? AND check_in_at IS NOT NULL", c.now, c.now, e, d))) throw conflict("not_checked_in");
  return one(c.env, "SELECT day,check_in_at,check_out_at FROM attendance WHERE employee_id=? AND day=?", e, d);
});
/* Office side of attendance */
r.get("/attendance", { perm: "workforce.read", summary: "Attendance for a period", query: z.object({ from: z.string().max(10), to: z.string().max(10), employee: z.string().max(60).optional() }) }, async (c, { query: q }) => ({ rows: await all(c.env, "SELECT a.*,e.name employee_name,u.name corrected_by_name FROM attendance a JOIN employees e ON e.id=a.employee_id LEFT JOIN users u ON u.id=a.corrected_by WHERE a.day>=?1 AND a.day<=?2 AND (?3 IS NULL OR a.employee_id=?3) ORDER BY a.day DESC,e.name LIMIT 1000", q.from, q.to, q.employee ?? null) }));
r.put("/attendance", { perm: "workforce.write", summary: "Correct attendance with a reason", body: z.object({ employee_id: z.string().max(60), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), check_in_at: z.number().int(), check_out_at: z.number().int().nullable(), reason: z.string().trim().min(3).max(500) }) }, async (c, { body: b }) => {
  if (dayOf(b.check_in_at) !== b.day || (b.check_out_at && (b.check_out_at < b.check_in_at || b.check_out_at - b.check_in_at > DAY))) throw bad("invalid_range"); const old = await one(c.env, "SELECT check_in_at,check_out_at FROM attendance WHERE employee_id=? AND day=?", b.employee_id, b.day);
  await batch(c.env, [st(c.env, "INSERT INTO attendance (id,employee_id,day,check_in_at,check_out_at,corrected_by,correction_reason) VALUES (?,?,?,?,?,?,?) ON CONFLICT(employee_id,day) DO UPDATE SET check_in_at=excluded.check_in_at,check_out_at=excluded.check_out_at,corrected_by=excluded.corrected_by,correction_reason=excluded.correction_reason", uid("att"), b.employee_id, b.day, b.check_in_at, b.check_out_at, c.actor.id, b.reason), audit(c, "attendance.correct", "employee", b.employee_id, { day: b.day, before: old, after: { check_in_at: b.check_in_at, check_out_at: b.check_out_at } })]);
});
