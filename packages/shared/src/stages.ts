/** The three stages people work with. The detailed statuses behind them stay in the database. */
import type { OrderStatus } from "./orders";
export const STAGES = ["open", "washing", "completed"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_COLOR: Record<Stage, string> = { open: "#2f6fd6", washing: "#c2570c", completed: "#1f8f4d" };
/** Paid in full at some point. A later refund does not reopen the job, and a visit covered by a subscription owes nothing. */
export const settled = (o: { paid_minor: number; total_minor: number }) => o.paid_minor >= o.total_minor;
export function stageOf(o: { status: string; paid_minor: number; total_minor: number }): Stage | "cancelled" {
  const s = o.status as OrderStatus;
  if (s === "cancelled") return "cancelled";
  if (s === "completed") return settled(o) ? "completed" : "washing";
  return s === "washing" || s === "quality_check" ? "washing" : "open";
}
export const isWashed = (s: string) => s === "quality_check" || s === "completed";

/** Problems visible in the booking itself. They disappear on their own once the missing detail arrives. */
export const ISSUES = ["missing_location", "unknown_service", "vehicle_type", "unclear_count", "unconfirmed_time", "out_of_coverage", "area_review", "below_minimum"] as const;
export type Issue = (typeof ISSUES)[number];
/** Raised by an event and kept until a person decides. */
export const EXCEPTIONS = ["ambiguous_booking", "duplicate_suspicion", "payment_claim", "payment_unclear", "amount_mismatch", "eta_change", "time_conflict", "time_problem", "message_edited", "price_changed", "reference_unknown", "reference_reused", "addon_unclear", "cancel_request", "reschedule_request", "unmatched_update", "message_withdrawn", "subscription_problem"] as const;
export type ExceptionKind = (typeof EXCEPTIONS)[number];
export interface IssueInput { status: string; lat: number | null; items: number; requested_service: boolean; count_unclear: number; eta_status: string | null; scheduled_start: number | null; area_status: string; area_reviewed: number; rule_exception: number; vehicle_count: number; required_vehicles: number; rule_id: string | null }
export function issuesOf(o: IssueInput): Issue[] {
  if (["washing", "quality_check", "completed", "cancelled"].includes(o.status)) return [];
  const out: Issue[] = [], draft = o.status === "draft" || o.status === "pending_confirmation";
  if (o.lat == null) out.push("missing_location");
  if (!o.items) out.push(o.requested_service ? "vehicle_type" : "unknown_service");
  if (o.count_unclear) out.push("unclear_count");
  if (o.eta_status !== "confirmed" && (draft || o.eta_status === "proposed")) out.push("unconfirmed_time");
  if (o.lat != null && draft && o.area_status === "out_of_coverage" && !o.area_reviewed && !o.rule_exception) out.push("out_of_coverage");
  else if (o.lat != null && draft && o.rule_id && !o.rule_exception && o.vehicle_count < o.required_vehicles) out.push(o.area_status === "review" ? "area_review" : "below_minimum");
  return out;
}
