import fontkit from "@pdf-lib/fontkit";

/**
 * fontkit writes a font subset through a queue that every request in the isolate shares. Two documents made at the
 * same moment could then finish each other's work, which Workers forbids: one of them hangs. This writer collects
 * the same bytes directly, with no queue and no timer.
 */
class Bytes {
  pos = 0; #b = new Uint8Array(65_536); #v = new DataView(this.#b.buffer);
  #room(n: number) { if (this.pos + n > this.#b.length) { const b = new Uint8Array(Math.max(this.#b.length * 2, this.pos + n)); b.set(this.#b); this.#b = b; this.#v = new DataView(b.buffer); } const at = this.pos; this.pos += n; return at; }
  #n(size: number, put: (v: DataView, at: number) => void) { const at = this.#room(size); put(this.#v, at); return this.pos; }
  writeUInt8 = (x: number) => this.#n(1, (v, a) => v.setUint8(a, x));
  writeInt8 = (x: number) => this.#n(1, (v, a) => v.setInt8(a, x));
  writeUInt16BE = (x: number) => this.#n(2, (v, a) => v.setUint16(a, x));
  writeUInt16LE = (x: number) => this.#n(2, (v, a) => v.setUint16(a, x, true));
  writeInt16BE = (x: number) => this.#n(2, (v, a) => v.setInt16(a, x));
  writeInt16LE = (x: number) => this.#n(2, (v, a) => v.setInt16(a, x, true));
  writeUInt24BE = (x: number) => { this.writeUInt8((x >>> 16) & 255); return this.writeUInt16BE(x & 0xffff); };
  writeInt24BE = (x: number) => this.writeUInt24BE(x & 0xffffff);
  writeUInt32BE = (x: number) => this.#n(4, (v, a) => v.setUint32(a, x));
  writeUInt32LE = (x: number) => this.#n(4, (v, a) => v.setUint32(a, x, true));
  writeInt32BE = (x: number) => this.#n(4, (v, a) => v.setInt32(a, x));
  writeInt32LE = (x: number) => this.#n(4, (v, a) => v.setInt32(a, x, true));
  writeBuffer = (x: ArrayLike<number>) => { const at = this.#room(x.length); this.#b.set(x, at); return this.pos; };
  writeString = (s: string, encoding = "ascii") => { if (encoding !== "ascii") throw new Error(`font text encoding not supported: ${encoding}`); return this.writeBuffer(Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 255)); };
  fill = (x: number, n: number) => { const at = this.#room(n); this.#b.fill(x, at, at + n); return this.pos; };
  done = () => this.#b.slice(0, this.pos);
}
interface Subset { encode(s: Bytes): void; encodeStream(): unknown }
interface Font { createSubset(): Subset }

/** pdf-lib listens for data, end and error, in that order, inside a promise: a failure while encoding rejects it. */
const direct = (s: Subset) => { let data: (b: Uint8Array) => void = () => {}; const out = { on(event: string, f: (b?: unknown) => void) { if (event === "data") data = f; else if (event === "end") { const w = new Bytes(); s.encode(w); data(w.done()); f(); } return out; } }; return out; };
export default {
  create(bytes: Uint8Array, name?: string) {
    const font = (fontkit as unknown as { create(b: Uint8Array, n?: string): Font }).create(bytes, name), make = font.createSubset.bind(font);
    font.createSubset = () => { const s = make(); s.encodeStream = () => direct(s); return s; }; return font;
  },
} as unknown as typeof fontkit;
