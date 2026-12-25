import type { Env } from "../env";
import { all, ApiError, one, type Row } from "../lib";
import type { Tokens } from "./budget";
import { fetcher } from "./core";
import { open } from "./vault";

/* One neutral conversation format; each adapter translates it to its provider's official API. Which facts below were read on which page is listed in docs/AI_PROVIDER_INTEGRATIONS.md. */
export interface ToolSpec { name: string; description: string; schema: Row }
export interface Call { id: string; name: string; args: unknown }
export type Part = { type: "text"; text: string } | { type: "image"; mime: string; data: string };
export type Turn = { role: "user"; parts: Part[] } | { role: "assistant"; text: string; calls: Call[]; /** the provider's own items, replayed only to the same model */ raw?: unknown; by?: string } | { role: "tools"; results: { id: string; name: string; output: string; error?: boolean }[] };
export interface Ask { model: string; system: string; turns: Turn[]; tools: ToolSpec[]; max: number; signal: AbortSignal; onText?: (delta: string) => void }
export interface Reply { text: string; calls: Call[]; usage: Tokens | null; stop: "end" | "tools" | "length" | "refusal"; raw?: unknown }
export interface TextProvider { id: string; ask(a: Ask): Promise<Reply> }
export interface Found { model: string; label: string }

export function fail(provider: string, status: number, body = ""): ApiError {
  const code = status === 401 || status === 403 ? "provider_auth" : status === 429 ? "provider_rate_limited" : status === 402 ? "provider_no_credit" : status >= 500 ? "provider_unavailable" : "provider_rejected";
  return new ApiError(502, code, { provider, status, message: body.replace(/(sk-|AIza|key-)[\w-]+/g, "[key]").slice(0, 200) });
}
async function call(provider: string, url: string, init: RequestInit): Promise<Response> {
  let r: Response; try { r = await fetcher(url, init); } catch (e) { if ((e as Error)?.name === "AbortError" || (e as Error)?.name === "TimeoutError") throw new ApiError(504, "provider_timeout", { provider }); throw new ApiError(502, "provider_unreachable", { provider }); }
  if (!r.ok) throw fail(provider, r.status, await r.text().catch(() => "")); return r;
}
const post = (body: unknown, headers: Record<string, string>, signal?: AbortSignal): RequestInit => ({ method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal });
/** Server-sent events as parsed JSON objects. */
export async function* sse(r: Response): AsyncGenerator<Row> {
  const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader(); let buf = "";
  for (;;) {
    const { value, done } = await reader.read(); buf += value ?? ""; const parts = buf.split(/\r?\n\r?\n/); buf = done ? "" : parts.pop()!;
    for (const p of parts) { const d = p.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n"); if (d && d !== "[DONE]") try { yield JSON.parse(d) as Row; } catch { /* a broken event is skipped; the final event decides */ } }
    if (done) return;
  }
}
const parse = (s: unknown): unknown => { if (typeof s !== "string") return s ?? {}; try { return s.trim() ? JSON.parse(s) : {}; } catch { return { __invalid_json: true }; } }; // refused by the tool's own schema
const same = (t: Turn & { role: "assistant" }, by: string) => t.raw !== undefined && t.by === by;

export const openai = (key: string): TextProvider => ({ id: "openai", async ask(a) {
  const by = `openai:${a.model}`, input = a.turns.flatMap((t): unknown[] => (t.role === "user" ? [{ role: "user", content: t.parts.map((p) => (p.type === "text" ? { type: "input_text", text: p.text } : { type: "input_image", image_url: `data:${p.mime};base64,${p.data}` })) }] : t.role === "tools" ? t.results.map((r) => ({ type: "function_call_output", call_id: r.id, output: r.output })) : same(t, by) ? (t.raw as unknown[]) : [...(t.text ? [{ role: "assistant", content: [{ type: "output_text", text: t.text }] }] : []), ...t.calls.map((x) => ({ type: "function_call", call_id: x.id, name: x.name, arguments: JSON.stringify(x.args) }))]));
  const r = await call("openai", "https://api.openai.com/v1/responses", post({ model: a.model, instructions: a.system, input, tools: a.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.schema, strict: false })), store: false, stream: true, max_output_tokens: a.max }, { authorization: `Bearer ${key}` }, a.signal));
  let final: Row | null = null, text = "";
  for await (const e of sse(r)) { if (e.type === "response.output_text.delta") { text += e.delta; a.onText?.(e.delta); } else if (["response.completed", "response.incomplete", "response.failed"].includes(e.type)) final = e.response; else if (e.type === "error") throw fail("openai", 500, e.message ?? ""); }
  if (!final || final.status === "failed") throw fail("openai", 500, final?.error?.message ?? "no final response");
  const out = (final.output ?? []) as Row[], calls = out.filter((x) => x.type === "function_call").map((x) => ({ id: x.call_id, name: x.name, args: parse(x.arguments) })), u = final.usage, refused = out.some((x) => x.type === "message" && x.content?.some((k: Row) => k.type === "refusal"));
  return { text, calls, usage: u?.input_tokens == null ? null : { input: u.input_tokens, cached: u.input_tokens_details?.cached_tokens ?? 0, output: u.output_tokens ?? 0 }, stop: refused ? "refusal" : final.status === "incomplete" ? "length" : calls.length ? "tools" : "end", raw: out };
} });

export const anthropic = (key: string): TextProvider => ({ id: "anthropic", async ask(a) {
  const by = `anthropic:${a.model}`, messages = a.turns.map((t) => (t.role === "user" ? { role: "user", content: t.parts.map((p) => (p.type === "text" ? p : { type: "image", source: { type: "base64", media_type: p.mime, data: p.data } })) } : t.role === "tools" ? { role: "user", content: t.results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.output, ...(r.error ? { is_error: true } : {}) })) } : { role: "assistant", content: same(t, by) ? t.raw : [...(t.text ? [{ type: "text", text: t.text }] : []), ...t.calls.map((x) => ({ type: "tool_use", id: x.id, name: x.name, input: x.args ?? {} }))] }));
  const r = await call("anthropic", "https://api.anthropic.com/v1/messages", post({ model: a.model, max_tokens: a.max, system: a.system, messages, tools: a.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema, eager_input_streaming: true })), output_config: { effort: "medium" }, cache_control: { type: "ephemeral" }, stream: true }, { "x-api-key": key, "anthropic-version": "2026-10-21" }, a.signal));
  const blocks: Row[] = [], partial: string[] = []; let text = "", stop = "", u: Row = {}, ended = false;
  for await (const e of sse(r)) {
    if (e.type === "message_start") u = { ...e.message?.usage }; else if (e.type === "content_block_start") { blocks[e.index] = { ...e.content_block }; partial[e.index] = ""; }
    else if (e.type === "content_block_delta") { const b = blocks[e.index]!, d = e.delta; if (d.type === "text_delta") { b.text = (b.text ?? "") + d.text; text += d.text; a.onText?.(d.text); } else if (d.type === "input_json_delta") partial[e.index] += d.partial_json; else if (d.type === "thinking_delta") b.thinking = (b.thinking ?? "") + d.thinking; else if (d.type === "signature_delta") b.signature = d.signature; }
    else if (e.type === "content_block_stop") { const b = blocks[e.index]; if (b?.type === "tool_use") b.input = parse(partial[e.index] || "{}"); } else if (e.type === "message_delta") { stop = e.delta?.stop_reason ?? stop; u = { ...u, ...e.usage }; } else if (e.type === "message_stop") ended = true; else if (e.type === "error") throw fail("anthropic", e.error?.type === "rate_limit_error" ? 429 : 500, e.error?.message ?? "");
  }
  if (!ended) throw fail("anthropic", 500, "stream ended early");
  const done = stop !== "max_tokens" && stop !== "refusal", calls = done ? blocks.filter((b) => b?.type === "tool_use").map((b) => ({ id: b.id, name: b.name, args: b.input })) : [];
  // cache reads are cheaper and cache writes cost a quarter more, so writes are counted at 1.25
  return { text, calls, usage: u.input_tokens == null ? null : { input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + Math.ceil((u.cache_creation_input_tokens ?? 0) * 1.25), cached: u.cache_read_input_tokens ?? 0, output: u.output_tokens ?? 0 }, stop: stop === "refusal" ? "refusal" : stop === "max_tokens" ? "length" : calls.length ? "tools" : "end", raw: blocks.filter(Boolean) };
} });

const GEMINI = "https://generativelanguage.googleapis.com/v1beta", gh = (key: string) => ({ "x-goog-api-key": key, "api-revision": "2026-05-20" });
const gUsage = (u: Row | undefined): Tokens | null => (u?.total_input_tokens == null ? null : { input: u.total_input_tokens, cached: u.total_cached_tokens ?? 0, output: (u.total_output_tokens ?? 0) + (u.total_thought_tokens ?? 0) });
/** Answers arrive whole: the streaming text event of this API was not documented on the pages read. */
export const gemini = (key: string): TextProvider => ({ id: "gemini", async ask(a) {
  const by = `gemini:${a.model}`, input = a.turns.flatMap((t): unknown[] => (t.role === "user" ? [{ type: "user_input", content: t.parts.map((p) => (p.type === "text" ? p : { type: "image", data: p.data, mime_type: p.mime })) }] : t.role === "tools" ? t.results.map((r) => ({ type: "function_result", name: r.name, call_id: r.id, result: [{ type: "text", text: r.output }] })) : same(t, by) ? (t.raw as unknown[]) : [...t.calls.map((x) => ({ type: "function_call", id: x.id, name: x.name, arguments: x.args })), ...(t.text ? [{ type: "model_output", content: [{ type: "text", text: t.text }] }] : [])]));
  const d = (await (await call("gemini", `${GEMINI}/interactions`, post({ model: a.model, system_instruction: a.system, input, tools: a.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.schema })), generation_config: { max_output_tokens: a.max }, store: false }, gh(key), a.signal))).json()) as Row;
  if (d.status === "failed") throw fail("gemini", 500, d.error?.message ?? "failed");
  const steps = ((d.steps ?? []) as Row[]).filter((s) => s.type !== "user_input"), text = steps.filter((s) => s.type === "model_output").flatMap((s) => (s.content ?? []) as Row[]).filter((x) => x.type === "text").map((x) => x.text).join(""), calls = steps.filter((s) => s.type === "function_call").map((s) => ({ id: s.id, name: s.name, args: parse(s.arguments) }));
  if (text) a.onText?.(text);
  return { text, calls, usage: gUsage(d.usage), stop: d.status === "incomplete" ? "length" : calls.length ? "tools" : "end", raw: steps };
} });

export const workersAi = (ai: Ai): TextProvider => ({ id: "workers_ai", async ask(a) {
  const messages: Row[] = [{ role: "system", content: a.system }, ...a.turns.flatMap((t): Row[] => (t.role === "user" ? [{ role: "user", content: t.parts.map((p) => (p.type === "text" ? p.text : "[image]")).join("\n") }] : t.role === "tools" ? t.results.map((r) => ({ role: "tool", name: r.name, tool_call_id: r.id, content: r.output })) : [{ role: "assistant", content: t.text || "", ...(t.calls.length ? { tool_calls: t.calls.map((x) => ({ id: x.id, type: "function", function: { name: x.name, arguments: JSON.stringify(x.args) } })) } : {}) }]))];
  let r: Row; try { r = (await (ai.run as unknown as (m: string, i: unknown) => Promise<Row>)(a.model, { messages, tools: a.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } })), max_tokens: a.max })); } catch (e) { throw fail("workers_ai", 500, (e as Error).message); }
  const text = typeof r.response === "string" ? r.response : (r.choices?.[0]?.message?.content ?? ""), list = (r.tool_calls ?? r.choices?.[0]?.message?.tool_calls ?? []) as Row[], calls = list.map((x, i) => ({ id: x.id ?? `wa_${a.turns.length}_${i}`, name: x.name ?? x.function?.name, args: parse(x.arguments ?? x.function?.arguments) }));
  if (text) a.onText?.(text);
  return { text, calls, usage: r.usage?.prompt_tokens == null ? null : { input: r.usage.prompt_tokens, cached: 0, output: r.usage.completion_tokens ?? 0 }, stop: calls.length ? "tools" : r.choices?.[0]?.finish_reason === "length" ? "length" : "end" };
} });

/* ── Which provider can be used now ── */
export async function credential(env: Env, id: string): Promise<{ key: string; row: Row }> {
  const row = await one(env, "SELECT * FROM ai_connections WHERE id=?", id);
  if (!row?.credential || !row.enabled) throw new ApiError(409, "provider_not_connected", { provider: id });
  if (row.status === "error" || row.status === "expired") throw new ApiError(409, "provider_needs_attention", { provider: id });
  return { key: await open(env, row.credential, id), row };
}
let override: TextProvider | null = null;
/** Test seam: a scripted model. Only code running in the test process can set it; no setting or request can. */
export const setTextProvider = (p: TextProvider | null) => { override = p; };
export const scripted = () => !!override;
export async function textProvider(env: Env, provider: string): Promise<TextProvider> {
  if (override) return override;
  if (provider === "workers_ai") { const r = await one(env, "SELECT enabled,status FROM ai_connections WHERE id='workers_ai'"); if (!env.AI || !r?.enabled || r.status !== "connected") throw new ApiError(409, "provider_not_connected", { provider }); return workersAi(env.AI); }
  const make = ({ openai, anthropic, gemini } as Record<string, (k: string) => TextProvider>)[provider]; if (!make) throw new ApiError(409, "provider_not_connected", { provider });
  return make((await credential(env, provider)).key);
}
/** Asks the provider what this account may use. Nothing here is billed. */
export async function listModels(env: Env, provider: string, key: string): Promise<Found[]> {
  const get = async (u: string, headers: Record<string, string>) => (await (await call(provider, u, { headers, signal: AbortSignal.timeout(15_000) })).json()) as Row;
  if (provider === "openai") return ((await get("https://api.openai.com/v1/models", { authorization: `Bearer ${key}` })).data as Row[]).map((m) => ({ model: m.id, label: m.id }));
  if (provider === "anthropic") { const out: Found[] = []; let after = ""; for (let i = 0; i < 10; i++) { const d = await get(`https://api.anthropic.com/v1/models?limit=100${after ? `&after_id=${encodeURIComponent(after)}` : ""}`, { "x-api-key": key, "anthropic-version": "2026-10-21" }); out.push(...(d.data as Row[]).map((m) => ({ model: m.id, label: m.display_name ?? m.id }))); if (!d.has_more) break; after = d.last_id; } return out; }
  if (provider === "gemini") return ((await get(`${GEMINI}/models?pageSize=1000`, gh(key))).models as Row[]).map((m) => ({ model: String(m.name).replace(/^models\//, ""), label: m.displayName ?? m.display_name ?? m.name }));
  if (provider === "workers_ai") { if (!env.AI) throw new ApiError(409, "provider_not_connected", { provider }); return (await all(env, "SELECT model,label FROM ai_models WHERE provider='workers_ai'")) as unknown as Found[]; }
  throw new ApiError(422, "provider_unknown");
}

/* ── Media ── */
export interface Made { bytes: Uint8Array; mime: string; tokens?: Tokens | null; ref?: string }
const b64 = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
async function gemMedia(key: string, body: Row, type: string, ms: number): Promise<Made> {
  const d = (await (await call("gemini", `${GEMINI}/interactions`, post(body, gh(key), AbortSignal.timeout(ms)))).json()) as Row, item = ((d.steps ?? []) as Row[]).filter((s) => s.type === "model_output").flatMap((s) => (s.content ?? []) as Row[]).find((x) => x.type === type);
  if (!item) throw new ApiError(502, "provider_no_media", { provider: "gemini", status: d.status });
  if (item.data) return { bytes: b64(item.data), mime: item.mime_type, tokens: gUsage(d.usage), ref: d.id };
  const file = String(item.uri ?? "").match(/files\/[\w-]+/)?.[0]; if (!file) throw new ApiError(502, "provider_no_media", { provider: "gemini" });
  for (let i = 0; i < 60; i++) { const f = (await (await call("gemini", `${GEMINI}/${file}`, { headers: gh(key), signal: AbortSignal.timeout(15_000) })).json()) as Row; if (f.state === "ACTIVE") break; if (f.state === "FAILED" || i === 59) throw new ApiError(502, "provider_no_media", { provider: "gemini" }); await new Promise((r) => setTimeout(r, 5000)); }
  return { bytes: new Uint8Array(await (await call("gemini", `${GEMINI}/${file}:download?alt=media`, { headers: gh(key), signal: AbortSignal.timeout(120_000) })).arrayBuffer()), mime: item.mime_type ?? "video/mp4", tokens: gUsage(d.usage), ref: d.id };
}
export interface MediaAsk { prompt: string; aspect?: "1:1" | "4:5" | "9:16"; seconds?: number; voice?: string }
export async function makeMedia(env: Env, kind: "image" | "video" | "voice", provider: string, model: string, a: MediaAsk): Promise<Made> {
  if (provider === "gemini") {
    const { key } = await credential(env, "gemini");
    if (kind === "image") return gemMedia(key, { model, input: a.prompt, response_format: { type: "image", aspect_ratio: a.aspect ?? "1:1", image_size: "1K", mime_type: "image/jpeg" } }, "image", 180_000);
    if (kind === "video") return gemMedia(key, { model, input: a.prompt, response_format: { type: "video", aspect_ratio: "9:16", resolution: "720p", duration: `${Math.min(15, Math.max(3, Math.round(a.seconds ?? 8)))}s`, delivery: "uri" } }, "video", 720_000);
    return gemMedia(key, { model, input: a.prompt, response_format: { type: "audio" }, generation_config: { speech_config: [{ voice: a.voice ?? "Kore" }] } }, "audio", 180_000);
  }
  if (provider === "openai" && kind === "image") {
    const { key } = await credential(env, "openai"), size = a.aspect === "1:1" ? "1024x1024" : "1024x1536", d = (await (await call("openai", "https://api.openai.com/v1/images/generations", post({ model, prompt: a.prompt, size, quality: "medium", output_format: "jpeg" }, { authorization: `Bearer ${key}` }, AbortSignal.timeout(240_000)))).json()) as Row, u = d.usage;
    if (!d.data?.[0]?.b64_json) throw new ApiError(502, "provider_no_media", { provider }); return { bytes: b64(d.data[0].b64_json), mime: "image/jpeg", tokens: u?.input_tokens == null ? null : { input: u.input_tokens, cached: 0, output: u.output_tokens ?? 0 } };
  }
  if (provider === "workers_ai" && kind === "image") {
    if (!env.AI) throw new ApiError(409, "provider_not_connected", { provider }); const r = (await (env.AI.run as unknown as (m: string, i: unknown) => Promise<Row>)(model, { prompt: a.prompt.slice(0, 2000), steps: 4 })); if (!r.image) throw new ApiError(502, "provider_no_media", { provider }); return { bytes: b64(r.image), mime: "image/jpeg" };
  }
  throw new ApiError(422, "provider_cannot", { provider, kind });
}
