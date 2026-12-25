import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { STAGES, STAGE_COLOR, type Stage } from "@easyswift/shared/stages";
import { useApi, type Row } from "../lib/api";
import { useLatest, useMedia } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { services } from "./order-bits";
import type { Yard as Scene, YardCar } from "./yard-scene";

/** Today's work as cars standing where each job really is, from the same list as Operations, so the two never disagree. The counts are links in the page, so nothing depends on seeing the picture. */
export function Yard() {
  const rows = useApi<{ rows: Row[] }>("/ops/board", {}, { refetchInterval: 30_000 }).data?.rows;
  const i = useI18n(), go = useNavigate(), still = useMedia("(prefers-reduced-motion: reduce)"), box = useRef<HTMLDivElement>(null), art = useRef<HTMLCanvasElement>(null), scene = useRef<Scene | null>(null), tags = useRef<Partial<Record<Stage, HTMLElement | null>>>({}), [ready, setReady] = useState(false), [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null);
  const { cars, bookings, count } = useMemo(() => {
    const bookings: Record<Stage, number> = { open: 0, washing: 0, completed: 0 }, count = { ...bookings }, cars: YardCar[] = [];
    for (const o of rows ?? []) { const stage = o.stage as Stage; if (!STAGES.includes(stage)) continue; const n = Math.max(1, Number(o.vehicle_count) || 1); bookings[stage]++; count[stage] += n; for (let k = 0; k < Math.min(n, 6); k++) cars.push({ key: `${o.id}:${k}`, id: o.id, stage }); }
    return { cars, bookings, count };
  }, [rows]), latest = useLatest(cars), open = useLatest((id: string) => void go(`/orders/${id}`));
  useEffect(() => {
    let off = false; const repaint = () => scene.current?.paint();
    // three.js is a separate file, fetched only when this page is opened
    void import("./yard-scene").then(({ createYard }) => {
      if (off || !art.current || !box.current) return;
      scene.current = createYard(art.current, box.current, { rtl: i.rtl, still, onPick: (id) => open.current(id), onHover: (id, x, y) => setTip((t) => (id ? { id, x, y } : t && null)), onPlace: (s, x, y) => { const el = tags.current[s]; if (el) { el.style.setProperty("--x", `${x.toFixed(1)}px`); el.style.setProperty("--y", `${y.toFixed(1)}px`); } } });
      scene.current.cars(latest.current); setReady(true);
    }).catch(() => { /* no WebGL, or the file did not arrive: the counts stand on their own */ });
    document.addEventListener("es:theme", repaint);
    return () => { off = true; document.removeEventListener("es:theme", repaint); scene.current?.dispose(); scene.current = null; setReady(false); };
  }, [i.rtl, still, latest, open]);
  useEffect(() => { scene.current?.cars(cars); }, [cars]);
  const o = tip && rows?.find((x) => x.id === tip.id);
  return <section className="yard" aria-label={i.t("yard.title")} data-ready={ready || undefined}>
    <header><h2>{i.t("yard.title")}</h2><p>{rows && !cars.length ? i.t("yard.empty") : i.t("yard.hint")}</p></header>
    {/* a canvas cannot be reused once its WebGL context is gone, so each scene gets its own */}
    <div ref={box} className="yard-view"><canvas key={`${i.lang}-${still}`} ref={art} aria-hidden="true" />
      <ul>{STAGES.map((s) => <li key={s} ref={(el) => { tags.current[s] = el; }}><Link to={`/operations?stage=${s}`}><i aria-hidden style={{ background: STAGE_COLOR[s] }} /><span>{i.t(`ops.${s}`)}</span><strong><bdi>{i.num(bookings[s])}</bdi></strong>{count[s] > bookings[s] && <small>{i.t("ord.cars_n", { n: count[s] })}</small>}</Link></li>)}</ul>
      {o && tip && <div aria-hidden className="yard-tip" style={{ left: tip.x, top: tip.y }}><b>{o.scheduled_start ? i.time(o.scheduled_start) : "—"} · {o.customer_name}</b><span>{services(i, o)}</span></div>}</div>
  </section>;
}
