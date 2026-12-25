import { describe, expect, it } from "vitest";
import { closes, median, quietSince, readChat, type ChatMessage } from "@easyswift/shared/chats";
import { at, DAY } from "@easyswift/shared/time";

const X = { hours: { open: "12:00", close: "00:00" }, addons: [], categories: [], services: [{ id: "ext", name_en: "Exterior wash", name_ar: "غسيل خارجي", kind: "service" }, { id: "gold", name_en: "Gold package", name_ar: "الباقة الذهبية", kind: "package" }] };
const T = at("2026-11-01", "14:00"), MIN = 60_000, m = (direction: string, min: number, body: string | null, type = "text"): ChatMessage => ({ direction, type, body, at: T + min * MIN }), read = (...l: ChatMessage[]) => readChat(l, X);

describe("one chat", () => {
  it("counts a booking conversation once, with the service named later in it", () => {
    const f = read(m("in", 0, "السلام عليكم ابي حجز باجر"), m("out", 6, "حياك، أي خدمة؟"), m("in", 9, "غسيل خارجي"), m("out", 10, "تمام"), m("in", 11, "شكرا"));
    expect(f.marks).toEqual([{ k: "request", at: T, s: ["ext"] }]); expect(f.replies.map((r) => r[1])).toEqual([6, 1]); expect(f).toMatchObject({ inbound: 3, outbound: 2, first_at: T, last_at: T + 11 * MIN, waiting_since: null });
  });
  it("a new request after a finished wash is a second request, even the next day", () => expect(read(m("in", 0, "ابي غسيل خارجي"), m("out", 90, "خلصنا الغسيل"), m("in", 1500, "ابي غسيل خارجي اليوم")).marks.map((x) => x.k)).toEqual(["request", "washed", "request"]));
  it("reads a price question as a question, not as a request", () => expect(read(m("in", 0, "بكم الغسيل الخارجي؟")).marks.map((x) => x.k)).toEqual(["price"]));
  it("waits from the first unanswered message and ignores thanks, a plain yes and reactions", () => {
    expect(read(m("in", 0, "ابي حجز"), m("in", 5, "وينكم؟")).waiting_since).toBe(T); expect(read(m("out", 0, "وصلنا"), m("in", 1, "يعطيك العافيه")).waiting_since).toBeNull(); expect(closes({ type: "text", body: "👍" })).toBe(true); expect(closes({ type: "text", body: "شكرا بس متى توصلون؟" })).toBe(false); expect(closes({ type: "image", body: null })).toBe(false);
  });
  it("finds nothing in a private chat and survives missing text", () => expect(read(m("in", 0, "كيف حالك؟ متى بترجع البيت"), m("out", 3, "العصر ان شاء الله"), m("in", 4, null, "media_placeholder")).marks).toEqual([]));
  it("sorts messages itself, because old chats arrive in any order", () => expect(read(m("out", 10, "حياك"), m("in", 0, "ابي حجز")).replies).toEqual([[T + 10 * MIN, 10]]));
});
describe("regulars", () => {
  it("needs three requests and twice the usual gap", () => {
    const w = (...d: number[]) => d.map((x) => T + x * DAY); expect(median([3, 1, 2, 10])).toBe(2.5); expect(quietSince(w(0, 14), T + 300 * DAY)).toBeNull();
    expect(quietSince(w(0, 14, 28), T + 50 * DAY)).toBeNull(); expect(quietSince(w(28, 0, 14), T + 57 * DAY)).toEqual({ gap: 14 * DAY, last: T + 28 * DAY }); expect(quietSince(w(0, 2, 4), T + 20 * DAY)).toBeNull();
  });
});
