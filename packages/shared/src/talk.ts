/**
 * Fixed rules that read WhatsApp messages in Emirati Arabic and English.
 * They report only what a message states. A question, a promise, a plan or a negation is never read as something that happened.
 */
import { foldText, readDay } from "./extract";
import { at as onDay, addDays, dayOf, minutesOf } from "./time";

const UNITS: Record<string, number> = { واحد: 1, واحده: 1, وحده: 1, one: 1, اثنين: 2, ثنين: 2, ثنتين: 2, اثنتين: 2, two: 2, ثلاث: 3, ثلاثه: 3, three: 3, اربع: 4, اربعه: 4, four: 4, خمس: 5, خمسه: 5, five: 5, ست: 6, سته: 6, six: 6, سبع: 7, سبعه: 7, seven: 7, ثمان: 8, ثمانيه: 8, ثماني: 8, eight: 8, تسع: 9, تسعه: 9, nine: 9, عشر: 10, عشره: 10, ten: 10, احدعش: 11, eleven: 11, اثنعش: 12, twelve: 12, عشرين: 20, twenty: 20, ثلاثين: 30, thirty: 30, اربعين: 40, forty: 40, خمسين: 50, fifty: 50 };
const N = `(\\d{1,3}|${Object.keys(UNITS).sort((a, b) => b.length - a.length).join("|")})`;
const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : (UNITS[s] ?? NaN));
/** Folded, punctuation removed and padded with spaces, so " word " finds whole words in both languages. */
export const pad = (s: string) => ` ${foldText(s).replace(/[’']/g, "").replace(/(\d)[:٫](?=\d)/g, "$1§").replace(/(\d)\.(?=\d)/g, "$1¤").replace(/[^\p{L}\p{N}§¤]+/gu, " ").replace(/§/g, ":").replace(/¤/g, ".").trim()} `;
const re = (s: string) => new RegExp(` (?:${s})(?= )`);

/* ── How many cars ── */
export type CarKind = "sedan" | "suv";
export interface CarCount { count: number | null; unclear: boolean; groups: { kind: CarKind; count: number }[] }
const PLURAL = "سيارات|السيارات|سيايير|سياير|مواتر|cars|vehicles", SINGLE = "سياره|السياره|سيارتي|موتر|موتري|الموتر|car|vehicle";
const KIND: [CarKind, string][] = [["sedan", "صالون|سيدان|sedans?|saloons?"], ["suv", "فورويل|فور ويل|فورويلات|دفع رباعي|suvs?|4x4"]];
export function readCars(text: string): CarCount {
  const t = pad(text).replace(/ (?:و)?(?:لل|ل|ب)(?=(?:ال)?(?:سيار|موتر|مواتر|صالون|فورويل))/g, " ").replace(new RegExp(` ل(?=(?:${Object.keys(UNITS).filter((u) => u.length > 2).join("|")}) )`, "g"), " "), groups: CarCount["groups"] = [];
  for (const [kind, w] of KIND) {
    const m = t.match(new RegExp(` ${N} (?:سيارات |سياره |cars? )?(?:${w})(?= )`)), n = m ? num(m[1]!) : re(kind === "sedan" ? "صالونين" : "فورويلين").test(t) ? 2 : 0;
    if (n > 0 && !new RegExp(`(?:الساعه|ساعه|at) ${m?.[1] ?? "-"} `).test(t)) groups.push({ kind, count: n });
  }
  const said = t.match(new RegExp(`(?<!الساعه|ساعه|at) ${N} (?:من )?(?:${PLURAL}|${SINGLE})(?= )`)) ?? t.match(new RegExp(` (?:عدد السيارات|number of cars) ${N}(?= )`));
  const sum = groups.reduce((a, g) => a + g.count, 0);
  const count = said ? num(said[1]!) : re("سيارتين|موترين|سيارتيني").test(t) ? 2 : sum || (re(PLURAL).test(t) ? null : re(SINGLE).test(t) ? 1 : null);
  if (count !== null && (count < 1 || count > 20)) return { count: null, unclear: true, groups: [] };
  return { count, unclear: (count === null && re(PLURAL).test(t)) || (!!sum && count !== null && sum > count), groups: sum && (count === null || sum <= count) ? groups : [] };
}

/* ── When ── */
export interface Hours { open: string; close: string }
export interface Eta { at: number; approx: boolean; confidence: number; relative: boolean }
const HALF = "ونص|ونصف|و نص|و نصف|and a half", QUARTER = "وربع|و ربع|and a quarter";
const MINUTES = "دقيقه|دقايق|دقائق|دقيقة|minutes?|mins?", MIN = 60_000;
function duration(t: string, lead: string): number | null {
  const f = (s: string) => new RegExp(` ${lead}(?:${s})(?= )`).exec(t);
  if (f(`ساعه (?:${HALF})|(?:an|one|1) hour (?:${HALF})`)) return 90; if (f(`ساعه (?:${QUARTER})`)) return 75; if (f("ساعه الا ربع")) return 45;
  if (f(`ساعتين (?:${HALF})`)) return 150; if (f("ساعتين|two hours|2 hours|2 ساعه")) return 120;
  if (f("نص ساعه|نصف ساعه|half an hour|half hour")) return 30; if (f("ربع ساعه|(?:a )?quarter (?:of an )?hour")) return 15; if (f("ثلث ساعه")) return 20;
  const both = f(`${N} و ?${N} (?:${MINUTES})`); if (both) return num(both[1]!) + num(both[2]!);
  const m = f(`${N} (?:${MINUTES})`); if (m) return num(m[1]!);
  const h = f(`${N} (?:ساعات|ساعه|hours?|hrs?)`); if (h && num(h[1]!) <= 12) return num(h[1]!) * 60;
  return f("ساعه|an hour|hour") ? 60 : null;
}
const PART: Record<string, number> = { ونص: 30, ونصف: 30, وربع: 15, وثلث: 20, وعشر: 10, وخمس: 5, "الا ربع": -15, "الا ثلث": -20, "الا عشر": -10, "الا خمس": -5 };
const APPROX = "تقريبا|حوالي|حول|تقريب|يمكن|احتمال|بحدود|حدود|بين|around|about|approximately|maybe|between|roughly";
/** Reads a time from the moment the message was sent. A bare hour is placed inside the opening hours; that inference lowers the confidence. */
export function readWhen(text: string, sent: number, hours: Hours, needLead = true): Eta | null {
  const t = pad(text), loose = re(APPROX).test(t);
  const d = duration(t, "(?:بعد|عقب|خلال|كمان|in|within|after) (?:حوالي |تقريبا |about |around )?") ?? (needLead ? null : duration(t, ""));
  if (d !== null && d > 0 && !re("بعد باجر|بعد بكره").test(t)) return { at: sent + d * MIN, approx: true, relative: true, confidence: loose ? 75 : 90 };
  const m = t.match(new RegExp(` (?:الساعه|ساعه|at|around|by|علي|ع) (\\d{1,2}|${Object.keys(UNITS).join("|")})(?::(\\d{2}))?(?: (${Object.keys(PART).join("|")}))?(?: (am|pm|ص|م|صباحا|الصبح|الفجر|الظهر|ظهرا|العصر|عصرا|المغرب|العشا|مساء|المسا|الليل|بالليل|ليلا))?(?= )`))
    ?? t.match(/ (\d{1,2})(?::(\d{2}))?() ?(am|pm|صباحا|الصبح|الظهر|العصر|المغرب|العشا|مساء|المسا|الليل|بالليل)(?= )/) ?? t.match(/ (\d{1,2}):(\d{2})()()(?= )/);
  if (!m) return null;
  const h = num(m[1]!), minute = Number(m[2] ?? 0) + (m[3] ? PART[m[3]]! : 0), p = m[4] ?? ""; if (!(h >= 0 && h <= 23) || Number(m[2] ?? 0) > 59) return null;
  const day = readDay(t.trim(), dayOf(sent)), base = day ?? dayOf(sent), open = minutesOf(hours.open), close = minutesOf(hours.close, true), slot = (d0: string, hour: number) => onDay(d0, "00:00") + (hour * 60 + minute) * MIN;
  let hour: number | null = null;
  if (h > 12) hour = h;
  else if (/am|ص$|صباحا|الصبح|الفجر/.test(p)) hour = h % 12;
  else if (/الظهر|ظهرا/.test(p)) hour = h < 11 ? h + 12 : h;
  else if (/الليل|ليلا/.test(p)) hour = h === 12 || h < 5 ? (h % 12) + 24 : h + 12;
  else if (p) hour = (h % 12) + 12;
  if (hour !== null) { let v = slot(base, hour); if (!day && v < sent - 10 * MIN) v += 86400_000; return v < sent - 10 * MIN ? null : { at: v, approx: loose, relative: false, confidence: loose ? 80 : 95 }; }
  for (const d0 of day ? [day] : [base, addDays(base, 1)]) for (const x of [h % 12, (h % 12) + 12, ...(h === 12 ? [24] : [])]) { const mins = x * 60 + minute, v = slot(d0, x); if (mins >= open && mins < close && v >= sent - 10 * MIN) return { at: v, approx: loose, relative: false, confidence: d0 !== base ? 60 : loose ? 70 : 85 }; }
  return null;
}

/* ── What staff say happened ── */
export type PayMethod = "cash" | "card" | "bank_transfer";
export interface Payment { amount_minor: number | null; method: PayMethod | null; unclear: boolean }
export interface StaffTalk { eta: Eta | null; on_way: boolean; started: boolean; finished: boolean; payment: Payment | null; agrees: boolean }
const NOT = "ما|مب|مو|مش|لم|لن|لسه|لسا|لا|not|didnt|havent|hasnt|no|never|isnt|wasnt", LATER = "بعد ما|عقب ما|لين|اذا|لو|لما|يوم|قبل|قبل ما|متي|راح|سوف|باجر|بكره|if|when|will|before|after|once|until|unless|tomorrow|should|going to|have to|need to|تاكد|اذا وصل";
/** True when the phrase is stated as a fact: no question, and nothing in front of it that denies or postpones it. */
function stated(clause: string, phrase: string): boolean {
  const t = pad(clause), m = new RegExp(` (?:و|ف)?(?:${phrase})(?= )`).exec(t); if (!m || /[?؟]/.test(clause) || / هل /.test(t)) return false;
  const before = ` ${t.slice(0, m.index).trim().split(" ").slice(-4).join(" ")} `;
  return !re(NOT).test(before) && !re(LATER).test(before);
}
const clauses = (s: string) => s.split(/(?<=[?؟\n!؛])|(?<!\d)[.,،](?!\d)|\n/).map((x) => x?.trim()).filter(Boolean) as string[];
const WASH = "(?:ال|ب?ال)?(?:غسيل|تغسيل|غسله|شغل|سياره|سيارات|سيارتك|سياراتك|سيارتكم|موتر|تنظيف)";
const START = `(?:بدينا|بديت|بدانا|بدات|باشرنا|باشرت|مباشرين|بادين)(?: في| فى| الحين| ب)? ${WASH}|(?:نغسل|اغسل) (?:ال)?(?:سياره|سيارتك|سيارات) الحين|(?:we )?(?:have )?started (?:the |to |your )?(?:wash|washing|cleaning|car)|washing (?:has )?started`;
const START_ALONE = "بدينا|بدانا|بديت|باشرنا|بدينا الحين|started";
const FINISH = `(?:خلصنا|خلصت|خلصناها|انتهينا|انتهيت|كملنا|انهينا)(?: من)? ${WASH}|(?:تم|خلص|انتهي|كمل|اكتمل) ${WASH}|(?:ال)?(?:سياره|سيارتك|سياراتك|سيارات|موتر) (?:جاهزه|صارت جاهزه|خلصت|نظيفه وجاهزه)|(?:we )?(?:have )?(?:finished|completed) (?:the |your )?(?:wash|washing|cleaning|car|cars|job)|(?:your |the )?(?:car|cars|wash|washing) (?:is|are) (?:ready|done|finished|complete|completed)`;
const FINISH_ALONE = "خلصنا|خلصناها|انتهينا|الحمدلله خلصنا|finished|all done";
const MONEY = "(?:ال)?(?:مبلغ|فلوس|بيزات|تحويل|حواله|دفعه|حساب|كاش|نقد|نقدا|قيمه|payment|money|cash|transfer|amount)";
const PAID = `(?:استلمت|استلمنا|استلمته|استلمناه|قبضت|قبضنا|وصل|وصلت|وصلني|وصلتني|وصلنا|وصلتنا|تم استلام|تم وصول)(?: منك| منكم| من العميل)? (?:${MONEY}|\\d+)|تم الدفع|تم السداد|(?:we |i )?(?:have )?received (?:the |your |a )?(?:full |cash |bank )?(?:${MONEY}|\\d+|aed|dhs)|(?:payment|transfer|cash|money) (?:is |was |has been )?received`;
const METHODS: [PayMethod, string][] = [["cash", "كاش|الكاش|نقد|نقدا|بالكاش|cash"], ["bank_transfer", "تحويل|التحويل|حواله|الحواله|بالتحويل|تحويلا|transfer|bank"], ["card", "بطاقه|بالبطاقه|البطاقه|فيزا|بالفيزا|شبكه|card|visa"]];
function amounts(t: string): number[] {
  const out = new Set<number>(), money = "درهم|دراهم|درهما|د|dhs?|aed|dirhams?";
  for (const m of t.matchAll(new RegExp(` (?:(?:${money}) (\\d{1,5}(?:\\.\\d{1,2})?)|(\\d{1,5}(?:\\.\\d{1,2})?) ?(?:${money}))(?= )`, "g"))) out.add(Math.round(Number(m[1] ?? m[2]) * 100));
  if (!out.size) for (const m of t.matchAll(new RegExp(` (?:و|ف)?(?:استلمت|استلمنا|قبضت|قبضنا|وصلتنا|وصلتني|وصلنا|وصلني|وصلت|وصل|received)(?: منك| منكم| the| your)?(?: ${MONEY})? (\\d{1,5}(?:\\.\\d{1,2})?)(?= )`, "g"))) out.add(Math.round(Number(m[1]) * 100));
  return [...out];
}
export function readPayment(clause: string): Payment {
  const t = pad(clause), a = amounts(t), how = METHODS.filter(([, w]) => re(`و?(?:${w})`).test(t)).map(([m]) => m);
  const loose = !a.length && / \d{2,5}(?:\.\d{1,2})? (?!سيار|موتر|مواتر|cars? |دقيق|دقاي|min)/.test(t); // a number that was not understood may be the amount, so it is never read as "all of it"
  return { amount_minor: a.length === 1 ? a[0]! : null, method: how.length === 1 ? how[0]! : null, unclear: a.length > 1 || how.length > 1 || loose };
}
const ARRIVE = "بوصلك|بوصلكم|بنوصلك|بنوصلكم|نوصلك|اوصلك|نوصل|بنوصل|بوصل|اوصل|واصل|واصلين|بكون عندك|بكون عندكم|بنكون عندك|بنكون عندكم|نكون عندك|نكون عندكم|اكون عندك|اكون عندكم|جايك|جاينك|جايينك|جايين|جاي|بييك|بنييك|بنيك|بيك|بنجيك|نجيك|اجيك|نييك|عندك|عندكم|arrive|arriving|be there|be with you|reach|reaching|come|coming|there in|eta";
const OFFICE_HOURS = "دوام|دوامنا|نشتغل|نفتح|نسكر|مفتوحين|اوقات|working hours|open from|we open|close";
const ON_WAY = "في الطريق|بالطريق|فالطريق|طالعين لك|طالع لك|طلعت لك|طلعنا لك|جايينك الحين|جايك الحين|on the way|on my way|heading to you";
export function readStaff(text: string, sent: number, hours: Hours): StaffTalk {
  const t = pad(text), words = t.trim().split(" ").length, list = clauses(text), any = (p: string) => list.some((c) => stated(c, p));
  const alone = (p: string) => list.some((c) => stated(c, p) && pad(c).trim().split(" ").length <= 4 && !/ من /.test(pad(c))), arrives = re(ARRIVE).test(t);
  const pay = list.find((c) => stated(c, PAID)), when = !re(NOT).test(` ${t.trim().split(" ").slice(0, 2).join(" ")} `) && (arrives || (words <= 6 && !re(OFFICE_HOURS).test(t))) ? readWhen(text, sent, hours, !arrives) : null;
  return { eta: when, on_way: any(ON_WAY), started: any(START) || alone(START_ALONE), finished: !re("ثاني|ثانيه|اخري|another|other").test(t) && (any(FINISH) || alone(FINISH_ALONE)), payment: pay ? readPayment(pay) : null, agrees: agrees(text) };
}

/* ── What customers say ── */
const YES = "تمام|تم|اوكي|اوكيه|اوك|ok|okay|هيه|هي|اي|ايه|ايوه|نعم|زين|ماشي|موافق|موافقه|مناسب|يناسبني|يناسبنا|يناسب|خلاص|اكيد|حياك|حياكم|حياك الله|تعال|تعالو|تعالوا|تفضل|تفضلوا|ننتظرك|ننتظركم|انتظرك|انتظركم|بانتظارك|بانتظاركم|yes|yeah|yep|sure|perfect|great|good|fine|confirmed|confirm|agreed|come|deal";
const SOFT = "ان|شاء|الله|انشالله|مشكور|مشكورين|شكرا|شكراً|thanks|thank|you|please|يعطيك|العافيه|اخوي|حبيبي|الغالي|يا|و|the|that|is|works|for|me|its|it|عليكم|السلام|وعليكم|on|time|time|طيب|بهالوقت|الوقت|الموعد|بالموعد|في|علي";
const BUT = "بس|لكن|الا|بدل|غير|غيره|but|instead|rather|except|later|بعدين|مره ثانيه|اجل|لا|ما|مب|مو|not|no|cant|cancel";
/** A plain yes. A yes with a condition, a question or a different time is not one. */
export function agrees(text: string): boolean {
  if (/[?؟]/.test(text)) return false; if (/^\s*(?:👍[🏻-🏿]?|👌[🏻-🏿]?|✅)+\s*$/u.test(text)) return true;
  const w = pad(text).trim().split(" ").filter(Boolean); if (!w.length || w.length > 10 || re(BUT).test(pad(text))) return false;
  const yes = new Set(YES.split("|")), soft = new Set(SOFT.split("|")), y = w.filter((x) => yes.has(x)).length;
  return y > 0 && w.filter((x) => !yes.has(x) && !soft.has(x)).length <= Math.min(2, y);
}
const CLAIM = "حولت|حولتلك|حولت لك|حولنا|تم التحويل|دفعت|دفعنا|تم الدفع|ارسلت المبلغ|طرشت المبلغ|طرشت الفلوس|طرشت لك|i paid|i have paid|paid|transferred|sent the money|payment sent", PROMISE = "بدفع|بدفعلك|بندفع|ادفع|بحول|بحولك|باحول|بنحول|احول|will pay|pay later|i ll pay|ill pay|pay you|will transfer";
export interface CustomerTalk { agrees: boolean; declines: boolean; paid_claim: boolean; pay_later: boolean; when: Eta | null; another: boolean }
export function readCustomer(text: string, sent: number, hours: Hours): CustomerTalk {
  const t = pad(text), list = clauses(text);
  return { agrees: agrees(text), declines: /^ (?:لا|مب|مو|ما|no|nope|not) /.test(t) || re("ما يناسبني|ما يناسب|مب مناسب|مو مناسب|not suitable|doesnt work").test(t), paid_claim: list.some((c) => stated(c, CLAIM)) && !re(PROMISE).test(t), pay_later: re(PROMISE).test(t), when: readWhen(text, sent, hours), another: re("حجز ثاني|موعد ثاني|طلب ثاني|حجز اخر|حجز جديد|another booking|second booking|new booking").test(t) };
}

/* ── Orders written by the website ── */
/** Website references always contain a letter, so they can never be mistaken for an order number. */
export const REF_ALPHABET = "ABCDEFGHJKMNPQRTUVWXY346789";
export function readReference(text: string): string | null {
  const m = foldText(text).toUpperCase().match(/ES-([A-Z0-9]{5})(?![A-Z0-9])/); return m && /[A-Z]/.test(m[1]!) ? `ES-${m[1]}` : null;
}
const line = (s: string) => pad(s).trim();
/** Lines of the message we wrote that are missing or changed in the one that arrived. Added text is not a conflict; it is read separately. */
export const changedLines = (written: string, received: string) => { const have = new Set(received.split("\n").map(line)); return written.split("\n").filter((x) => line(x) && !have.has(line(x))); };
