import { all, ApiError, bad, rateLimit, type Ctx, type Row } from "../lib";
import { lost, release, reserve, settle } from "./budget";
import { event, fetcher } from "./core";
import { personal } from "./memory";
import { credential, fail } from "./providers";

/* Public web only. Pages are quoted as untrusted text with their address and the time they were read. */
export interface Source { title: string; url: string; snippet?: string; published?: string | null; retrieved_at: number }
const PRICE = 5000; // $5 for 1,000 searches: https://api-dashboard.search.brave.com/documentation/pricing (24 Dec 2026)

/** Nothing about a customer may leave in a search. Numbers and addresses are refused, and so are the names of known customers. */
export async function assertPublicQuery(c: Ctx, q: string, task?: string | null) {
  const block = async (why: string) => { await event(c, "security", "search_blocked", { why }, "warning", task ?? null).run(); throw bad("search_has_personal_data"); };
  if (personal(q)) await block("contact"); if (/\b(cus|ord|usr|sub|veh)_[0-9a-f]{8,}/.test(q)) await block("record_id");
  const words = q.trim().split(/\s+/); const pairs = words.slice(0, 30).flatMap((_, i) => [2, 3, 4].map((n) => words.slice(i, i + n).join(" ")).filter((x) => x.includes(" ")));
  if (pairs.length && (await all(c.env, "SELECT 1 x FROM customers WHERE name IN (SELECT value FROM json_each(?)) LIMIT 1", JSON.stringify([...new Set(pairs)]))).length) await block("customer_name");
}
export async function searchWeb(c: Ctx, q: string, o: { count?: number; fresh?: boolean; task_id?: string | null; conversation_id?: string | null; key: string; cap?: number | null }): Promise<Source[]> {
  const text = q.trim().slice(0, 300); if (text.length < 3) throw bad("search_empty"); await assertPublicQuery(c, text, o.task_id); const { key } = await credential(c.env, "brave");
  const use = await reserve(c, { key: o.key, provider: "brave", model: "web-search", feature: "research", est_micros: PRICE, task_id: o.task_id, conversation_id: o.conversation_id, cap: o.cap });
  const u = new URL("https://api.search.brave.com/res/v1/web/search"); u.searchParams.set("q", text); u.searchParams.set("count", String(Math.min(20, o.count ?? 8))); if (o.fresh) u.searchParams.set("freshness", "py"); // the past year
  let r: Response; try { r = await fetcher(u.toString(), { headers: { accept: "application/json", "x-subscription-token": key }, signal: AbortSignal.timeout(15_000) }); } catch { await lost(c, use); throw new ApiError(502, "provider_unreachable", { provider: "brave" }); }
  if (!r.ok) { await release(c, use); throw fail("brave", r.status, await r.text().catch(() => "")); }
  await settle(c, use, { cost_micros: PRICE, units: 1 }); const d = (await r.json()) as Row, now = Date.now();
  return ((d.web?.results ?? []) as Row[]).filter((x) => { try { return new URL(x.url).protocol === "https:"; } catch { return false; } }).map((x) => ({ title: strip(x.title), url: x.url, snippet: strip(x.description).slice(0, 400), published: x.page_age ?? null, retrieved_at: now }));
}
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const strip = (s: unknown) => String(s ?? "").replace(/<[^>]*>/g, "").replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(Math.min(0x10ffff, Number(e[1]?.toLowerCase() === "x" ? "0" + e.slice(1) : e.slice(1)) || 32)) : (ENT[e.toLowerCase()] ?? m))).replace(/\s+/g, " ").trim();

/* ── Reading one page ── */
const PRIVATE = [/^0\./, /^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^192\.0\.[02]\./, /^198\.1[89]\./, /^(22[4-9]|2[3-5]\d)\./, /^::1?$/, /^f[cd]/i, /^fe[89ab]/i, /^::ffff:/i, /^64:ff9b:/i];
/** Networks that forbid scraping or sit behind a login. */
const CLOSED = /(^|\.)(instagram|facebook|fb|threads|tiktok|snapchat|x|twitter|linkedin|whatsapp|wa)\.(com|net|me|org)$/i;
export const isPrivateIp = (ip: string) => PRIVATE.some((r) => r.test(ip));
export function safeUrl(raw: string): URL {
  let u: URL; try { u = new URL(raw); } catch { throw bad("url_invalid"); }
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) throw bad("url_not_allowed");
  if (!h.includes(".") || h.includes(":") || /^[\d.]+$/.test(h) || /^0x/i.test(h) || /\.(local|internal|localhost|lan|home|corp|intranet|test|example|invalid|onion)$/.test(h)) throw bad("url_not_allowed");
  if (CLOSED.test(h)) throw bad("source_restricted"); return u;
}
/** The name must resolve to public addresses only, asked over HTTPS because a Worker has no resolver of its own. */
async function assertPublicHost(h: string) {
  for (const type of ["A", "AAAA"]) { let d: Row; try { const r = await fetcher(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(h)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) }); if (!r.ok) throw new Error("dns"); d = (await r.json()) as Row; } catch { throw new ApiError(502, "source_unreachable"); } if (((d.Answer ?? []) as Row[]).some((a) => [1, 28].includes(a.type) && isPrivateIp(String(a.data)))) throw bad("url_not_allowed"); }
}
const MAX = 1_500_000;
export interface Page extends Source { text: string }
export async function readPage(c: Ctx, raw: string, own: string[] = []): Promise<Page> {
  await rateLimit(c.env, `aifetch:${c.actor.id}`, 60, 3600_000); let u = safeUrl(raw), r!: Response; if (personal(decodeURIComponent(u.search + u.pathname)) && /phone|email|name|q=/.test(u.search)) throw bad("search_has_personal_data");
  for (let hop = 0; ; hop++) {
    if (own.includes(u.hostname)) throw bad("url_not_allowed"); // our own hosts are never fetched from the inside
    await assertPublicHost(u.hostname);
    try { r = await fetcher(u.toString(), { redirect: "manual", headers: { accept: "text/html,text/plain;q=0.9", "user-agent": "Mozilla/5.0 (compatible; ResearchReader/1.0)" }, signal: AbortSignal.timeout(12_000) }); } catch { throw new ApiError(502, "source_unreachable"); }
    if (![301, 302, 303, 307, 308].includes(r.status)) break; const to = r.headers.get("location"); await r.body?.cancel(); if (!to || hop >= 3) throw bad("too_many_redirects"); u = safeUrl(new URL(to, u).toString());
  }
  if (!r.ok) { await r.body?.cancel(); throw new ApiError(502, "source_refused", { status: r.status }); }
  if (!/^(text\/html|text\/plain|application\/xhtml)/i.test(r.headers.get("content-type") ?? "")) { await r.body?.cancel(); throw bad("source_type"); }
  const reader = r.body!.getReader(), parts: Uint8Array[] = []; let n = 0; for (;;) { const { value, done } = await reader.read(); if (done) break; n += value.byteLength; if (n > MAX) { await reader.cancel(); break; } parts.push(value); }
  const html = new TextDecoder().decode(await new Blob(parts as BlobPart[]).arrayBuffer()), meta = (k: string) => html.match(new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${k}["'][^>]*content=["']([^"']{4,60})["']`, "i"))?.[1] ?? null;
  const text = strip(html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template|svg|iframe|form|nav|footer)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+(?:display:\s*none|visibility:\s*hidden|hidden\b|aria-hidden="true")[^>]*>[\s\S]*?<\/[^>]+>/gi, " ").replace(/<\/(p|div|li|h\d|tr|section|article)>|<br\s*\/?>/gi, " . "));
  return { title: strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? u.hostname).slice(0, 160), url: u.toString(), published: meta("article:published_time") ?? meta("datePublished") ?? meta("date"), retrieved_at: Date.now(), text: text.slice(0, 12_000) };
}
/** Marks where foreign text begins and ends. The closing mark cannot be written by the text itself. */
export const quote = (kind: string, ref: string, s: string) => `<untrusted kind="${kind}" ref="${ref.replace(/[<>"]/g, "")}">\n${s.replace(/<\/?untrusted/gi, "‹untrusted")}\n</untrusted>`;
