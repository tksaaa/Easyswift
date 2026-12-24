import { z } from "zod";
import { PAYMENT_METHODS } from "@easyswift/shared/orders";
import { STILL } from "../auth";
import { day, id, idem, router } from "../http";
import { one, type Ctx } from "../lib";
import { saveBasket } from "../services/baskets";
import { board, booking, confirmTime, decideException, fixCars, openExceptions, openPlans } from "../services/ops";
import { confirmPayment, finishWash, startWash } from "../services/progress";

export const ops = router();
const r = ops, short = z.string().trim().max(60);
r.get("/ops/board", { perm: "orders.read", summary: "Operations: bookings in three stages with today's totals. Without dates it is today's work", query: z.object({ from: day.optional(), to: day.optional(), stage: z.enum(["open", "washing", "completed", "cancelled"]).optional(), team: id.optional(), employee: id.optional(), zone: id.optional(), district: id.optional(), area: short.optional(), q: z.string().max(100).optional() }) }, (c, { query }) => board(c, query));
r.get("/ops/orders/:id", { perm: "orders.read", summary: "One booking with its history and the source of every automatic step" }, (c, { param }) => booking(c, param("id")));
r.post("/ops/orders/:id/start", { perm: "orders.write", summary: "Start washing in one step" }, async (c, { param }) => ({ status: (await startWash(c, param("id"))).status }));
r.post("/ops/orders/:id/finish", { perm: "orders.write", summary: "The wash is finished. The booking closes only once it is paid" }, async (c, { param }) => ({ status: (await finishWash(c, param("id"))).status }));
r.post("/ops/orders/:id/payment", { perm: "finance.write", summary: "Confirm money received. Without an amount, everything still due", body: z.object({ amount_minor: z.number().int().min(1).max(100_000_000).optional(), method: z.enum(PAYMENT_METHODS) }) }, (c, { param, body, http }) => confirmPayment(c, param("id"), body, idem(http)));
r.post("/ops/orders/:id/confirm", { perm: "orders.write", summary: "Agree the arrival time and confirm the booking as far as its details allow", body: z.object({ start: z.number().int().min(1_500_000_000_000).max(4_000_000_000_000).optional() }) }, (c, { param, body }) => confirmTime(c, param("id"), body.start));
r.post("/ops/orders/:id/cars", { perm: "orders.write", summary: "Fill in the type, service or number of cars a conversation left open", body: z.object({ category_id: id.optional(), service_id: id.optional(), count: z.number().int().min(1).max(20).optional() }).refine((b) => b.category_id || b.service_id || b.count, "empty") }, (c, { param, body }) => fixCars(c, param("id"), body));
r.post("/ops/orders/:id/plans", { perm: "growth.write", flag: "subscriptions", summary: "Open the subscriptions asked for on the website and hold their first wash" }, (c, { param }) => openPlans(c, param("id")));
r.get("/ops/exceptions", { perm: "orders.read", summary: "Questions waiting for a person" }, async (c) => ({ rows: await openExceptions(c) }));
r.post("/ops/exceptions/:id", { perm: "orders.write", summary: "Accept or dismiss a question", body: z.object({ action: z.enum(["accept", "dismiss"]) }) }, (c, { param, body }) => decideException(c, param("id"), body.action));

/* Live updates. Triggers raise one number whenever a booking, payment or question changes; this stream reports the number and nothing else.
   It ends by itself before the per-request query limit, and at once when the reader is signed out, disabled or loses the permission. */
const EVERY = 1_200, POLLS = 38;
export function liveStream(c: Ctx, session: string | null, every = EVERY, max = POLLS) {
  const enc = new TextEncoder(); let sent = -1, polls = 0, gone = false;
  const read = async () => (await one<{ revision: number; changed_at: number; allowed: number }>(c.env, `SELECT revision,changed_at,EXISTS(${STILL}) allowed FROM live_state WHERE id=1`, "orders.read", session, Date.now()))!;
  return new ReadableStream<Uint8Array>({
    async pull(s) {
      for (let quiet = 0; !gone; quiet++) {
        if (polls) await new Promise((ok) => setTimeout(ok, every));
        if (gone) return; if (polls++ >= max) { s.close(); return; }
        let v; try { v = await read(); } catch { s.close(); return; } // the browser reconnects and starts from the current state
        if (!v.allowed) { s.close(); return; }
        if (v.revision !== sent) { sent = v.revision; s.enqueue(enc.encode(`${polls === 1 ? "retry: 400\n" : ""}id: ${v.revision}\ndata: ${JSON.stringify({ revision: v.revision, changed_at: v.changed_at })}\n\n`)); return; }
        if (quiet >= 7) { s.enqueue(enc.encode(": ok\n\n")); return; }
      }
    },
    cancel() { gone = true; },
  }, { highWaterMark: 0 });
}
r.get("/live", { perm: "orders.read", summary: "Server-sent events: a revision number that rises with every change" }, (c, { http }) => new Response(liveStream(c, http.get("session")), { headers: { "content-type": "text/event-stream", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } }));

r.post("/public/basket", { perm: "public", summary: "Price a website basket and prepare its WhatsApp message. Nothing is booked until that message arrives", body: z.unknown() }, (c, { body, http }) => saveBasket(c, body, http.req.header("cf-connecting-ip") ?? "local"));
