import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect } from "vitest";
import { SYSTEM, uid, type Ctx, type Row } from "../../apps/worker/src/lib";
import type { Env } from "../../apps/worker/src/env";
import { createUser, loadActor } from "../../apps/worker/src/auth";

export const E = env as unknown as Env;
export const ORIGIN = "http://localhost:8787", PASSWORD = "correct-horse-battery";
const worker = (exports as unknown as { default: Fetcher }).default;
export const raw = (path: string, init: RequestInit = {}) => worker.fetch(ORIGIN + path, { redirect: "manual", ...init });

export interface Client { get(p: string): Promise<Res>; post(p: string, b?: unknown, key?: string): Promise<Res>; patch(p: string, b: unknown): Promise<Res>; put(p: string, b: unknown): Promise<Res>; del(p: string): Promise<Res>; cookie: string; upload(p: string, b: BodyInit): Promise<Res>; userId: string }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read arbitrary response shapes
export interface Res { status: number; body: any; headers: Headers; text: string }
export function client(cookie = "", userId = ""): Client {
  const call = async (method: string, path: string, body?: unknown, key?: string, binary = false): Promise<Res> => {
    const r = await raw("/api" + path, { method, headers: { cookie, "x-requested-with": "easyswift", origin: ORIGIN, "idempotency-key": key ?? crypto.randomUUID(), ...(body !== undefined && !binary ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : binary ? (body as BodyInit) : JSON.stringify(body) });
    const text = await r.text(); let parsed: unknown = null; try { parsed = JSON.parse(text); } catch { /* binary or csv */ }
    return { status: r.status, body: parsed, headers: r.headers, text };
  };
  return { cookie, userId, get: (p) => call("GET", p), post: (p, b = {}, k) => call("POST", p, b, k), patch: (p, b) => call("PATCH", p, b), put: (p, b) => call("PUT", p, b), del: (p) => call("DELETE", p), upload: (p, b) => call("POST", p, b, undefined, true) };
}
/** Creates a user with the given role and signs in through the real endpoint. */
export async function signIn(role: string, employee_id: string | null = null): Promise<Client> {
  // an employee profile belongs to one account, so signing in again reuses it
  const known = employee_id ? (await rows("SELECT id,email FROM users WHERE employee_id=?", employee_id))[0] : undefined;
  const email: string = known?.email ?? `${role}-${crypto.randomUUID().slice(0, 8)}@example.test`, id: string = known?.id ?? (await createUser(E, { email, name: `Test ${role}`, password: PASSWORD, roles: [role], employee_id, mustChange: false }));
  const r = await raw("/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "easyswift", "cf-connecting-ip": crypto.randomUUID() }, body: JSON.stringify({ email, password: PASSWORD }) });
  expect(r.status).toBe(200); await r.text();
  return client(r.headers.get("set-cookie")!.split(";")[0], id);
}
export const ctxFor = async (c: Client, now = Date.now()): Promise<Ctx> => ({ env: E, actor: (await loadActor(E, c.userId)) ?? SYSTEM, cid: "test", now });
export const sys = (now = Date.now()): Ctx => ({ env: E, actor: SYSTEM, cid: "test", now });
export const ok = (r: Res) => { if (r.status !== 200) throw new Error(`${r.status} ${r.text}`); return r.body; };

export async function rows(sql: string, ...p: (string | number | null)[]) { return (await E.DB.prepare(sql).bind(...p).all<Row>()).results; }
export const count = async (sql: string, ...p: (string | number | null)[]) => (await rows(sql, ...p))[0]!.n as number;
/** Tomorrow at a given Dubai hour: always in the future and inside default working hours. */
export const slot = (hour: number, days = 1, min = 0) => Math.floor((Date.now() + 4 * 3600_000) / 86400_000 + days) * 86400_000 - 4 * 3600_000 + (hour * 60 + min) * 60_000;
export const SQUARE = (w: number, s: number, e: number, n: number) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });

export interface World { owner: Client; service: string; suv: string; sedan: string; customer: string; vehicle: string; employee: string; employee2: string; team: string; zone: string }
let n = 0;
/** Minimal synthetic business: one priced service, one customer, one crew and one square zone. */
export async function world(): Promise<World> {
  const owner = await signIn("owner"), k = ++n;
  const sedan = "vcat_sedan", suv = "vcat_suv"; // from migration 0004
  const service = ok(await owner.post("/records/services", { name_en: `Wash ${k}`, name_ar: `غسيل ${k}`, duration_min: 45, material_cost_minor: 300 })).id;
  ok(await owner.post("/records/service_prices", { service_id: service, price_minor: 5000, effective_from: "2020-01-01" })); ok(await owner.post("/records/service_prices", { service_id: service, vehicle_category_id: suv, price_minor: 7000, effective_from: "2020-01-01" }));
  const customer = ok(await owner.post("/customers", { name: `Customer ${k}`, phone: `+97150${String(1000000 + Math.floor(Math.random() * 8999999))}` })).id, vehicle = ok(await owner.post("/records/vehicles", { customer_id: customer, make: "Toyota", category_id: suv })).id;
  const zone = ok(await owner.post("/geo/zones", { code: `T${uid("").slice(1, 8)}`, name_en: "Test zone", name_ar: "نطاق تجريبي", geometry: SQUARE(55.6, 24.1, 55.9, 24.35), active: 1, travel_fee_minor: 1000 })).id;
  const employee = ok(await owner.post("/records/employees", { name: `Worker ${k}A`, zone_id: zone })).id, employee2 = ok(await owner.post("/records/employees", { name: `Worker ${k}B` })).id;
  // Fixture settings, so older suites keep exact numbers. The owner's real defaults are tested in business.test.ts.
  ok(await owner.put("/settings", { open_time: "08:00", close_time: "22:00", vat_enabled: false })); ok(await owner.patch("/geo/zones/zone_al_amrah", { geometry: SQUARE(55.6, 24.1, 55.9, 24.35), approved: 1 }));
  const team = ok(await owner.post("/records/teams", { name: `Team ${k}`, zone_id: zone, daily_capacity: 8 })).id; ok(await owner.post("/records/team_members", { team_id: team, employee_id: employee }));
  return { owner, service, suv, sedan, customer, vehicle, employee, employee2, team, zone };
}
export async function order(w: World, o: Row = {}): Promise<string> { return ok(await w.owner.post("/orders", { customer_id: w.customer, vehicle_id: w.vehicle, items: [{ service_id: w.service, qty: 1 }], lat: 24.22, lng: 55.75, scheduled_start: slot(10), allow_duplicate: true, ...o })).id; }
export async function assigned(w: World, o: Row = {}, who: Row = { team_id: w.team }): Promise<string> { const id = await order(w, o); ok(await w.owner.post(`/orders/${id}/status`, { to: "confirmed" })); ok(await w.owner.post(`/orders/${id}/schedule`, { start: o.scheduled_start ?? slot(10) })); ok(await w.owner.post(`/orders/${id}/assign`, who)); return id; }
export async function complete(w: World, id: string) { for (const to of ["on_the_way", "arrived", "washing", "quality_check", "completed"]) ok(await w.owner.post(`/orders/${id}/status`, { to })); }
