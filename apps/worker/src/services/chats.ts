import { MARK_KINDS, median, quietSince, readChat, type Catalog, type ChatFacts, type Mark } from "@easyswift/shared/chats";
import type { CatalogRef } from "@easyswift/shared/extract";
import { DAY, dayOf, timeOf, weekday } from "@easyswift/shared/time";
import type { Env } from "../env";
import { all, batch, one, st, type Ctx, type Row } from "../lib";
import { getSettings } from "./settings";

/** Added to the same batch as a new message, so a chat with something unread by the rules is never missed. */
export const touched = (env: Env, conversation: string) => st(env, "INSERT INTO chat_facts (conversation_id,rev) VALUES (?,1) ON CONFLICT(conversation_id) DO UPDATE SET rev=rev+1", conversation);
export const unreadChats = async (env: Env) => (await one<{ n: number }>(env, "SELECT COUNT(*) n FROM chat_facts WHERE rev>read_rev"))!.n;

const LIMIT = 3000; // the newest messages of one chat
async function catalog(c: Ctx): Promise<Catalog> {
  const [offered, categories, s] = await Promise.all([all<CatalogRef>(c.env, "SELECT id,name_en,name_ar,kind FROM services WHERE active=1"), all<CatalogRef>(c.env, "SELECT id,name_en,name_ar FROM vehicle_categories WHERE active=1"), getSettings(c.env)]);
  return { services: offered.filter((x) => x.kind !== "addon"), addons: offered.filter((x) => x.kind === "addon"), categories, hours: { open: s.open_time, close: s.close_time } };
}
/** Reads chats that changed. Stops when the time is used up and says how many are left. Reading a chat twice gives the same result. */
export async function readChats(c: Ctx, budget = 15_000): Promise<{ read: number; left: number }> {
  const until = Date.now() + budget, x = await catalog(c); let read = 0;
  while (Date.now() < until) {
    const list = await all<{ id: string; rev: number; marks: string; first_at: number | null }>(c.env, "SELECT conversation_id id,rev,marks,first_at FROM chat_facts WHERE rev>read_rev LIMIT 10"); if (!list.length) return { read, left: 0 };
    const chats = await batch(c.env, list.map((v) => st(c.env, "SELECT direction,type,body,COALESCE(provider_at,created_at) at FROM messages WHERE conversation_id=? AND direction<>'note' ORDER BY created_at DESC LIMIT ?", v.id, LIMIT)));
    await batch(c.env, list.map((v, i) => {
      const messages = (chats[i]!.results ?? []) as { direction: string; type: string; body: string | null; at: number }[], f = readChat(messages, x);
      // Text removed by the retention setting can no longer be read, so what was already noted from before that point stays.
      const readable = messages.filter((m) => m.body !== null).reduce((a, m) => Math.min(a, m.at), Infinity), kept = (JSON.parse(v.marks) as Mark[]).filter((m) => m.at < readable);
      return st(c.env, "UPDATE chat_facts SET read_rev=?,read_at=?,inbound=?,outbound=?,first_at=?,last_at=?,waiting_since=?,marks=?,replies=? WHERE conversation_id=?", v.rev, c.now, f.inbound, f.outbound, [v.first_at, f.first_at].filter((x) => x !== null).sort((a, b) => a - b)[0] ?? null, f.last_at, f.waiting_since, JSON.stringify([...kept, ...f.marks].slice(-200)), JSON.stringify(f.replies), v.id);
    }));
    read += list.length;
  }
  return { read, left: await unreadChats(c.env) };
}

export const SPANS = [30, 90, 180] as const;
interface Fact extends Omit<ChatFacts, "marks" | "replies"> { id: string; customer_id: string; name: string; opted_out: number; status: string; last_order: number | null; marks: Mark[]; replies: [number, number][] }
/**
 * What the chats say, worked out by fixed rules. These are requests and questions people wrote, not recorded sales.
 * `people: false` leaves out every name and conversation, for the agent.
 */
export async function chatInsights(c: Ctx, days: number, people = true): Promise<Row> {
  const from = c.now - days * DAY, raw = await all(c.env, `SELECT f.*,v.id,v.customer_id,k.name,k.opted_out,k.status,(SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id=v.customer_id AND o.status<>'cancelled') last_order
    FROM chat_facts f JOIN conversations v ON v.id=f.conversation_id JOIN customers k ON k.id=v.customer_id WHERE f.read_rev>0 AND f.last_at>=?`, Math.min(from, c.now - 400 * DAY));
  const chats = raw.map((r) => ({ ...r, marks: JSON.parse(r.marks), replies: JSON.parse(r.replies) }) as unknown as Fact).filter((f) => f.status !== "erased"), active = chats.filter((f) => f.last_at! >= from), business = active.filter((f) => f.marks.length || f.last_order);
  const inside = (f: Fact, k: string) => f.marks.filter((m) => m.k === k && m.at >= from), count = (k: string) => business.reduce((n, f) => n + inside(f, k).length, 0), requests = business.flatMap((f) => inside(f, "request"));
  const asking = business.filter((f) => inside(f, "request").length);
  // a price question that nothing followed: no request, no wash and no booking after it
  const price_only = business.filter((f) => { const p = inside(f, "price").at(-1); return p && !f.opted_out && c.now - p.at > DAY / 2 && !f.marks.some((m) => (m.k === "request" || m.k === "washed" || m.k === "cancel") && m.at > p.at) && !(f.last_order && f.last_order > p.at); }).map((f) => ({ f, at: inside(f, "price").at(-1)!.at })).sort((a, b) => b.at - a.at);
  const quiet = chats.filter((f) => !f.opted_out).flatMap((f) => { const q = quietSince(f.marks.filter((m) => m.k === "request").map((m) => m.at), c.now); return q && !(f.last_order && f.last_order > q.last) ? [{ f, at: q.last, gap_days: Math.round(q.gap / DAY) }] : []; }).sort((a, b) => b.at - a.at);
  const waiting = business.filter((f) => f.waiting_since && f.waiting_since > c.now - 7 * DAY).map((f) => ({ f, at: f.waiting_since! })).sort((a, b) => a.at - b.at);
  const names = new Map((await all(c.env, "SELECT id,name_en,name_ar FROM services")).map((s) => [s.id, s])), wanted = new Map<string, number>(); for (const m of [...requests, ...business.flatMap((f) => inside(f, "price"))]) for (const s of m.s ?? []) wanted.set(s, (wanted.get(s) ?? 0) + 1);
  const grid = new Map<string, number>(), weeks = new Map<string, number>(); for (const m of requests) { const d = dayOf(m.at), h = Number(timeOf(m.at).slice(0, 2)), k = `${weekday(d)}:${h}`; grid.set(k, (grid.get(k) ?? 0) + 1); }
  const span = Math.min(days, 180), n = Math.floor(span / 7); for (let i = n - 1; i >= 0; i--) weeks.set(dayOf(c.now - (i * 7 + 6) * DAY), 0); const starts = [...weeks.keys()]; for (const m of requests) { const d = dayOf(m.at), w = starts.filter((s) => s <= d).at(-1); if (w) weeks.set(w, weeks.get(w)! + 1); }
  const first = chats.reduce((a, f) => Math.min(a, f.first_at ?? Infinity), Infinity), who = (l: { f: Fact; at: number; gap_days?: number }[]) => (people ? l.slice(0, 50).map(({ f, at, gap_days }) => ({ id: f.id, name: f.name, at, ...(gap_days !== undefined ? { gap_days } : {}) })) : undefined);
  return {
    days, from, since: first === Infinity ? null : first, unread: await unreadChats(c.env),
    totals: { chats: active.length, business: business.length, other: active.length - business.length, requests: requests.length, customers: asking.length, repeat: asking.filter((f) => f.marks.filter((m) => m.k === "request").length > 1).length, ...Object.fromEntries(MARK_KINDS.filter((k) => k !== "request").map((k) => [k, count(k)])), price_only: price_only.length, quiet: quiet.length, waiting: waiting.length, reply_minutes: median(business.flatMap((f) => f.replies.filter(([at]) => at >= from).map(([, m]) => m))) },
    services: [...wanted].map(([id, n]) => ({ id, n, name_en: names.get(id)?.name_en ?? id, name_ar: names.get(id)?.name_ar ?? id })).sort((a, b) => b.n - a.n),
    hours: [...grid].map(([k, orders]) => ({ weekday: Number(k.split(":")[0]), hour: Number(k.split(":")[1]), orders })), weeks: [...weeks].map(([day, requests]) => ({ day, requests })),
    price_only: who(price_only), quiet: who(quiet), waiting: who(waiting),
  };
}
