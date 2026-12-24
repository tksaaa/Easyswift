import type { ExceptionKind } from "@easyswift/shared/stages";
import { insert, one, st, uid, type Ctx, type Row } from "../lib";

/** Where an automatic step came from. Rows hold ids, times and numbers; the message text stays in `messages`. */
export interface Source { message_id?: string | null; conversation_id?: string | null; message_at?: number | null }
export type Basis = "confirmed" | "ai" | "estimated" | "corrected";
const KEEP = ["status", "scheduled_start", "eta_at", "eta_by", "eta_status", "vehicle_count", "total_minor", "paid_minor", "payment_status", "location_status", "area_status", "version"];
export const snap = (o: Row | null | undefined) => (o ? Object.fromEntries(KEEP.map((k) => [k, o[k] ?? null])) : null);
export const current = (c: Ctx, id: string) => one(c.env, "SELECT * FROM orders WHERE id=?", id);
export interface Evidence { action: string; rule: string; basis: Basis; confidence?: number | null; order_id?: string | null; extracted?: Row; before?: Row | null; after?: Row | null; result: string }
export const evidence = (c: Ctx, s: Source, e: Evidence) => insert(c.env, "automation_events", { id: uid("evd"), at: c.now, message_id: s.message_id, conversation_id: s.conversation_id, message_at: s.message_at, order_id: e.order_id, action: e.action, rule: e.rule, basis: e.basis, confidence: e.confidence, extracted: e.extracted ? JSON.stringify(e.extracted) : null, before: e.before ? JSON.stringify(e.before) : null, after: e.after ? JSON.stringify(e.after) : null, result: e.result, actor_id: c.actor.id });
/** Asks a person. The key keeps a repeated event from asking twice, and an answered question from coming back. */
export const raise = (c: Ctx, s: Source, x: { kind: ExceptionKind; order_id?: string | null; detail?: Row; key?: string }) => insert(c.env, "order_exceptions", { id: uid("exc"), created_at: c.now, kind: x.kind, order_id: x.order_id, conversation_id: s.conversation_id, message_id: s.message_id, detail: x.detail ? JSON.stringify(x.detail) : null, dedupe_key: x.key ?? `${x.kind}:${x.order_id ?? "-"}:${s.message_id ?? c.cid}` }, "ON CONFLICT DO NOTHING");
export const settleExceptions = (c: Ctx, order: string, kinds: ExceptionKind[]) => st(c.env, "UPDATE order_exceptions SET status='resolved',resolved_at=?,resolved_by=? WHERE order_id=? AND status='open' AND kind IN (SELECT value FROM json_each(?))", c.now, c.actor.id, order, JSON.stringify(kinds));
