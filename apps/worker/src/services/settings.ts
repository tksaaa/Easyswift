import { FEATURE_FLAGS, FLAG_DEFAULTS, type FeatureFlag } from "@easyswift/shared/access";
import { SETTING_KEYS, SETTINGS, type SettingKey } from "@easyswift/shared/settings";
import type { Env } from "../env";
import { all, ApiError, audit, batch, bad, can, one, st, type Ctx } from "../lib";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each value is validated by its own schema on write
export type Settings = Record<SettingKey, any>;
export async function loadSettings(env: Env): Promise<{ values: Settings; confirmed: Set<string> }> {
  const rows = await all<{ key: string; value: string }>(env, "SELECT key,value FROM settings");
  const values = Object.fromEntries(SETTING_KEYS.map((k) => [k, SETTINGS[k].def])) as Settings;
  for (const r of rows) if (r.key in SETTINGS) values[r.key as SettingKey] = JSON.parse(r.value);
  return { values, confirmed: new Set(rows.map((r) => r.key)) };
}
export const getSettings = async (env: Env) => (await loadSettings(env)).values;
export async function saveSettings(c: Ctx, patch: Record<string, unknown>) {
  const stmts: D1PreparedStatement[] = [], detail: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!Object.hasOwn(SETTINGS, k)) throw bad("unknown_setting", k);
    const def = SETTINGS[k as SettingKey]; if (def.group === "ai" && !can(c, "ai.manage")) throw new ApiError(403, "forbidden", { permission: "ai.manage" }); // only the owner sets the agent's limits
    const r = def.schema.safeParse(v);
    if (!r.success) throw bad("validation", [{ path: k, message: r.error.issues[0]?.message }]);
    stmts.push(st(c.env, "INSERT INTO settings (key,value,is_public,updated_at,updated_by) VALUES (?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at, updated_by=excluded.updated_by", k, JSON.stringify(r.data), def.pub ? 1 : 0, c.now, c.actor.id));
    detail[k] = typeof r.data === "string" && r.data.length > 80 ? "[text]" : r.data;
  }
  await batch(c.env, [...stmts, audit(c, "settings.update", "settings", null, detail)]);
}
export async function flags(env: Env): Promise<Record<FeatureFlag, boolean>> {
  const rows = await all<{ key: string; enabled: number }>(env, "SELECT key,enabled FROM feature_flags"), m = new Map(rows.map((r) => [r.key, !!r.enabled]));
  return Object.fromEntries(FEATURE_FLAGS.map((k) => [k, m.get(k) ?? FLAG_DEFAULTS[k]])) as Record<FeatureFlag, boolean>;
}
export const flagOn = async (env: Env, k: FeatureFlag) => { const r = await one<{ enabled: number }>(env, "SELECT enabled FROM feature_flags WHERE key=?", k); return r ? !!r.enabled : FLAG_DEFAULTS[k]; };
