import type { Scene } from "@easyswift/shared/ai";

/* A motion advert drawn on a canvas and recorded by the browser: the owner's logo file as it is, exact text, no provider and no cost. */
export interface Look { bg: string; bg2: string; ink: string; soft: string; chip: string; chipInk: string }
export const LOOKS: Record<string, Look> = { blue: { bg: "#35559E", bg2: "#24407F", ink: "#FFFFFF", soft: "#DCE5F7", chip: "#EDBF69", chipInk: "#172F59" }, white: { bg: "#FFFFFF", bg2: "#E9EEF8", ink: "#172F59", soft: "#44536F", chip: "#EDBF69", chipInk: "#172F59" }, gold: { bg: "#EDBF69", bg2: "#E2AC45", ink: "#172F59", soft: "#2E3F63", chip: "#35559E", chipInk: "#FFFFFF" } };
export interface Plan { width: number; height: number; scenes: Scene[]; look: string; language: "ar" | "en" | "both"; cta: string; background?: string | null; voice?: string | null; logo: string }
export interface Result { blob: Blob; mime: string; duration_ms: number }
/** MP4 first, because Instagram accepts nothing else. */
const TYPES = ["video/mp4;codecs=avc1.42E028,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
export const recorderType = (): string | null => (typeof MediaRecorder === "undefined" || !("captureStream" in HTMLCanvasElement.prototype) ? null : (TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null));
const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("image")); i.src = src; });
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const FONT = (n: number, w = 600) => `${w} ${n}px Inter, Plex, sans-serif`;
function lines(x: CanvasRenderingContext2D, s: string, max: number): string[] { const out: string[] = []; let l = ""; for (const w of s.split(/\s+/)) { const t = l ? `${l} ${w}` : w; if (l && x.measureText(t).width > max) { out.push(l); l = w; } else l = t; } if (l) out.push(l); return out; }

export interface Drawing { draw: (seconds: number) => void; total: number }
/** Prepares the pictures and fonts once; `draw` then paints any moment, for the preview as well as the recording. */
export async function prepare(canvas: HTMLCanvasElement, p: Plan): Promise<Drawing> {
  canvas.width = p.width; canvas.height = p.height; const x = canvas.getContext("2d")!, W = p.width, H = p.height, k = LOOKS[p.look] ?? LOOKS.blue!, [logo, back] = await Promise.all([load(p.logo), p.background ? load(p.background).catch(() => null) : null]);
  await Promise.all([document.fonts.load(FONT(80), "غسيل Wash"), document.fonts.load(FONT(40, 400), "غسيل Wash")]).catch(() => undefined);
  const total = p.scenes.reduce((s, y) => s + y.seconds, 0), end = Math.min(2.5, total * 0.2);
  const words = (s: string, y: number, size: number, color: string, rtl: boolean, w = 600) => { x.font = FONT(size, w); x.fillStyle = color; x.direction = rtl ? "rtl" : "ltr"; x.textAlign = "center"; let at = y; for (const l of lines(x, s, W * 0.82).slice(0, 4)) { x.fillText(l, W / 2, at); at += size * 1.32; } return at; };
  const mark = (y: number, L: number) => { x.fillStyle = "#FFFFFF"; x.beginPath(); x.roundRect(W / 2 - L / 2 - 22, y, L + 44, L + 44, 36); x.fill(); x.drawImage(logo, W / 2 - L / 2, y + 22, L, L); };
  const draw = (t: number) => {
    let n = 0, start = 0; while (n < p.scenes.length - 1 && t >= start + p.scenes[n]!.seconds) start += p.scenes[n++]!.seconds; const s = p.scenes[n]!, inside = t - start, a = ease(inside / 0.6), out = n < p.scenes.length - 1 ? 1 - ease((inside - s.seconds + 0.3) / 0.3) : 1, last = t > total - end;
    x.globalAlpha = 1; x.direction = "ltr"; const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, k.bg); g.addColorStop(1, k.bg2); x.fillStyle = g; x.fillRect(0, 0, W, H);
    if (back) { const z = Math.max(W / back.width, H / back.height) * (1.04 + 0.08 * (t / total)), bw = back.width * z, bh = back.height * z; x.drawImage(back, (W - bw) / 2, (H - bh) / 2, bw, bh); x.fillStyle = k.bg2; x.globalAlpha = 0.68; x.fillRect(0, 0, W, H); x.globalAlpha = 1; }
    else { x.globalAlpha = 0.07; x.fillStyle = k.ink; for (let i = 0; i < 3; i++) { x.beginPath(); const y = H * (0.45 + i * 0.16), d = Math.sin(t * 0.8 + i) * 46; x.moveTo(0, y + d); x.bezierCurveTo(W * 0.3, y - 110 - d, W * 0.65, y + 140 + d, W, y - d); x.lineTo(W, H); x.lineTo(0, H); x.fill(); } x.globalAlpha = 1; }
    x.globalAlpha = 1; mark(H * 0.13, 270); x.globalAlpha = Math.min(a, out);
    const ar = p.language !== "en", main = ar ? s.text_ar || s.text_en : s.text_en || s.text_ar, y = words(main, H * 0.47 + (1 - a) * 70, main.length > 30 ? 84 : 104, k.ink, ar && !!s.text_ar);
    if (p.language === "both" && s.text_en && s.text_ar) words(s.text_en, y + 26 + (1 - a) * 90, 50, k.soft, false, 400);
    if (last && p.cta) { const b = ease((t - (total - end)) / 0.5); x.globalAlpha = b; x.font = FONT(50); const w = x.measureText(p.cta).width + 130; x.fillStyle = k.chip; x.beginPath(); x.roundRect((W - w) / 2, H * 0.74, w, 116, 58); x.fill(); x.fillStyle = k.chipInk; x.textAlign = "center"; x.direction = ar ? "rtl" : "ltr"; x.fillText(p.cta, W / 2, H * 0.74 + 76); }
    // progress of the clip, a thin line above the area the apps cover
    x.globalAlpha = 0.9; x.fillStyle = k.chip; const done = W * 0.6 * Math.min(1, t / total); x.fillRect(ar ? W * 0.8 - done : W * 0.2, H * 0.835, done, 6); x.globalAlpha = 1;
  };
  return { draw, total };
}
/** Records in real time. The clock comes from the page, so a slow computer drops frames but keeps the length. */
export async function record(canvas: HTMLCanvasElement, p: Plan, on: (percent: number) => void, signal: AbortSignal): Promise<Result> {
  const type = recorderType(); if (!type) throw new Error("no_recorder"); const { draw, total } = await prepare(canvas, p); draw(0);
  const stream = canvas.captureStream(30), audio = new AudioContext(), out = audio.createMediaStreamDestination(); let voice: AudioBufferSourceNode | null = null;
  try {
    if (p.voice) { const b = await audio.decodeAudioData(await (await fetch(p.voice, { signal })).arrayBuffer()); voice = audio.createBufferSource(); voice.buffer = b; voice.connect(out); }
    else { const quiet = audio.createGain(), osc = audio.createOscillator(); quiet.gain.value = 0; osc.connect(quiet).connect(out); osc.start(); } // a silent track: some players refuse a file without one
    await audio.resume(); for (const t of out.stream.getAudioTracks()) stream.addTrack(t);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 128_000 }), parts: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const stopped = new Promise<void>((ok, no) => { rec.onstop = () => ok(); rec.onerror = () => no(new Error("recorder")); }); rec.start(500); voice?.start(); const t0 = performance.now();
    await new Promise<void>((ok, no) => { const step = () => { if (signal.aborted) { rec.stop(); no(new DOMException("aborted", "AbortError")); return; } const t = (performance.now() - t0) / 1000; draw(Math.min(t, total)); on(Math.min(100, Math.round((t / total) * 100))); if (t >= total) ok(); else setTimeout(step, 33); }; step(); });
    const took = performance.now() - t0; rec.stop(); await stopped; const mime = type.split(";")[0]!; return { blob: new Blob(parts, { type: mime }), mime, duration_ms: Math.round(took) };
  } finally { for (const t of stream.getTracks()) t.stop(); await audio.close().catch(() => undefined); }
}
/** Size and length of a file the owner uploads, read in the browser because the server does not decode video. */
export function measure(f: File): Promise<{ width?: number; height?: number; duration_ms?: number }> {
  const url = URL.createObjectURL(f), done = <T,>(v: T) => { URL.revokeObjectURL(url); return v; };
  if (f.type.startsWith("image/")) return load(url).then((i) => done({ width: i.naturalWidth, height: i.naturalHeight }), () => done({}));
  return new Promise((ok) => { const v = document.createElement(f.type.startsWith("audio/") ? "audio" : "video"); v.preload = "metadata"; v.onloadedmetadata = () => ok(done({ ...(v instanceof HTMLVideoElement && v.videoWidth ? { width: v.videoWidth, height: v.videoHeight } : {}), ...(Number.isFinite(v.duration) ? { duration_ms: Math.round(v.duration * 1000) } : {}) })); v.onerror = () => ok(done({})); v.src = url; });
}
