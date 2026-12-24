import { describe, expect, it } from "vitest";
import { extractBooking } from "@easyswift/shared/extract";
import { agrees, changedLines, readCars, readCustomer, readReference, readStaff, readWhen } from "@easyswift/shared/talk";
import { at, timeOf, dayOf } from "@easyswift/shared/time";

const H = { open: "12:00", close: "00:00" }, D = "2026-12-24", now = at(D, "14:00");
const eta = (s: string, from = now) => { const e = readStaff(s, from, H).eta; return e ? `${dayOf(e.at) === dayOf(from) ? "" : "+"}${timeOf(e.at)}` : null; };
const SERVICES = [{ id: "ext", name_en: "Exterior wash", name_ar: "غسيل خارجي", kind: "service" }, { id: "full", name_en: "Exterior and interior wash", name_ar: "غسيل خارجي وداخلي", kind: "service" }, { id: "gold", name_en: "Gold package", name_ar: "الباقة الذهبية", kind: "package" }, { id: "silver", name_en: "Silver package", name_ar: "الباقة الفضية", kind: "package" }];
const CATS = [{ id: "sedan", name_en: "Sedan", name_ar: "صالون" }, { id: "suv", name_en: "SUV", name_ar: "فورويل" }], ADD = [{ id: "engine", name_en: "Engine cleaning", name_ar: "تنظيف المحرك" }, { id: "incense", name_en: "Car incense", name_ar: "تبخير المركبة" }];
const read = (s: string) => extractBooking(s, now, SERVICES, CATS, false, ADD);

describe("amounts next to a statement", () => {
  it.each([["خلصنا الغسيل واستلمنا 50 كاش", 5000, false], ["استلمنا المبلغ كاش", null, false], ["استلمنا كاش منه 70", null, true], ["استلمت المبلغ عن 3 سيارات كاش", null, false]] as const)("%s", (s, amount, unclear) => { const p = readStaff(s, Date.UTC(2026, 11, 24, 8), { open: "08:00", close: "22:00" }).payment; expect([p?.amount_minor, p?.unclear]).toEqual([amount, unclear]); });
});
describe("cars", () => {
  it.each([["عندي ثلاث سيارات", 3], ["ابا غسيل سيارتين", 2], ["ابا غسيل سيارة", 1], ["3 سيارات", 3], ["٤ سيارات", 4], ["عندي 2 مواتر", 2], ["two cars please", 2], ["ابي غسيل لسيارتين صالون", 2], ["غسيل للسيارة", 1], ["لثلاث سيارات", 3], ["عدد السيارات: 5", 5], ["2 فورويل و 1 صالون", 3], ["الساعة 5 سيارتين", 2]])("%s", (s, n) => expect(readCars(s).count).toBe(n));
  it("splits by type and asks when the number is missing", () => { expect(readCars("2 فورويل و 1 صالون").groups).toEqual([{ kind: "sedan", count: 1 }, { kind: "suv", count: 2 }]); expect(readCars("ابا غسيل سيارات البيت")).toMatchObject({ count: null, unclear: true }); expect(readCars("السلام عليكم")).toMatchObject({ count: null, unclear: false }); });
});
describe("arrival time", () => {
  it.each([["بوصلك بعد ساعة", "15:00"], ["بعد ساعتين بكون عندك", "16:00"], ["بعد نص ساعة", "14:30"], ["بوصلك الساعة 5", "17:00"], ["الساعة 7 بكون عندك", "19:00"], ["الساعة ٧ ونص بكون عندك", "19:30"], ["بعد ساعة ونص نوصلك", "15:30"], ["بعد 20 دقيقة", "14:20"], ["بعد خمسة وأربعين دقيقة بكون عندك", "14:45"], ["بوصلك الساعة خمس الا ربع", "16:45"], ["I will be there in an hour", "15:00"], ["Arriving at 6:30 pm", "18:30"], ["باجر الساعة 4 العصر بنكون عندك", "+16:00"]])("%s", (s, v) => expect(eta(s)).toBe(v));
  it("marks relative times as approximate and inferred hours as less certain", () => { expect(readStaff("بعد ساعة", now, H).eta).toMatchObject({ approx: true, confidence: 90 }); expect(readStaff("بوصلك الساعة 5", now, H).eta).toMatchObject({ approx: false, confidence: 85 }); expect(readStaff("تقريبا الساعة 5 العصر بكون عندك", now, H).eta!.approx).toBe(true); });
  it("crosses midnight and never answers with the past", () => { expect(eta("بعد ساعتين بكون عندك", at(D, "23:00"))).toBe("+01:00"); expect(eta("بوصلك الساعة 5", at(D, "18:00"))).toBe("+17:00"); });
  it("does not read opening hours or prices as an arrival", () => { expect(eta("دوامنا يبدأ الساعة 12 الظهر كل يوم")).toBeNull(); expect(eta("السعر 45 درهم")).toBeNull(); expect(readWhen("ممكن باجر", now, H)).toBeNull(); });
});
describe("agreement", () => {
  it.each(["تمام تعال", "هيه تعال", "تمام", "اوكي", "👍", "حياك الله", "ok perfect", "نعم مناسب", "تمام ان شاء الله"])("yes: %s", (s) => expect(agrees(s)).toBe(true));
  it.each(["لا", "تمام بس الساعة 6", "تمام؟", "ما يناسبني", "كم السعر", "اوكي بعدين اخبرك", "ok but later"])("not yes: %s", (s) => expect(agrees(s)).toBe(false));
});
describe("progress and money", () => {
  const s = (x: string) => readStaff(x, now, H);
  it("reads plain statements", () => { for (const x of ["بدينا الغسيل", "بدينا الحين", "We started washing"]) expect(s(x).started, x).toBe(true); for (const x of ["خلصنا الغسيل", "السيارة جاهزة", "تم الغسيل", "خلصنا", "Your car is ready"]) expect(s(x).finished, x).toBe(true); expect(s("في الطريق").on_way).toBe(true); });
  it("ignores questions, plans, promises and denials", () => { for (const x of ["خلصنا الغسيل؟", "ما خلصنا الغسيل", "بعد ما خلصنا الغسيل بنخبرك", "بنخلص الغسيل بعد ساعة", "لسه ما بدينا الغسيل", "خلصنا من سيارة ثانية وجايينك"]) expect([s(x).finished, s(x).started], x).toEqual([false, false]); for (const x of ["استلمت المبلغ؟", "ما وصل التحويل", "اذا وصل التحويل بخبرك", "ما استلمت المبلغ", "كم المبلغ", "المبلغ 60 درهم"]) expect(s(x).payment, x).toBeNull(); });
  it("reads amount and method only when they are stated once", () => {
    expect(s("استلمت المبلغ").payment).toEqual({ amount_minor: null, method: null, unclear: false }); expect(s("استلمت 60 درهم كاش").payment).toEqual({ amount_minor: 6000, method: "cash", unclear: false }); expect(s("وصل التحويل 47.50 درهم").payment).toEqual({ amount_minor: 4750, method: "bank_transfer", unclear: false }); expect(s("received the payment by card").payment).toMatchObject({ method: "card" });
    expect(s("استلمت 30 درهم كاش و 30 درهم تحويل")).toMatchObject({ payment: { method: null, unclear: true } }); expect(s("خلصنا الغسيل واستلمت المبلغ كاش")).toMatchObject({ finished: true, payment: { method: "cash" } });
  });
  it("never treats a customer's promise as money", () => { expect(readCustomer("بدفع لك بعدين", now, H)).toMatchObject({ pay_later: true, paid_claim: false }); expect(readCustomer("حولت لك المبلغ", now, H)).toMatchObject({ paid_claim: true }); });
});
describe("requests", () => {
  it("understands how people name services and extras", () => { expect(read("ابا غسيل داخلي وخارجي")).toMatchObject({ intent: "booking", service_ids: ["full"] }); expect(read("ابا غسيل خارجي وتنظيف المحرك")).toMatchObject({ service_ids: ["ext"], addon_ids: ["engine"] }); expect(read("ابا الذهبية مع بخور")).toMatchObject({ service_ids: ["gold"], addon_ids: ["incense"] }); expect(read("تقدرون تيون اليوم؟")).toMatchObject({ intent: "booking", day: D }); });
  it("asks instead of choosing between two services, and does not mistake a colour for a package", () => { expect(read("ابا الباقة الذهبية أو الباقة الفضية")).toMatchObject({ service_ids: [], service_unclear: true }); expect(read("ابا غسيل سيارتي الفضية").service_ids).toEqual([]); });
  it("finds website references and edited lines", () => { expect(readReference("رقم الطلب: ES-7KM3P")).toBe("ES-7KM3P"); expect(readReference("ES-000123")).toBeNull(); expect(readReference("ES-1234567")).toBeNull(); expect(changedLines("أ\nعدد السيارات: 1", "أ\nعدد السيارات: 3\nشكرا")).toEqual(["عدد السيارات: 1"]); expect(changedLines("a\nb", "a\n b!\nthanks")).toEqual([]); });
});
