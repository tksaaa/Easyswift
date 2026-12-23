import type { Permission } from "@easyswift/shared/access";
import type { NotifCategory } from "@easyswift/shared/notifications";
import { all, insert, run, uid, type Ctx, type Row } from "../lib";

export interface Notice { category: NotifCategory; severity?: "info" | "warning" | "critical"; user_id?: string; permission?: Permission; params?: Record<string, string | number>; link?: string; dedupe?: string }
/** Params carry references and counts only. Names, phones and message text stay behind the link. */
export const notice = (c: Ctx, n: Notice) => insert(c.env, "notifications", { id: uid("ntf"), at: c.now, category: n.category, severity: n.severity ?? "info", user_id: n.user_id, permission: n.permission, params: JSON.stringify(n.params ?? {}), link: n.link, dedupe_key: n.dedupe }, "ON CONFLICT DO NOTHING");
export const notify = async (c: Ctx, n: Notice) => { await notice(c, n).run(); };

const VISIBLE = `(n.user_id=?1 OR (n.user_id IS NULL AND n.permission IN (SELECT value FROM json_each(?2)))) AND NOT EXISTS (SELECT 1 FROM notification_prefs np WHERE np.user_id=?1 AND np.category=n.category AND np.enabled=0)`;
const who = (c: Ctx) => [c.actor.id, JSON.stringify([...c.actor.permissions])] as const;
export async function listNotifications(c: Ctx, o: { unread?: boolean; category?: string; limit: number; offset: number }): Promise<{ rows: Row[]; unread: number }> {
  const base = `FROM notifications n LEFT JOIN notification_reads r ON r.notification_id=n.id AND r.user_id=?1 WHERE ${VISIBLE}`;
  const rows = await all(c.env, `SELECT n.id,n.at,n.category,n.severity,n.params,n.link,(r.user_id IS NOT NULL) AS read ${base} AND (?3=0 OR r.user_id IS NULL) AND (?4 IS NULL OR n.category=?4) ORDER BY n.at DESC LIMIT ?5 OFFSET ?6`, ...who(c), o.unread ? 1 : 0, o.category ?? null, o.limit, o.offset);
  const u = await all<{ n: number }>(c.env, `SELECT COUNT(*) n ${base} AND r.user_id IS NULL`, ...who(c));
  return { rows: rows.map((r) => ({ ...r, params: JSON.parse(r.params || "{}") })), unread: u[0]?.n ?? 0 };
}
export const markRead = (c: Ctx, id: string | null) => run(c.env, `INSERT INTO notification_reads (notification_id,user_id,at) SELECT n.id,?1,?3 FROM notifications n WHERE ${VISIBLE} AND (?4 IS NULL OR n.id=?4) ON CONFLICT DO NOTHING`, ...who(c), c.now, id);
