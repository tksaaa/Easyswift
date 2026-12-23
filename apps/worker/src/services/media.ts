import { bad, insert, sha256, uid, type Ctx, type Row } from "../lib";

const MAGIC: [string, (b: Uint8Array) => boolean][] = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff], ["image/png", (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ["image/webp", (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP"], ["application/pdf", (b) => ascii(b, 0, 5) === "%PDF-"],
  ["audio/ogg", (b) => ascii(b, 0, 4) === "OggS"], ["video/mp4", (b) => ascii(b, 4, 8) === "ftyp"],
];
const ascii = (b: Uint8Array, a: number, z: number) => String.fromCharCode(...b.slice(a, z));
/** The type comes from the bytes. A browser's or sender's claim is ignored. */
export const sniff = (b: Uint8Array) => MAGIC.find(([, f]) => f(b))?.[0] ?? null;
export const MAX_IMAGE = 8_000_000, MAX_MEDIA = 16_000_000;

export async function storeMedia(c: Ctx, bytes: ArrayBuffer, kind: "before" | "after" | "whatsapp", link: { order_id?: string; message_id?: string }) {
  const b = new Uint8Array(bytes), mime = sniff(b), image = mime?.startsWith("image/");
  if (!mime || (kind !== "whatsapp" && !image)) throw bad("file_type_not_allowed");
  if (b.byteLength > (image ? MAX_IMAGE : MAX_MEDIA)) throw bad("file_too_large");
  const id = uid("med"), key = `${kind}/${new Date(c.now).toISOString().slice(0, 7)}/${id}`;
  await c.env.MEDIA.put(key, bytes, { httpMetadata: { contentType: mime } });
  const row: Row = { id, r2_key: key, mime, size: b.byteLength, kind, sha256: await sha256(b), order_id: link.order_id, message_id: link.message_id, uploaded_by: c.actor.id };
  try { await insert(c.env, "media_assets", row).run(); } catch (e) { await c.env.MEDIA.delete(key); throw e; }
  return id;
}
