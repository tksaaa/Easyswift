import { stageOf, type ExceptionKind } from "@easyswift/shared/stages";
import { extractedStart, foldText, type Extraction } from "@easyswift/shared/extract";
import { changedLines, readCars, readCustomer, readReference, readStaff, type CarCount, type Eta, type Hours, type Payment } from "@easyswift/shared/talk";
import { parseMapLink } from "@easyswift/shared/geo";
import type { Basket } from "@easyswift/shared/basket";
import type { WaMessage } from "../adapters/whatsapp";
import { all, ApiError, batch, can, insert, one, run, st, uid, update, type Ctx, type Row } from "../lib";
import { extract } from "./ai";
import { current, evidence, raise, snap, type Basis, type Evidence, type Source } from "./evidence";
import { assign, createOrder, transition, updateOrder } from "./orders";
import { confirmBooking, confirmPayment, finishWash, onlyTeam, startWash } from "./progress";
import { getSettings } from "./settings";
import type { CarInput } from "./visits";

/* The operational engine. It runs only because a real message was stored, it writes evidence for every step,
   and it has no way to send a message. The owner's AI Agent is a separate system. */

export interface Incoming extends Source { cust: Row; conv: Row; text: string | null; message_id: string; message_at: number }
const OPEN = "('draft','pending_confirmation','confirmed','scheduled','assigned','on_the_way','arrived')", RECENT = 7 * 86400_000, NEAR = 20 * 60_000;
const hoursOf = async (c: Ctx): Promise<Hours> => { const s = await getSettings(c.env); return { open: s.open_time, close: s.close_time }; };
/** A refused step is an answer to record. Anything unexpected goes back to the queue. */
const refusal = (e: unknown) => { if (e instanceof ApiError && e.status < 500 && e.code !== "stale_record") return e; throw e; };

/* ── Requested cars ── */
interface Wanted { service_id: string | null; addon_ids: string[]; category_id: string | null; count: number | null; groups: { category_id: string; count: number }[] }
const NONE: Wanted = { service_id: null, addon_ids: [], category_id: null, count: null, groups: [] };
async function wanted(c: Ctx, x: Extraction | null, cars: CarCount): Promise<Wanted> {
  const cats = cars.groups.length ? await all(c.env, "SELECT id,name_en,name_ar FROM vehicle_categories WHERE active=1") : [], find = (k: string) => cats.find((v) => (k === "suv" ? /suv|فورويل|دفع/ : /sedan|saloon|صالون|سيدان/).test(foldText(`${v.name_en} ${v.name_ar}`)))?.id as string | undefined;
  const groups = cars.groups.flatMap((g) => { const id = find(g.kind); return id ? [{ category_id: id, count: g.count }] : []; });
  return { service_id: x?.service_ids[0] ?? null, addon_ids: x?.addon_ids ?? [], category_id: x?.vehicle.category_id ?? null, count: cars.count, groups };
}
const empty = (w: Wanted) => !w.service_id && !w.addon_ids.length && !w.category_id && w.count === null && !w.groups.length;
const total = (w: Wanted) => Math.max(1, w.count ?? w.groups.reduce((a, g) => a + g.count, 0));
/** Later messages add to the request. A new number or type replaces the old one only while the booking is still a draft nobody edited. */
const merge = (a: Wanted, b: Wanted): Wanted => ({ service_id: b.service_id ?? a.service_id, addon_ids: [...new Set([...a.addon_ids, ...b.addon_ids])], category_id: b.category_id ?? a.category_id, count: b.count ?? a.count, groups: b.groups.length ? b.groups : a.groups });
function carList(w: Wanted): CarInput[] {
  const n = total(w), kinds = w.groups.flatMap((g) => Array.from({ length: g.count }, () => g.category_id));
  const extras = n === 1 ? w.addon_ids : []; // one extra asked for several cars is not multiplied: a person asks which car it is for
  return Array.from({ length: n }, (_, i) => ({ vehicle_category_id: kinds[i] ?? w.category_id, items: w.service_id ? [w.service_id, ...extras].map((service_id) => ({ service_id, qty: 1 })) : [] }));
}
/** Without a price for this car type the request is kept, and the booking waits for the type. */
async function priced<T>(list: CarInput[], f: (v: CarInput[]) => Promise<T>): Promise<T> {
  try { return await f(list); } catch (e) { if (!["price_missing", "service_not_found"].includes(refusal(e).code)) throw e; return f(list.map((v) => ({ ...v, items: [] }))); }
}

/* ── Arrival time ── */
const etaRow = (e: Eta, by: "staff" | "customer", message: string) => ({ eta_at: e.at, eta_by: by, eta_status: "proposed", eta_approx: e.approx ? 1 : 0, eta_confidence: e.confidence, eta_message_id: message, eta_confirmed_at: null, eta_confirmed_by: null });
async function proposeEta(c: Ctx, m: Incoming, o: Row, e: Eta, by: "staff" | "customer") {
  const base: Omit<Evidence, "result"> = { action: "eta", rule: e.relative ? "relative_time" : "clock_time", basis: "estimated", confidence: e.confidence, order_id: o.id, extracted: { at: e.at, approx: e.approx, by }, before: snap(o) };
  const driving = ["on_the_way", "arrived"].includes(o.status), agreed = driving || o.eta_status === "confirmed" || ["scheduled", "assigned"].includes(o.status), was = o.eta_at ?? o.scheduled_start;
  if (agreed && !driving && was && Math.abs(was - e.at) > NEAR) { // an agreed appointment never moves on its own
    await batch(c.env, [raise(c, m, { kind: "eta_change", order_id: o.id, detail: { from: was, to: e.at, by, approx: e.approx } }), evidence(c, m, { ...base, result: "needs_review" })]); return;
  }
  // Close to what was agreed, or already driving: a better estimate of the same visit, not a new appointment.
  const set = agreed ? { eta_at: e.at, eta_approx: e.approx ? 1 : 0, eta_confidence: e.confidence, eta_message_id: m.message_id } : etaRow(e, by, m.message_id);
  await update(c.env, "orders", o.id, { ...set, version: o.version + 1, updated_at: c.now }).run();
  await evidence(c, m, { ...base, after: snap(await current(c, o.id)), result: "applied" }).run();
}
/** Both sides agreed on the time. The booking is confirmed if nothing is missing; otherwise it says what is. */
export async function agreeEta(c: Ctx, m: Source, o: Row, by: "staff" | "customer", rule = "plain_yes") {
  const start = (o.eta_at ?? o.scheduled_start) as number | null, before = snap(o);
  await run(c.env, "UPDATE orders SET eta_at=COALESCE(eta_at,scheduled_start),eta_status='confirmed',eta_confirmed_at=COALESCE(CASE WHEN eta_status='confirmed' THEN eta_confirmed_at END,?1),eta_confirmed_by=?2,version=version+1,updated_at=?1 WHERE id=?3", c.now, by, o.id);
  const r = await confirmBooking(c, o.id, start), kind: ExceptionKind | null = r.blocked === "booking_conflict" ? "time_conflict" : r.blocked === "schedule_problem" || r.blocked === "schedule_in_past" ? "time_problem" : null;
  await batch(c.env, [evidence(c, m, { action: "eta_confirmed", rule, basis: c.actor.id ? "corrected" : "confirmed", confidence: 100, order_id: o.id, extracted: { by }, before, after: snap(await current(c, o.id)), result: r.blocked ?? "applied" }),
    kind && raise(c, m, { kind, order_id: o.id, detail: { code: r.blocked, start, ...(r.detail as object | undefined) }, key: `${kind}:${o.id}:${start}` })]);
  return r;
}

/* ── Customer messages ── */
export async function onCustomer(c: Ctx, m: Incoming & { loc: { lat: number; lng: number } | null; message: WaMessage }): Promise<"opt_out" | void> {
  if (m.cust.status !== "active") return;
  const link = m.text ? parseMapLink(m.text) : null, point = m.loc ?? link, source = m.loc ? "whatsapp" : "map_link", text = m.loc ? null : m.text;
  const draftOf = () => one(c.env, "SELECT * FROM orders WHERE conversation_id=? AND status IN ('draft','pending_confirmation') AND created_at>? ORDER BY created_at DESC LIMIT 1", m.conv.id, c.now - RECENT);
  const ref = text ? readReference(text) : null, web = !!ref && (await fromWebsite(c, m, ref, text!)) === "done"; if (web && !point) return;
  let draft = await draftOf();
  const x = text && !web ? await extract(c, text, { hasLocation: !!point || !!draft?.lat }) : null, talk = text && !web ? readCustomer(text, m.message_at, await hoursOf(c)) : null, cars: CarCount = text && !web ? readCars(text) : { count: null, unclear: false, groups: [] };
  if (x) await run(c.env, "UPDATE conversations SET intent=? WHERE id=?", x.intent, m.conv.id);
  if (x?.intent === "opt_out") return "opt_out";
  const active = await all(c.env, `SELECT * FROM orders WHERE customer_id=? AND status IN ${OPEN} AND status NOT IN ('draft','pending_confirmation') ORDER BY COALESCE(eta_at,scheduled_start,created_at)`, m.cust.id);

  if (point) {
    if (!(await one(c.env, "SELECT 1 x FROM customer_locations WHERE customer_id=? AND abs(lat-?)<0.0003 AND abs(lng-?)<0.0003", m.cust.id, point.lat, point.lng)))
      await insert(c.env, "customer_locations", { id: uid("loc"), customer_id: m.cust.id, label: m.message.location?.name ?? "WhatsApp", address: m.message.location?.address, ...point, source, verified: 0, original: JSON.stringify({ ...point, message: m.message.id }) }).run();
    // Attach to whichever open order is waiting for a place; an order that already has one is left for staff to change.
    const target = draft ? (draft.lat == null ? draft : null) : (active.filter((o) => o.lat == null).at(-1) ?? null);
    if (target) {
      await updateOrder(c, target.id, target.version, { ...point, location_source: source, location_verified: source === "whatsapp", address: target.address ?? m.message.location?.address ?? undefined });
      await evidence(c, m, { action: "location", rule: source === "whatsapp" ? "shared_location" : "map_link", basis: source === "whatsapp" ? "confirmed" : "estimated", confidence: source === "whatsapp" ? 100 : 80, order_id: target.id, before: snap(target), after: snap(await current(c, target.id)), result: "applied" }).run();
      if (!draft) return;
      draft = await draftOf();
      if (draft?.eta_status === "confirmed") await agreeEta(c, m, draft, draft.eta_confirmed_by ?? "customer", "location_completed"); // the time was agreed first and only the place was missing
    }
    if (web || !text) { if (draft || active.length) return; }
  }

  const pending = [draft, ...active].filter((o): o is Row => !!o && o.eta_status === "proposed" && o.eta_by === "staff");
  if (talk?.agrees && pending.length === 1) { await agreeEta(c, m, pending[0]!, "customer"); return; }
  if (talk?.agrees && pending.length > 1) { await raise(c, m, { kind: "ambiguous_booking", detail: { refs: pending.map((o) => o.ref) } }).run(); return; }

  const image = m.message.type === "image" || m.message.type === "document";
  if (talk?.paid_claim || talk?.pay_later || image) {
    const due = await all(c.env, "SELECT * FROM orders WHERE customer_id=? AND status NOT IN ('draft','pending_confirmation','cancelled') AND paid_minor<total_minor AND created_at>? ORDER BY created_at DESC LIMIT 2", m.cust.id, c.now - 60 * 86400_000), o = due.length === 1 ? due[0]! : null;
    // A customer's word or picture is a reason to check the account, never a payment.
    if (due.length && (talk?.paid_claim || (image && ["washing", "quality_check", "completed"].includes(due[0]!.status)))) await raise(c, m, { kind: "payment_claim", order_id: o?.id, detail: { image, refs: due.map((d) => d.ref) } }).run();
    if (due.length) await evidence(c, m, { action: "payment_statement", rule: talk?.paid_claim ? "customer_claim" : image ? "customer_image" : "customer_promise", basis: "estimated", order_id: o?.id, result: "not_recorded" }).run();
    if (talk?.paid_claim || talk?.pay_later) return;
  }
  const single = draft ?? (active.length === 1 ? active[0]! : null);
  if ((x?.intent === "cancel" || x?.intent === "reschedule") && (draft || active.length)) { await raise(c, m, { kind: x.intent === "cancel" ? "cancel_request" : "reschedule_request", order_id: single?.id, detail: { to: talk?.when?.at ?? null } }).run(); return; }

  const w = await wanted(c, x, cars), start = talk?.when?.at ?? (x ? extractedStart(x, c.now) : null), asks = x?.intent === "booking" || ((cars.count ?? 0) > 1 && x?.intent === "other");
  const eta: Eta | null = talk?.when ?? (start ? { at: start, approx: false, confidence: 85, relative: false } : null);
  if (draft && !(talk?.another && asks)) { if (x) await fillDraft(c, m, draft, w, eta, cars.unclear, x); return; }
  if (!asks && (!point || active.length)) return;
  if (active.length && !talk?.another) {
    const other = !!start && !active.some((o) => Math.abs((o.eta_at ?? o.scheduled_start ?? 0) - start) < 3 * 3600_000);
    if (!other) { if (!empty(w)) await raise(c, m, { kind: "duplicate_suspicion", order_id: active.length === 1 ? active[0]!.id : null, detail: { cars: w.count, refs: active.map((o) => o.ref) } }).run(); return; } // most likely about the visit that is already booked
  }
  const label = x?.vehicle.make ? `${x.vehicle.make} ${x.vehicle.color ?? ""}`.trim() : null, basis: Basis = x?.basis ?? "confirmed";
  try {
    // the message id is the key, so a retried event returns the same draft
    const made = await priced(carList(w), (vehicles) => createOrder(c, { customer_id: m.cust.id, conversation_id: m.conv.id, source: "whatsapp", ai_generated: true, scheduled_start: start, vehicles, internal_notes: label, ...(point ? { ...point, location_source: source, location_verified: source === "whatsapp", address: m.message.location?.address } : {}) }, `wa:${m.message_id}`));
    if (made.duplicate) return;
    await update(c.env, "orders", made.id, { requested: JSON.stringify(w), count_unclear: cars.unclear ? 1 : 0, ...(eta ? etaRow(eta, "customer", m.message_id) : {}) }).run();
    await batch(c.env, [evidence(c, m, { action: "booking_created", rule: "booking_request", basis, confidence: basis === "ai" ? 60 : 90, order_id: made.id, extracted: { ...w, start }, after: snap(await current(c, made.id)), result: "applied" }), ...questions(c, m, made.id, w, x)]);
  } catch (e) { if (refusal(e).code !== "duplicate_order") throw e; }
}
const questions = (c: Ctx, m: Source, order: string, w: Wanted, x: Extraction | null) => [
  total(w) > 1 && w.addon_ids.length > 0 && raise(c, m, { kind: "addon_unclear", order_id: order, detail: { addons: w.addon_ids }, key: `addon_unclear:${order}` }),
  x?.service_unclear && raise(c, m, { kind: "ambiguous_booking", order_id: order, detail: { reason: "service" }, key: `service_unclear:${order}` })];

/** Adds what a new message says to an open draft. A booking that a person edited, or that came from the website, keeps its cars. */
async function fillDraft(c: Ctx, m: Incoming, draft: Row, w: Wanted, eta: Eta | null, unclear: boolean, x: Extraction | null) {
  const before = snap(draft), stored: Wanted | null = draft.requested ? { ...NONE, ...(JSON.parse(draft.requested) as Wanted) } : null, has = (await one(c.env, "SELECT COUNT(*) n FROM order_items WHERE order_id=?", draft.id))!.n as number, basis: Basis = x?.basis ?? "confirmed"; let changed = false;
  if (!empty(w)) {
    if (draft.intent_ref || (!stored && has)) await raise(c, m, { kind: draft.intent_ref ? "message_edited" : "duplicate_suspicion", order_id: draft.id, detail: { cars: w.count, service: w.service_id } }).run();
    else {
      const next = merge(stored ?? NONE, w); let result = "applied";
      try {
        await priced(carList(next), async (vehicles) => { const o = (await current(c, draft.id))!, now = await all(c.env, "SELECT id FROM order_vehicles WHERE order_id=? ORDER BY position", o.id); await updateOrder(c, o.id, o.version, { vehicles: vehicles.map((v, i) => ({ ...v, id: now[i]?.id })) }); });
        await update(c.env, "orders", draft.id, { requested: JSON.stringify(next), count_unclear: next.count === null && (unclear || draft.count_unclear) ? 1 : 0 }).run(); changed = true;
      } catch (e) { result = refusal(e).code; }
      await batch(c.env, [evidence(c, m, { action: "details", rule: "conversation", basis, confidence: basis === "ai" ? 60 : 90, order_id: draft.id, extracted: { ...w }, before, after: snap(await current(c, draft.id)), result }), ...questions(c, m, draft.id, next, x)]);
    }
  } else if (unclear) { await run(c.env, "UPDATE orders SET count_unclear=1,updated_at=? WHERE id=?", c.now, draft.id); changed = true; }
  if (eta) {
    const o = (await current(c, draft.id))!;
    if (!o.scheduled_start && o.eta_status !== "confirmed") await run(c.env, "UPDATE orders SET scheduled_start=?,scheduled_end=?,version=version+1,updated_at=? WHERE id=? AND scheduled_start IS NULL", eta.at, eta.at + (await getSettings(c.env)).standard_wash_min * o.vehicle_count * 60_000, c.now, o.id);
    await proposeEta(c, m, (await current(c, draft.id))!, eta, "customer");
  }
  const o = (await current(c, draft.id))!; if (changed && o.eta_status === "confirmed" && o.status === "draft") await agreeEta(c, m, o, o.eta_confirmed_by ?? "customer", "details_completed");
}

/* ── Orders from the website ── */
async function fromWebsite(c: Ctx, m: Incoming, ref: string, text: string): Promise<"done" | "none"> {
  const i = await one(c.env, "SELECT * FROM booking_intents WHERE ref=?", ref);
  if (!i || (i.status === "open" && i.expires_at < c.now)) { await raise(c, m, { kind: "reference_unknown", detail: { ref }, key: `ref:${ref}:${m.conv.id}` }).run(); return "none"; }
  if (i.status === "used") {
    const o = i.order_id ? await current(c, i.order_id) : null;
    if (o?.customer_id !== m.cust.id) await raise(c, m, { kind: "reference_reused", detail: { ref }, key: `reused:${ref}:${m.conv.id}` }).run();
    else await evidence(c, m, { action: "website_order", rule: "reference", basis: "confirmed", order_id: o?.id, extracted: { ref }, result: "duplicate" }).run();
    return "done";
  }
  const b = JSON.parse(i.basket) as Basket, vehicles: (CarInput & { plan?: string })[] = b.lines.flatMap((l) => Array.from({ length: l.qty }, (_, n) => ({ vehicle_category_id: l.category_id, items: [{ service_id: l.service_id, qty: 1 }, ...l.addons.filter((a) => n < a.qty).map((a) => ({ service_id: a.service_id, qty: 1 }))] })));
  for (const p of b.plans) {
    const x = await one(c.env, "SELECT service_id,vehicle_category_id FROM subscription_plans WHERE id=?", p.plan_id);
    for (let n = 0; n < p.qty; n++) {
      // Previously issued references have no plan extras.
      const extras = (p.addons ?? []).filter((a) => n < a.qty).map((a) => ({ service_id: a.service_id, qty: 1 }));
      vehicles.push({ vehicle_category_id: x?.vehicle_category_id ?? null, items: x?.service_id ? [{ service_id: x.service_id, qty: 1 }, ...extras] : [], plan: p.plan_id });
    }
  }
  // Prices come from the catalogue again, at this moment. The basket only says what was chosen.
  const made = await priced(vehicles, (v) => createOrder(c, { customer_id: m.cust.id, conversation_id: m.conv.id, source: "website", vehicles: v }, `web:${i.id}`));
  await batch(c.env, [st(c.env, "UPDATE booking_intents SET status='used',used_at=?,order_id=?,message_id=? WHERE id=? AND status='open'", c.now, made.id, m.message_id, i.id), update(c.env, "orders", made.id, { intent_ref: ref }),
    ...vehicles.map((v, n) => (v.plan ? st(c.env, "UPDATE order_vehicles SET requested_plan_id=? WHERE order_id=? AND position=?", v.plan, made.id, n + 1) : null))]);
  // The subscription cars are quoted by their plan, so their single-wash price is left out of the comparison.
  const o = (await current(c, made.id))!, share = (await one(c.env, "SELECT COALESCE(SUM(i.total_minor),0) n FROM order_vehicles v JOIN order_items i ON i.order_vehicle_id=v.id WHERE v.order_id=? AND v.requested_plan_id IS NOT NULL AND i.kind<>'addon'", o.id))!.n as number, now = o.total_minor - share, edited = changedLines(i.message, text);
  await batch(c.env, [evidence(c, m, { action: "website_order", rule: "reference", basis: "confirmed", confidence: 100, order_id: o.id, extracted: { ref, cars: i.cars, quoted_minor: i.total_minor }, after: snap(o), result: "applied" }),
    now !== i.total_minor && raise(c, m, { kind: "price_changed", order_id: o.id, detail: { quoted_minor: i.total_minor, now_minor: now }, key: `price:${o.id}` }),
    edited.length > 0 && raise(c, m, { kind: "message_edited", order_id: o.id, detail: { lines: edited.slice(0, 6) }, key: `edited:${o.id}` })]);
  // Only what the customer added is read as new information, for example a preferred time.
  const extra = changedLines(text, i.message).join("\n"), when = extra && !edited.length ? readCustomer(extra, m.message_at, await hoursOf(c)).when : null;
  if (when) await fillDraft(c, m, o, NONE, when, false, null);
  return "done";
}

/* ── Messages sent by the business ── */
export async function onStaff(c: Ctx, m: Incoming) {
  if (!m.text) return; const s = readStaff(m.text, m.message_at, await hoursOf(c));
  if (!s.eta && !s.on_way && !s.started && !s.finished && !s.payment && !s.agrees) return;
  const list = await all(c.env, `SELECT * FROM orders WHERE customer_id=?1 AND (status IN ${OPEN} OR status IN ('washing','quality_check') OR (status='completed' AND paid_minor<total_minor)) AND (created_at>?2 OR scheduled_start>?2) ORDER BY COALESCE(eta_at,scheduled_start,created_at)`, m.cust.id, c.now - 14 * 86400_000);
  const open = list.filter((o) => stageOf(o as never) === "open"), working = list.filter((o) => o.status === "washing");
  const did = (action: string) => one(c.env, "SELECT 1 x FROM automation_events WHERE message_id=? AND action=? AND result='applied'", m.message_id, action); // the same event may arrive again
  /** One match is acted on. Several, or none, is a question for a person. */
  const pick = async (from: Row[], action: string): Promise<Row | null> => {
    if (from.length === 1) return from[0]!; if (await did(action)) return null;
    await batch(c.env, [raise(c, m, { kind: from.length ? "ambiguous_booking" : "unmatched_update", detail: { action, refs: from.map((o) => o.ref) }, key: `pick:${action}:${m.message_id}` }), evidence(c, m, { action, rule: "staff_statement", basis: "confirmed", result: from.length ? "ambiguous" : "no_booking" })]); return null;
  };
  const step = async (action: string, o: Row, f: () => Promise<unknown>) => {
    if (await did(action)) return true;
    let result = "applied", detail: unknown; try { await f(); } catch (e) { const a = refusal(e); result = a.code; detail = a.detail; }
    await batch(c.env, [evidence(c, m, { action, rule: "staff_statement", basis: "confirmed", confidence: 95, order_id: o.id, before: snap(o), after: snap(await current(c, o.id)), result }), result !== "applied" && raise(c, m, { kind: result.startsWith("subscription") ? "subscription_problem" : "unmatched_update", order_id: o.id, detail: { action, code: result, ...(detail as object | undefined) } })]);
    return result === "applied";
  };
  if (s.agrees && !s.eta) { const asked = open.filter((o) => o.eta_status === "proposed" && o.eta_by === "customer"); if (asked.length === 1) await agreeEta(c, m, asked[0]!, "staff"); }
  if (s.eta && !s.started && !s.finished) { const waiting = open.filter((o) => o.eta_status !== "confirmed"), o = await pick(waiting.length === 1 ? waiting : open, "eta"); if (o && !(await did("eta"))) await proposeEta(c, m, o, s.eta, "staff"); }
  if (s.on_way && !s.started && !s.finished && open.length === 1 && ["scheduled", "assigned"].includes(open[0]!.status)) {
    const o = open[0]!; await step("on_the_way", o, async () => { if (o.status === "scheduled") { const team = await onlyTeam(c); if (!team) throw new ApiError(422, "assignee_required"); await assign(c, o.id, { team_id: team }); } await transition(c, o.id, "on_the_way"); });
  }
  if (s.started && !s.finished && !working.length) { const o = await pick(ready(open, c.now), "wash_started"); if (o) await step("wash_started", o, () => startWash(c, o.id)); }
  let finished: string | null = null;
  if (s.finished && (working.length || !list.some((o) => ["quality_check", "completed"].includes(o.status)))) { const o = await pick(working.length ? working : ready(open, c.now), "wash_finished"); if (o && (await step("wash_finished", o, () => finishWash(c, o.id)))) finished = o.id; }
  if (s.payment) {
    const now = await all(c.env, "SELECT * FROM orders WHERE id IN (SELECT value FROM json_each(?)) AND status NOT IN ('draft','pending_confirmation','cancelled')", JSON.stringify(list.map((o) => o.id))), due = now.filter((o) => o.paid_minor - o.refunded_minor < o.total_minor), near = due.filter((o) => o.id === finished || stageOf(o as never) === "washing");
    if (!due.length && (await one(c.env, "SELECT 1 x FROM orders WHERE customer_id=? AND status<>'cancelled' AND paid_minor>0 AND updated_at>?", m.cust.id, c.now - 2 * 86400_000))) { await evidence(c, m, { action: "payment", rule: "staff_statement", basis: "confirmed", result: "already_paid" }).run(); return; }
    const o = await pick(near.length ? near : due, "payment"); if (o) await payFrom(c, m, o, s.payment);
  }
}
/** Agreed bookings come first: a start is about the visit that was agreed, not about a request nobody answered. */
function ready(open: Row[], now: number) { const a = open.filter((o) => !["draft", "pending_confirmation"].includes(o.status)), near = a.filter((o) => Math.abs((o.eta_at ?? o.scheduled_start ?? 0) - now) < 12 * 3600_000); return near.length === 1 ? near : a.length ? a : open; }
async function payFrom(c: Ctx, m: Incoming, o: Row, p: Payment) {
  const due = o.total_minor - o.paid_minor + o.refunded_minor, method = p.method ?? o.payment_method ?? null;
  const ask = async (kind: ExceptionKind, result: string) => { await batch(c.env, [raise(c, m, { kind, order_id: o.id, detail: { amount_minor: p.amount_minor, due_minor: due, method }, key: `${kind}:${o.id}:${m.message_id}` }), evidence(c, m, { action: "payment", rule: "staff_statement", basis: "confirmed", order_id: o.id, extracted: { ...p }, before: snap(o), result })]); };
  if (c.actor.id && !can(c, "finance.write")) return ask("payment_unclear", "forbidden");
  if (p.unclear || !method) return ask("payment_unclear", p.unclear ? "ambiguous" : "method_missing");
  if (p.amount_minor !== null && p.amount_minor !== due) return ask("amount_mismatch", "amount_mismatch");
  let result = "applied"; try { if ((await confirmPayment(c, o.id, { amount_minor: due, method }, `msg:${m.message_id}`)).duplicate) return; } catch (e) { result = refusal(e).code; }
  await batch(c.env, [evidence(c, m, { action: "payment", rule: p.amount_minor === null ? "full_amount_stated" : "amount_matches_quote", basis: "confirmed", confidence: 95, order_id: o.id, extracted: { ...p, method, recorded_minor: due }, before: snap(o), after: snap(await current(c, o.id)), result }), !["applied", "already_paid"].includes(result) && raise(c, m, { kind: result.startsWith("subscription") ? "subscription_problem" : "payment_unclear", order_id: o.id, detail: { code: result, due_minor: due, method } })]);
}
/** The business deleted or edited a message that had already changed something. Nothing is undone by itself. */
export async function onWithdrawn(c: Ctx, original: string) {
  const seen = await one(c.env, "SELECT e.order_id,e.conversation_id,e.message_id FROM automation_events e JOIN messages m ON m.id=e.message_id WHERE m.provider_id=? AND e.result='applied' AND e.order_id IS NOT NULL LIMIT 1", original);
  if (seen) await raise(c, { conversation_id: seen.conversation_id, message_id: seen.message_id }, { kind: "message_withdrawn", order_id: seen.order_id, key: `withdrawn:${original}` }).run();
}
