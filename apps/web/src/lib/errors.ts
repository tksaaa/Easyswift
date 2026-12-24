import { hasKey, type Key } from "@easyswift/shared/i18n";
import type { ApiErr, Row } from "./api";
import type { I18n } from "./i18n";
export const fieldErrors = (e: ApiErr | null | undefined): Record<string, string> => (e?.code === "validation" && Array.isArray(e.detail) ? Object.fromEntries((e.detail as { path: string; message: string }[]).map((x) => [x.path, x.message])) : {});
export const fieldMessage = (i: I18n, m: string) => i.t(hasKey(`v.${m}`) ? (`v.${m}` as Key) : /too big|<=/i.test(m) ? "v.too_long" : /expected|required|too small/i.test(m) ? "v.required" : "v.invalid");
/** A plain sentence for every error code, with the part the person can act on. */
export function errorText(i: I18n, e: ApiErr): string {
  const key = `e.${e.code}`, d = e.detail as Row | undefined, base = i.t(hasKey(key) ? key : "e.unknown", d && !Array.isArray(d) ? d : undefined);
  if (e.code === "schedule_problem" && Array.isArray(d?.problems)) return `${base} ${d.problems.map((p: string) => (hasKey(`p.${p}`) ? i.t(`p.${p}` as Key) : p)).join(i.sep)}`;
  if (e.code === "price_missing" && d) return `${base} (${i.pick(d, "name")})`;
  if (e.code === "duplicate_order" && d?.ref) return `${base} (${d.ref})`;
  if (e.code === "validation" && Array.isArray(d) && d.length) return `${base} ${d.map((x: Row) => (hasKey(`f.${x.path}`) ? i.t(`f.${x.path}` as Key) : x.path)).filter(Boolean).join(i.sep)}`;
  return base;
}
