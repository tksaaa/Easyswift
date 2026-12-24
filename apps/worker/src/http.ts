import { Hono, type Context } from "hono";
import { z } from "zod";
import type { FeatureFlag, Permission } from "@easyswift/shared/access";
import type { Env } from "./env";
import { ApiError, readLimited, type Ctx } from "./lib";
import { applyLimit } from "./limits";
import { flagOn } from "./services/settings";

export type App = { Bindings: Env; Variables: { ctx: Ctx; session: string } };
export type C = Context<App>;
type Method = "get" | "post" | "put" | "patch" | "delete";
type Access = Permission | "session" | "public";
export interface RouteDoc { method: Method; path: string; perm: Access; flag?: FeatureFlag; summary: string; body?: z.ZodType; query?: z.ZodType }
export const ROUTES: RouteDoc[] = [];

interface Spec<B extends z.ZodType, Q extends z.ZodType> { perm: Access; summary: string; flag?: FeatureFlag; body?: B; query?: Q; /** largest JSON body in bytes; 1 MB unless a route needs more */ max?: number }
export const JSON_MAX = 1_000_000;
/** A field the schema does not name is refused, so nothing can be slipped into a record. */
const closed = (s: z.ZodType) => (s instanceof z.ZodObject && !s.def.catchall ? s.strict() : s);
const issues = (e: z.ZodError) => e.issues.slice(0, 20).map((i) => ({ path: i.path.join("."), message: i.message }));

/** Every endpoint is declared here: permission, flag, validation and OpenAPI entry come from one spec, so none can be skipped. */
export function router() {
  const app = new Hono<App>();
  const add = (method: Method) => <B extends z.ZodType = z.ZodUnknown, Q extends z.ZodType = z.ZodUnknown>(path: string, spec: Spec<B, Q>, h: (c: Ctx, a: { body: z.output<B>; query: z.output<Q>; param: (k: string) => string; http: C; /** the body as it was sent */ sent: unknown }) => unknown) => {
    const schema = spec.body && closed(spec.body);
    ROUTES.push({ method, path, ...spec });
    app.on(method.toUpperCase(), path, async (hc: C) => {
      const ctx = hc.get("ctx");
      if (spec.perm !== "public") {
        if (!ctx.actor.id) throw new ApiError(401, "unauthenticated");
        if (spec.perm !== "session" && !ctx.actor.permissions.has(spec.perm)) throw new ApiError(403, "forbidden", { permission: spec.perm });
        await applyLimit(ctx, method, path);
      }
      if (spec.flag && !(await flagOn(ctx.env, spec.flag))) throw new ApiError(403, "feature_disabled", { flag: spec.flag });
      let body: unknown, query: unknown, raw: unknown;
      if (schema) {
        const bytes = await readLimited(hc.req.raw, spec.max ?? JSON_MAX); try { raw = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new ApiError(400, "invalid_json"); }
        const r = schema.safeParse(raw); if (!r.success) throw new ApiError(422, "validation", issues(r.error)); body = r.data;
      }
      if (spec.query) { const r = spec.query.safeParse(hc.req.query()); if (!r.success) throw new ApiError(422, "validation", issues(r.error)); query = r.data; }
      const out = await h(ctx, { body: body as z.output<B>, query: query as z.output<Q>, param: (k) => hc.req.param(k) ?? "", http: hc, sent: raw });
      return out instanceof Response ? out : hc.json((out ?? { ok: true }) as object);
    });
  };
  return { app, get: add("get"), post: add("post"), put: add("put"), patch: add("patch"), del: add("delete") };
}
export const idem = (hc: C): string => { const k = hc.req.header("idempotency-key"); if (!k || !/^[\w-]{8,100}$/.test(k)) throw new ApiError(400, "idempotency_key_required"); return k; };
export const qInt = (d: number, max: number) => z.coerce.number().int().min(0).max(max).default(d);
export const pageQ = z.object({ q: z.string().max(100).optional(), limit: qInt(50, 200), offset: qInt(0, 1_000_000) });
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), "date");
export const id = z.string().min(1).max(60);

export function openapi() {
  const paths: Record<string, Record<string, unknown>> = {};
  const js = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any" }) as { properties?: Record<string, unknown> };
  for (const r of ROUTES) {
    const p = "/api" + r.path.replace(/:(\w+)/g, "{$1}");
    const params = [...r.path.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
    const q = r.query ? Object.entries(js(r.query).properties ?? {}).map(([name, schema]) => ({ name, in: "query", schema })) : [];
    (paths[p] ??= {})[r.method] = {
      summary: r.summary, tags: [r.path.split("/")[1]], "x-permission": r.perm, ...(r.flag ? { "x-feature-flag": r.flag } : {}), parameters: [...params, ...q],
      ...(r.body ? { requestBody: { required: true, content: { "application/json": { schema: js(closed(r.body)) } } } } : {}), security: r.perm === "public" ? [] : [{ session: [] }],
      responses: { 200: { description: "Success" }, default: { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } } },
    };
  }
  return { openapi: "3.1.0", info: { title: "EasySwift API", version: "1.0.0" }, paths, components: { securitySchemes: { session: { type: "apiKey", in: "cookie", name: "es_session" } }, schemas: { Error: { type: "object", required: ["error"], properties: { error: { type: "string" }, detail: {}, correlation_id: { type: "string" } } } } } };
}
