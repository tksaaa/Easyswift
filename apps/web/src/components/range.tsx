import { PRESETS, type Preset } from "@easyswift/shared/time";
import { today, useParams2 } from "../lib/hooks";
import { useI18n, type Key } from "../lib/i18n";
import { Input, Select } from "./ui";

export function useRange(def: Preset = "last30") {
  const [p, set] = useParams2(), preset = (PRESETS as readonly string[]).includes(p.preset ?? "") ? (p.preset as Preset) : def, from = p.from ?? "", to = p.to ?? "", custom = preset === "custom";
  const q: { preset: Preset; from?: string; to?: string } = custom ? (from && to && from <= to ? { preset, from, to } : { preset: def }) : { preset };
  return { q, preset, from, to, set };
}
export type RangeState = ReturnType<typeof useRange>;
export function RangePicker({ r }: { r: RangeState }) {
  const i = useI18n();
  return <div className="flex flex-wrap items-center gap-2"><Select aria-label={i.t("u.period")} value={r.preset} onChange={(e) => r.set({ preset: e.target.value, ...(e.target.value === "custom" ? { from: r.from || today().slice(0, 8) + "01", to: r.to || today() } : { from: null, to: null }) })}>{PRESETS.map((p) => <option key={p} value={p}>{i.t(`pr.${p}` as Key)}</option>)}</Select>
    {r.preset === "custom" && <><Input type="date" aria-label={i.t("f.date_from")} className="w-auto" value={r.from} max={r.to || undefined} onChange={(e) => r.set({ from: e.target.value })} /><Input type="date" aria-label={i.t("f.date_to")} className="w-auto" value={r.to} min={r.from || undefined} onChange={(e) => r.set({ to: e.target.value })} /></>}</div>;
}
