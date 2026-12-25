/**
 * Reads a whole WhatsApp chat with the same fixed rules used for live messages, and keeps only moments and counts.
 * It says what was written. It never decides that a wash took place or that money was paid.
 */
import { extractBooking, foldText, type CatalogRef } from "./extract";
import { agrees, readStaff, type Hours } from "./talk";
import { DAY } from "./time";

export const MARK_KINDS = ["request", "price", "cancel", "complaint", "washed"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];
/** k: what was said, at: when, s: services named while asking. */
export interface Mark { k: MarkKind; at: number; s?: string[] }
export interface ChatMessage { direction: string; type: string; body: string | null; at: number }
export interface ChatFacts { inbound: number; outbound: number; first_at: number | null; last_at: number | null; waiting_since: number | null; marks: Mark[]; /** [moment of the reply, minutes the customer waited] */ replies: [number, number][] }
export interface Catalog { services: CatalogRef[]; addons: CatalogRef[]; categories: CatalogRef[]; hours: Hours }

const MARKS_KEPT = 200, REPLIES_KEPT = 60;
/** Messages this far apart belong to separate requests. */
const SAME: Record<MarkKind, number> = { request: 2 * DAY, price: DAY, cancel: DAY, complaint: 3 * DAY, washed: DAY / 2 };
const THANKS = /^(?:\s|شكرا|مشكور\S*|يعطيك|يعطيكم|العافيه|جزاك|الله|خير|تسلم\S*|ما قصرت\S*|thanks?|thank you|thx|ty|so much|a lot|🙏|❤️?|🌹|👍|👌|✅|🤝|[🏻-🏿]|[.!،,])+$/u;
/** A message that needs no answer: a plain yes, thanks or a reaction. */
export const closes = (m: Pick<ChatMessage, "type" | "body">) => m.type === "reaction" || (!!m.body && (agrees(m.body) || THANKS.test(foldText(m.body))));

export function readChat(list: ChatMessage[], x: Catalog): ChatFacts {
  const f: ChatFacts = { inbound: 0, outbound: 0, first_at: null, last_at: null, waiting_since: null, marks: [], replies: [] }, last = new Map<MarkKind, Mark & { seen: number }>();
  const mark = (k: MarkKind, at: number, s: string[] = []) => {
    const p = last.get(k); if (p && at - p.seen < SAME[k]) { p.seen = at; if (s.length) p.s = [...new Set([...(p.s ?? []), ...s])]; return; }
    const m = { k, at, seen: at, ...(s.length ? { s } : {}) }; last.set(k, m); f.marks.push(m);
  };
  let asked: number | null = null;
  for (const m of [...list].sort((a, b) => a.at - b.at)) {
    if (m.direction !== "in" && m.direction !== "out") continue;
    f.first_at ??= m.at; f.last_at = m.at;
    if (m.direction === "out") {
      f.outbound++; if (asked !== null) { f.replies.push([m.at, Math.round((m.at - asked) / 60_000)]); asked = null; }
      if (m.body && readStaff(m.body, m.at, x.hours).finished) { mark("washed", m.at); last.delete("request"); } // the next request is a new one
      continue;
    }
    f.inbound++; if (!closes(m)) asked ??= m.at;
    if (!m.body) continue;
    const e = extractBooking(m.body, m.at, x.services, x.categories, false, x.addons);
    if (e.intent === "booking") mark("request", m.at, e.service_ids); else if (e.intent === "price_question") mark("price", m.at, e.service_ids); else if (e.intent === "cancel") mark("cancel", m.at); else if (e.intent === "complaint") mark("complaint", m.at);
    else if (e.service_ids.length) mark("request", m.at, e.service_ids);
  }
  f.waiting_since = asked;
  f.marks = f.marks.map(({ k, at, s }) => ({ k, at, ...(s ? { s } : {}) })).slice(-MARKS_KEPT); f.replies = f.replies.slice(-REPLIES_KEPT);
  return f;
}
export const median = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
/** A regular has asked at least three times. They have gone quiet when twice their usual gap has passed, and never before three weeks. */
export function quietSince(requests: number[], now: number): { gap: number; last: number } | null {
  if (requests.length < 3) return null; const s = [...requests].sort((a, b) => a - b), gap = median(s.slice(1).map((v, i) => v - s[i]!))!, last = s.at(-1)!;
  return now - last > Math.max(2 * gap, 21 * DAY) ? { gap, last } : null;
}
