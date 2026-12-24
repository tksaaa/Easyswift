import { AUTHORITATIVE, MEMORY_CATEGORIES } from "@easyswift/shared/ai";
import { foldText } from "@easyswift/shared/extract";
import { all, ApiError, audit, bad, batch, can, conflict, insert, one, run, uid, type Ctx, type Row } from "../lib";
import { getSettings } from "../services/settings";
import { ruleOn } from "../services/visits";
import { dayOf } from "@easyswift/shared/time";
import { event, must } from "./core";
import { offers } from "./creative";

/* Three kinds of knowledge, never mixed: settings and price lists (the truth), memories the owner approved, and suggestions waiting for the owner. */
export const personal = (s: string) => /(?:\+|00)?[\d٠-٩][\d٠-٩\s-]{7,}[\d٠-٩]|[\w.+-]+@[\w-]+\.\w{2,}/.test(s);
const revision = (c: Ctx, m: Row) => insert(c.env, "ai_memory_revisions", { id: uid("amr"), at: Date.now(), memory_id: m.id, version: m.version, title: m.title, body: m.body, status: m.status, actor_id: c.actor.id });

export async function propose(c: Ctx, i: { category: string; title: string; body: string }, o: { source: "owner" | "agent"; ref?: string | null }) {
  if (!(MEMORY_CATEGORIES as readonly string[]).includes(i.category)) throw bad("category_unknown");
  if (personal(`${i.title} ${i.body}`)) throw bad("memory_personal_data"); // customers do not belong in long-term memory
  const now = Date.now(), approved = o.source === "owner" && can(c, "ai.manage"), id = uid("mem"), row = { id, title: i.title.trim().slice(0, 160), body: i.body.trim().slice(0, 2000), status: approved ? "approved" : "proposed", version: 1 };
  if (!row.title || !row.body) throw bad("memory_empty");
  await batch(c.env, [insert(c.env, "ai_memories", { ...row, created_at: now, updated_at: now, category: i.category, source: o.source, source_ref: o.ref, created_by: c.actor.id, approved_by: approved ? c.actor.id : null, approved_at: approved ? now : null }), revision(c, row), event(c, "memory", row.status, { memory: id, category: i.category }), audit(c, "ai.memory.create", "ai_memory", id, { category: i.category, status: row.status })]);
  return { id, status: row.status };
}
export async function edit(c: Ctx, id: string, p: { title?: string; body?: string; category?: string; status?: "approved" | "rejected"; version: number }) {
  if (!can(c, "ai.manage")) throw new ApiError(403, "forbidden", { permission: "ai.manage" });
  const m = await must(c.env, "SELECT * FROM ai_memories WHERE id=? AND status<>'deleted'", id), next = { id, title: (p.title ?? m.title).trim(), body: (p.body ?? m.body).trim(), status: p.status ?? m.status, version: m.version + 1 };
  if (personal(`${next.title} ${next.body}`)) throw bad("memory_personal_data"); if (!next.title || !next.body) throw bad("memory_empty");
  if (!(await run(c.env, "UPDATE ai_memories SET title=?1,body=?2,category=?3,status=?4,version=version+1,updated_at=?5,approved_by=CASE WHEN ?4='approved' THEN ?6 ELSE approved_by END,approved_at=CASE WHEN ?4='approved' THEN ?5 ELSE approved_at END WHERE id=?7 AND version=?8", next.title, next.body, p.category ?? m.category, next.status, Date.now(), c.actor.id, id, p.version))) throw conflict("stale_record");
  await batch(c.env, [revision(c, next), event(c, "memory", next.status === m.status ? "edited" : next.status, { memory: id }), audit(c, "ai.memory.update", "ai_memory", id, { status: next.status })]);
}
/** Deleting removes the text from memory and from its history copy in use; the audit trail keeps only that it happened. */
export async function remove(c: Ctx, id: string) {
  if (!can(c, "ai.manage")) throw new ApiError(403, "forbidden", { permission: "ai.manage" });
  const m = await must(c.env, "SELECT * FROM ai_memories WHERE id=? AND status<>'deleted'", id), v = { id, title: "—", body: "—", status: "deleted", version: m.version + 1 };
  await batch(c.env, [c.env.DB.prepare("UPDATE ai_memories SET status='deleted',title='—',body='—',version=version+1,updated_at=? WHERE id=?").bind(Date.now(), id), revision(c, v), event(c, "memory", "deleted", { memory: id }), audit(c, "ai.memory.delete", "ai_memory", id)]);
}
export const list = (c: Ctx, q: { q?: string; category?: string; status?: string; limit: number; offset: number }) => all(c.env, "SELECT m.*,k.enabled category_enabled,u.name creator FROM ai_memories m JOIN ai_memory_categories k ON k.id=m.category LEFT JOIN users u ON u.id=m.created_by WHERE m.status<>'deleted' AND (?1 IS NULL OR m.category=?1) AND (?2 IS NULL OR m.status=?2) AND (?3 IS NULL OR m.title LIKE ?3 OR m.body LIKE ?3) ORDER BY m.status='proposed' DESC,m.updated_at DESC LIMIT ?4 OFFSET ?5", q.category ?? null, q.status ?? null, q.q ? `%${q.q.replace(/[%_]/g, "")}%` : null, q.limit, q.offset);

/** Live truth from settings and price lists, read fresh for every task so that a chat can never overwrite it. */
export async function facts(c: Ctx): Promise<string> {
  const s = await getSettings(c.env), [rule, list_, fleet] = await Promise.all([ruleOn(c, dayOf(c.now)), offers(c), one(c.env, "SELECT (SELECT COUNT(*) FROM fleet_vehicles WHERE status='active') vehicles,(SELECT COUNT(*) FROM teams WHERE active=1) teams,(SELECT COUNT(*) FROM employees WHERE status='active') employees,(SELECT approved FROM zones WHERE id='zone_al_amrah') boundary")]);
  return [`Name: ${s.business_name_en} / ${s.business_name_ar}. Mobile car wash. Public wording for the area: "the city of Al Ain" / "مدينة العين" (do not name Al Khaznah in public texts; operations cover Al Khaznah to Al Ain).`,
    `Open every day ${s.open_time}-${s.close_time === "00:00" ? "24:00" : s.close_time} (Asia/Dubai). About ${s.standard_wash_min} minutes per car. ${fleet!.vehicles} service vehicle(s), ${fleet!.teams} team(s), ${fleet!.employees} active employee profile(s).`,
    `Area rule: ${rule ? `inside Al Amrah at least ${rule.min_inside} car, outside at least ${rule.min_outside} cars per visit; a manager may allow an exception. Boundary ${fleet!.boundary ? "approved" : "not drawn yet, so locations need a person's review"}.` : "none active."}`,
    `VAT ${s.vat_enabled ? `${s.vat_bp / 100}%, ${s.prices_include_vat ? "already inside listed prices" : "added to listed prices"}` : "off"}. Travel fee: decided by a manager for each booking, never automatic. No cancellation fee. Payment: cash, card, bank transfer.`,
    `Price list (AED): ${list_.filter((o) => o.from_minor != null).map((o) => `${o.name_en} / ${o.name_ar} [${o.id}]: ${o.prices.map((p) => `${p.minor / 100}${p.category_en ? ` ${p.category_en}` : ""}`).join(", ")}${o.kind === "plan" ? ` (${o.note_en})` : ""}`).join("; ") || "empty"}`].join("\n");
}
/** Approved memories only, from categories that are switched on, most relevant first. Suggestions are never used. */
export async function recall(c: Ctx, goal: string): Promise<{ text: string; ids: string[] }> {
  const rows = await all(c.env, "SELECT m.id,m.category,m.title,m.body,m.approved_at FROM ai_memories m JOIN ai_memory_categories k ON k.id=m.category WHERE m.status='approved' AND k.enabled=1 ORDER BY m.updated_at DESC LIMIT 200"), words = foldText(goal).split(/\s+/).filter((w) => w.length > 2), score = (r: Row) => { const t = foldText(`${r.title} ${r.body}`); return words.reduce((n, w) => n + (t.includes(w) ? 2 : 0), 0) + (["brand", "marketing", "owner_preferences", "policies", "decisions"].includes(r.category) ? 1 : 0); };
  const best = rows.map((r) => ({ r, s: score(r) })).sort((a, b) => b.s - a.s).slice(0, 25).map((x) => x.r);
  return { ids: best.map((r) => r.id), text: best.map((r) => `- [${r.category}${AUTHORITATIVE.includes(r.category) ? ", explains settings; settings win if they differ" : ""}] ${r.title}: ${r.body}`).join("\n") };
}
