import { pointInGeometry, type Geometry, type LatLng } from "./geo";

export const AREA_STATUSES = ["inside", "outside", "review", "out_of_coverage"] as const;
export type AreaStatus = (typeof AREA_STATUSES)[number];
export interface GeoRule { id: string; min_inside: number; min_outside: number; allow_exceptions: number }
/** The boundary counts only when the owner has drawn and approved it. */
export interface Anchor { geometry: Geometry | null; approved: number }

/**
 * Where a visit stands relative to the rule's zone. Anything that cannot be known is "review":
 * no location, no approved boundary, or no coverage drawn. It is never guessed to be inside.
 */
export function areaStatus(point: LatLng | null, anchor: Anchor | null, coverage: "unknown" | "inside" | "outside"): AreaStatus {
  if (!point || !anchor?.geometry || !anchor.approved) return coverage === "outside" && point ? "out_of_coverage" : "review";
  if (pointInGeometry(point, anchor.geometry)) return "inside";
  return coverage === "outside" ? "out_of_coverage" : coverage === "inside" ? "outside" : "review";
}
export type RuleBlock = "area_review_required" | "below_minimum_vehicles" | null;
export interface RuleState { status: AreaStatus; reviewed: boolean; exception: boolean; cars: number; rule: Pick<GeoRule, "min_inside" | "min_outside"> | null }
export const requiredCars = (s: Pick<RuleState, "status" | "rule">) => (!s.rule ? 1 : s.status === "inside" ? s.rule.min_inside : s.rule.min_outside);
/** What stops a confirmation, if anything. Enough cars for the strictest case needs no area check, except far outside the coverage. */
export function ruleBlock(s: RuleState): RuleBlock {
  if (!s.rule || s.exception) return null;
  const need = requiredCars(s);
  if (s.status === "out_of_coverage" && !s.reviewed) return "area_review_required";
  if (s.cars >= need) return null;
  return s.status === "review" ? "area_review_required" : "below_minimum_vehicles";
}
