import { foldText } from "@easyswift/shared/extract";
import type { Ask, Call, Reply, TextProvider } from "./providers";
import type { Period } from "./analysis";

/**
 * The built-in analyst. It is not a language model: it recognises common requests in Arabic and English, runs the matching tools and reports their results.
 * It costs nothing, sends nothing outside, and is always labelled by name. A connected model takes over free-form work.
 */
export interface LocalContext { last_project: { id: string; kind: string } | null; attachments: number; web: boolean; allowed: Set<string> }
type Rule = [RegExp, (g: string, x: LocalContext, raw: string) => { name: string; args: Record<string, unknown> }[]];
const period = (g: string): Period => (/امس|yesterday/.test(g) ? "yesterday" : /(الشهر|شهر) (الماضي|الي طاف|السابق)|last month|previous month/.test(g) ? "prev_month" : /3 (اشهر|شهور)|ثلاث|three months|3 months|last 90|quarter/.test(g) ? "last90" : /الاسبوع|7 ايام|week/.test(g) ? "last7" : /السنه|this year|annual/.test(g) ? "year" : /الشهر|شهري|month/.test(g) ? "month" : /اليوم|today/.test(g) ? "today" : "last30");
const t = (name: string, args: Record<string, unknown> = {}) => ({ name, args }), title = (raw: string) => raw.replace(/\s+/g, " ").trim().slice(0, 80);
const OFFER = (g: string) => (/اشتراك|باق|subscri|monthly package|plan/.test(g) ? "اشتراك" : undefined);
const RULES: Rule[] = [
  [/^(?!.*(حمله|campaign)).*(?:(حلل|تحليل|لخص|ملخص|analy[sz]e|summari[sz]e|insight).*(محادث|واتساب|واتس|whatsapp|chats?\b)|(محادث|واتساب|whatsapp|chats?\b).*(تحليل|ملخص|analysis|insight))/, (g) => [t("get_whatsapp_insights", { days: /180|6 (اشهر|شهور|months)|سته|six months|السنه|year/.test(g) ? 180 : /شهر|30|month/.test(g) ? 30 : 90 })]],
  [/(انشر|نشر|publish|post it).*(تيك ?توك|tiktok)/, (_g, x) => (x.last_project ? [t("publish_approved_tiktok_content", { project_id: x.last_project.id })] : [])],
  [/(انشر|نشر|publish|post it).*(انستغرام|انستقرام|انستا|instagram)/, (g, x) => (x.last_project ? [t("publish_approved_instagram_content", { project_id: x.last_project.id, account: /easy\.swiftae/.test(g) ? "easy.swiftae" : "easyswift.ae" })] : [])],
  [/فيديو|ريلز|video|reel/, (g, _x, raw) => { const n = Number(g.match(/(\d{1,2})\s*(ثاني|ثواني|sec|s\b|-second)/)?.[1] ?? 15); return [t("generate_storyboard", { title: title(raw), seconds: Math.min(60, Math.max(6, n)), ...(OFFER(g) ? { offer: OFFER(g) } : {}) })]; }],
  [/(خطه|جدول|تقويم) (ال)?(محتوي|نشر)|content (plan|calendar)|محتوي.*30|30.*(محتوي|content)/, (g, _x, raw) => [t("create_content_calendar", { title: title(raw), days: Math.min(60, Math.max(7, Number(g.match(/(\d{1,2})\s*(يوم|day)/)?.[1] ?? 30))) })]],
  [/(خطه|استراتيج\S*) (ال)?تسويق|marketing (plan|strategy)/, (_g, _x, raw) => [t("generate_marketing_plan", { title: title(raw), sections: [] })]],
  [/(حمله|campaign).*(واتساب|واتس|whatsapp)|(واتساب|whatsapp).*(حمله|campaign)|(ما|لم) (غسل|يغسل|حجز|يحجز|طلب|جا|زار).*|inactive|haven'?t (booked|visited)|did ?n.t (book|visit)/, (g, _x, raw) => { const d = Number(g.match(/(\d{1,3})\s*(يوم|day)/)?.[1] ?? (/شهرين|two months/.test(g) ? 60 : 30)); return [t("identify_eligible_customer_segment", { inactive_days: d }), ...(/حمله|campaign|ارسل|رسال|send|message/.test(g) ? [t("prepare_whatsapp_campaign", { name: title(raw), inactive_days: d })] : [])]; }],
  [/(اعلان|بوست|منشور|صوره|تصميم|بوستر).*|(\bad\b|advert|poster|instagram post|image)/, (g, _x, raw) => [t("generate_image", { title: title(raw), format: /ستوري|story/.test(g) ? "story" : /مربع|square/.test(g) ? "square" : "post", ...(OFFER(g) ? { offer: OFFER(g) } : {}), content: { language: /انجليزي.*عربي|عربي.*انجليزي|both languages|arabic and english/.test(g) ? "both" : "ar" } })]],
  [/(كابشن|كتابه نص|نص (منشور|اعلان)|هاشتاق|caption|hashtag)/, (g, _x, raw) => [t("generate_social_caption", { title: title(raw), ...(OFFER(g) ? { offer: OFFER(g) } : {}) })]],
  [/سياره (خدمه )?(ثانيه|اضافيه|جديده)|سيارتين|زياده سيارات|second (vehicle|van|car|service)|another (vehicle|van)|expand/, () => [t("analyze_vehicle_expansion", { days: 90 }), t("get_geographic_demand", { period: "last90" })]],
  [/العامره|amrah|(3|ثلاث) سيارات|minimum (cars|vehicles|of)|الحد الادني/, (g) => [t("get_outside_area_bookings", { period: period(g) }), t("analyze_area_rule", { days: 90 })]],
  [/(حجوزات|حجوزاتنا|طلبات|الحجوزات|الطلبات).*اليوم|today.?s (bookings|orders)|(bookings|orders).*today/, () => [t("get_today_bookings")]],
  [/اضافات|add-?ons?\b|extras/, (g) => [t("get_addon_performance", { period: period(g) })]],
  [/منافس|competitor/, (g, x, raw) => (x.web ? [t("search_web", { query: /[a-z]/.test(g) && !/[\u0600-\u06ff]/.test(raw) ? title(raw) : "أسعار غسيل السيارات المتنقل العين" })] : [])],
  [/ابحث|بحث في (النت|الانترنت|الويب)|search (the )?(web|internet)|look up/, (_g, x, raw) => (x.web ? [t("search_web", { query: title(raw).replace(/^(ابحث|search)\s*(في|عن|the web for|for)?\s*/i, "") })] : [])],
  [/(حلل|اقرا|لخص|analy[sz]e|read|summari[sz]e).*(ملف|مرفق|اكسل|file|excel|attach|document|sheet)/, (_g, x) => (x.attachments ? [t("analyze_uploaded_file", { attachment: 1 })] : [])],
  [/تقرير|ملف (pdf|اكسل)|report|export|تصدير/, (g, x, raw) => { const excel = /اكسل|excel|xlsx/.test(g), sec = [/ربح|مالي|profit|financ|revenue|ايراد/.test(g) ? ["performance", "revenue", "prices"] : [], /منطق|مناطق|area/.test(g) ? ["areas"] : [], /عميل|عملاء|customer/.test(g) ? ["customers"] : [], /اشتراك|subscri/.test(g) ? ["subscriptions"] : [], /موظف|فريق|employee|team/.test(g) ? ["team"] : [], /سياره ثانيه|second vehicle/.test(g) ? ["second_vehicle"] : []].flat(); const name = excel ? "generate_business_report" : "generate_pdf_report"; return x.allowed.has(name) ? [t(name, { title: title(raw), sections: sec.length ? [...new Set(sec)] : ["performance", "revenue", "services", "areas"], period: period(g) })] : []; }],
  [/ساعات|الدوام|opening hours|business hours|working hours/, (g) => { const h = [...g.matchAll(/(\d{1,2})(?::00)?/g)].map((m) => Number(m[1])).filter((n) => n < 24), p = (n: number) => `${String(n).padStart(2, "0")}:00`; return h.length >= 2 && h[0] !== h[1] ? [t("analyze_business_hours", { open: p(h[0]!), close: p(h[1]!) })] : [t("get_business_configuration"), t("get_demand_pattern")]; }],
  [/تجديد|يجدد|renew/, () => [t("get_subscription_statistics")]], [/اشتراك|باقات|subscri/, () => [t("get_subscription_statistics")]],
  [/ضريب|vat|tax/, () => [t("get_vat_summary", { months: 3 })]], [/مصروف|expense/, (g) => [t("get_expense_report", { period: period(g) })]],
  [/(ربحيه|هامش).*(سعر|خدم|اسعار)|(سعر|اسعار|خدمه|خدمات).*(ربح|مربح|هامش)|profitab|margin/, () => [t("get_profitability_report", { days: 90 })]],
  [/موظف|الموظفين|employee|staff/, (g) => [t("get_employee_performance", { period: period(g) })]],
  [/(افضل|اكثر|best|top).*(خدم|service)|(خدم|service).*(مبيع|best|top)/, (g) => [t("get_service_performance", { period: period(g) })]],
  [/منطق|مناطق|حي |احياء|area|district|zone/, (g) => [t("get_geographic_demand", { period: period(g) }), t("get_growth_ideas")]],
  [/(الوقت|موعد|حجز).*(فاضي|متاح)|طاقه|سعه|capacity|availab/, () => [t("get_fleet_capacity", {})]], [/اسناد|توزيع|assign/, () => [t("suggest_team_assignment", {})]], [/مسار|route/, () => [t("suggest_route_plan", {})]],
  [/اسعار|سعر|خدمات|price|services|catalog/, () => [t("get_service_catalog")]], [/عميل|عملاء|customer/, (g) => [t("get_customer_statistics", { period: period(g) })]],
  [/(ذاكره|تتذكر|تذكر|اتفقنا|remember|memory|we decided)/, (_g, _x, raw) => [t("get_project_memory", { query: title(raw) })]], [/مستند|سياسه|وثيق|document|policy|contract/, (_g, _x, raw) => [t("search_knowledge", { query: title(raw) })]],
  [/افكار|نمو|فرص|ideas|growth|opportunit/, () => [t("get_growth_ideas"), t("get_demand_pattern")]],
  [/صافي|ارباح|ربح|ايراد|دخل|اداء|ملخص|كيف (الشغل|اليوم)|profit|revenue|income|performance|summary|how.*(doing|today)/, (g) => [t("get_business_summary", { period: period(g) }), ...(/ايراد|دخل|revenue|income/.test(g) ? [t("get_revenue_report", { period: period(g) })] : [])]],
];
const HELP = { ar: "أنا المحلل المدمج، ولست نموذج ذكاء اصطناعي. أفهم الطلبات الشائعة مثل: أداء اليوم، صافي ربح الشهر، هل نحتاج سيارة ثانية، تحليل قاعدة العامرة، إعلان للاشتراك الشهري، فيديو 15 ثانية، حملة للعملاء الغائبين 30 يوماً، خطة محتوى 30 يوماً، تقرير PDF أو Excel.\n\nللطلبات الحرة، يربط المالك مزوداً من صفحة «الحسابات المرتبطة».", en: "I am the built-in analyst, not an AI model. I understand common requests such as: today's performance, this month's net profit, whether a second vehicle is needed, the Al Amrah rule, an advert for the monthly subscription, a 15-second video, a campaign for customers away for 30 days, a 30-day content plan, or a PDF or Excel report.\n\nFor free-form requests, the owner connects a provider on the Connected accounts page." };
const NEEDS: Record<"web" | "project" | "file" | "denied", { ar: string; en: string }> = { web: { ar: "هذا الطلب يحتاج البحث في الويب. فعّل خيار البحث وأعد الإرسال.", en: "This needs web search. Switch web research on and send it again." }, project: { ar: "لا يوجد مشروع جاهز للنشر في هذه المحادثة. أنشئ الإعلان أو الفيديو أولاً.", en: "There is nothing to publish in this conversation yet. Create the advert or video first." }, file: { ar: "لم أجد ملفاً مرفقاً مع الرسالة.", en: "There is no file attached to this message." }, denied: { ar: "ليست لديك صلاحية لهذه البيانات.", en: "You do not have permission for this information." } };
export function understand(goal: string, x: LocalContext): { calls: { name: string; args: Record<string, unknown> }[]; missing?: keyof typeof NEEDS } {
  const g = foldText(goal); for (const [r, f] of RULES) if (r.test(g)) { const calls = f(g, x, goal); if (!calls.length) return { calls, missing: /منافس|competitor|ابحث|search/.test(g) && !x.web ? "web" : /ملف|مرفق|file|attach/.test(g) ? "file" : /انشر|نشر|publish|post/.test(g) ? "project" : "denied" }; const ok = calls.filter((k) => x.allowed.has(k.name)); return ok.length ? { calls: ok } : { calls: [], missing: "denied" }; }
  return { calls: x.attachments && x.allowed.has("analyze_uploaded_file") ? [t("analyze_uploaded_file", { attachment: 1 })] : [] };
}
export const localProvider = (x: LocalContext, lang: "ar" | "en"): TextProvider => ({ id: "local", async ask(a: Ask): Promise<Reply> {
  const last = a.turns.at(-1)!, zero = { input: 0, cached: 0, output: 0 }, end = (text: string): Reply => { a.onText?.(text); return { text, calls: [], usage: zero, stop: "end" }; };
  if (last.role === "tools") return end(last.results.map((r) => { const d = JSON.parse(r.output) as { summary?: string; error?: string; explain?: string }; return d.summary ?? d.explain ?? d.error ?? ""; }).filter(Boolean).join("\n\n"));
  const goal = last.role === "user" ? last.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n") : "", u = understand(goal, x); if (!u.calls.length) return end((u.missing ? NEEDS[u.missing] : HELP)[lang]);
  return { text: "", calls: u.calls.map((k, i): Call => ({ id: `local_${a.turns.length}_${i}`, name: k.name, args: k.args })), usage: zero, stop: "tools" };
} });
