/** Rule-based reading of a customer message. It only reports what the text says; it never guesses a price, a place or a person. */
import { addDays, at, dayOf, weekday } from "./time";
export const INTENTS = ["booking", "price_question", "cancel", "reschedule", "complaint", "opt_out", "other"] as const;
export type Intent = (typeof INTENTS)[number];
export interface Extraction { intent: Intent; service_ids: string[]; day: string | null; time: string | null; vehicle: { make: string | null; category_id: string | null; color: string | null }; missing: ("service" | "date" | "time" | "vehicle" | "location")[] }
export interface CatalogRef { id: string; name_en: string; name_ar: string }

export const foldText = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[\u064b-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\s+/g, " ").trim();
const has = (t: string, ...w: string[]) => w.some((x) => t.includes(x));
const MAKES: [string, ...string[]][] = [["Toyota", "تويوتا"], ["Nissan", "نيسان"], ["Lexus", "لكزس"], ["Mercedes", "مرسيدس"], ["BMW", "بي ام"], ["Land Rover", "رنج", "range rover"], ["Ford", "فورد"], ["GMC", "جمس"], ["Chevrolet", "شفر"], ["Honda", "هوندا"], ["Hyundai", "هيونداي"], ["Kia", "كيا"], ["Audi", "اودي"], ["Porsche", "بورش"], ["Mitsubishi", "متسوبيشي"], ["Tesla", "تسلا"], ["Jeep", "جيب"], ["Mazda", "مازدا"], ["Infiniti", "انفينيتي"]];
const COLORS: [string, ...string[]][] = [["white", "ابيض", "بيضا"], ["black", "اسود", "سودا"], ["silver", "فضي"], ["grey", "رمادي", "gray"], ["red", "احمر", "حمرا"], ["blue", "ازرق", "زرقا"]];
/** Words people use for the same kind of car, already folded. */
const TYPES = [["صالون", "سيدان", "sedan", "saloon"], ["فورويل", "فور ويل", "دفع رباعي", "suv", "4x4", "four wheel"]];
const DAYS = [["sunday", "الاحد"], ["monday", "الاثنين"], ["tuesday", "الثلاثاء"], ["wednesday", "الاربعاء"], ["thursday", "الخميس"], ["friday", "الجمعه"], ["saturday", "السبت"]];

function readDay(t: string, today: string): string | null {
  if (has(t, "بعد بكره", "بعد باجر", "عقب باجر", "day after tomorrow")) return addDays(today, 2);
  if (has(t, "بكره", "باجر", "غدا", "tomorrow")) return addDays(today, 1);
  if (has(t, "اليوم", "today", "tonight", "الحين", "الليله")) return today;
  const iso = t.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/); if (iso) return iso[0];
  const dm = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (dm) { const y = Number(today.slice(0, 4)), d = `${y}-${dm[2]!.padStart(2, "0")}-${dm[1]!.padStart(2, "0")}`; if (Number(dm[2]) <= 12 && Number(dm[1]) <= 31) return d < today ? `${y + 1}${d.slice(4)}` : d; }
  for (let i = 0; i < 7; i++) if (has(t, ...DAYS[i]!)) return addDays(today, (i - weekday(today) + 7) % 7 || 7);
  return null;
}
function readTime(t: string): string | null {
  const m = t.match(/(?:الساعه|ساعه|at|@)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|صباحا|الصبح|ص\b|مساء|العصر|المغرب|الليل|الظهر|م\b)?/) ?? t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|صباحا|الصبح|مساء|العصر|المغرب|الليل|الظهر)/) ?? t.match(/\b(\d{1,2}):(\d{2})\b()/);
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] ?? 0), p = m[3] ?? "";
  if (h > 23 || min > 59) return null;
  if (/pm|مساء|العصر|المغرب|الليل|^م$/.test(p) && h < 12) h += 12;
  else if (/الظهر/.test(p) && h < 11) h += 12;
  else if (/am|صباحا|الصبح|^ص$/.test(p) && h === 12) h = 0;
  else if (!p && h < 12 && !m[0].includes(":")) return null; // "5" alone is ambiguous: ask instead of guessing
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
export function extractBooking(text: string, now: number, services: CatalogRef[], categories: CatalogRef[], hasLocation = false): Extraction {
  const t = foldText(text.slice(0, 2000));
  let intent: Intent = "other";
  if (/^(stop|unsubscribe|ايقاف|توقف|الغاء الاشتراك)[.! ]*$/.test(t)) intent = "opt_out";
  else if (/(^| )(الغي?|الغاء|الغوا|الغيه|الغيها|[نتي]لغي|كنسل\S*)(?= |$|[.!؟?،])/.test(t) || has(t, "cancel")) intent = "cancel"; // whole words: "الغسيل" (the wash) also starts with "الغ"
  else if (has(t, "تاجيل", "اجل الموعد", "غير الموعد", "تغيير الموعد", "reschedul")) intent = "reschedule";
  else if (has(t, "شكوي", "خدش", "مو نظيف", "complain", "scratch", "damaged")) intent = "complaint";
  else if (has(t, "حجز", "احجز", "ابي غسيل", "اريد غسيل", "ابغي غسيل", "ابا غسيل", "موعد", "book", "appointment", "wash my", "need a wash", "تغسلون", "غسيل")) intent = "booking";
  if ((intent === "other" || intent === "booking") && has(t, "كم سعر", "بكم", "السعر", "الاسعار", "how much", "price")) intent = "price_question";
  const match = (c: CatalogRef[]) => c.filter((s) => t.includes(foldText(s.name_en)) || t.includes(foldText(s.name_ar))).sort((a, b) => b.name_ar.length - a.name_ar.length);
  const today = dayOf(now), day = readDay(t, today), time = readTime(t);
  const pick = (l: [string, ...string[]][]) => l.find(([k, ...w]) => has(t, foldText(k), ...w))?.[0] ?? null;
  const found = match(services).slice(0, 1), service_ids = found.map((s) => s.id);
  const t2 = found.reduce((x, s) => x.replaceAll(foldText(s.name_ar), " ").replaceAll(foldText(s.name_en), " "), t); // "الباقة الفضية" names a package, not a silver car
  const words = TYPES.filter((g) => has(t2, ...g)).flat(), type = match(categories)[0] ?? categories.find((c) => words.includes(foldText(c.name_ar)) || words.includes(foldText(c.name_en)));
  const vehicle = { make: pick(MAKES), category_id: type?.id ?? null, color: COLORS.find(([k, ...w]) => has(t2, foldText(k), ...w))?.[0] ?? null };
  const missing: Extraction["missing"] = [];
  if (!service_ids.length) missing.push("service");
  if (!day) missing.push("date"); if (!time) missing.push("time");
  if (!vehicle.make && !vehicle.category_id) missing.push("vehicle");
  if (!hasLocation) missing.push("location");
  return { intent, service_ids, day, time, vehicle, missing };
}
export const extractedStart = (e: Pick<Extraction, "day" | "time">, now: number) => { if (!e.day || !e.time) return null; const s = at(e.day, e.time); return s > now ? s : null; };
