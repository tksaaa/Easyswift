import type { Env } from "../env";
import { ApiError } from "../lib";

/* Provider keys: AES-GCM with a Worker secret. The row id is bound in as additional data, so a ciphertext moved to another row will not open. */
const bytes = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0)), text = (b: Uint8Array) => btoa(String.fromCharCode(...b));
async function key(env: Env) {
  if (!env.CREDENTIALS_KEY) throw new ApiError(503, "vault_not_configured");
  return crypto.subtle.importKey("raw", bytes(env.CREDENTIALS_KEY), "AES-GCM", false, ["encrypt", "decrypt"]);
}
const data = (s: string) => new TextEncoder().encode(s);
export async function seal(env: Env, plain: string, owner: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12)); return `v1.${text(iv)}.${text(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: data(owner) }, await key(env), data(plain))))}`;
}
export async function open(env: Env, sealed: string, owner: string): Promise<string> {
  const [v, iv, body] = sealed.split("."); if (v !== "v1" || !iv || !body) throw new ApiError(503, "credential_unreadable");
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv), additionalData: data(owner) }, await key(env), bytes(body))); } catch (e) { throw e instanceof ApiError ? e : new ApiError(503, "credential_unreadable"); }
}
/** The only part of a key that is ever shown again. */
export const hint = (s: string) => (s.length >= 12 ? `…${s.slice(-4)}` : "…");
/** Links to private media for a network that has to fetch it: signed, short-lived, one file. */
export async function signLink(env: Env, media: string, exp: number): Promise<string> {
  if (!env.CREDENTIALS_KEY) throw new ApiError(503, "vault_not_configured");
  const k = await crypto.subtle.importKey("raw", data("media-link:" + env.CREDENTIALS_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${media}.${exp}.${[...new Uint8Array(await crypto.subtle.sign("HMAC", k, data(`${media}.${exp}`)))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
