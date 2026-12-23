export interface Toast { id: number; text: string; tone: "ok" | "bad" }
let n = 0, list: Toast[] = []; const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const dismiss = (id: number) => { list = list.filter((x) => x.id !== id); emit(); };
export function toast(text: string, tone: Toast["tone"] = "ok") { const id = ++n; list = [...list.slice(-2), { id, text, tone }]; emit(); setTimeout(() => dismiss(id), tone === "bad" ? 9000 : 4000); }
export const toasts = { subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; }, get: () => list };
