import { Check, Palette } from "lucide-react";
import { THEMES, type Theme } from "@easyswift/shared/settings";
import { useTheme } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { cn, IconBtn, Menu } from "./ui";

/** Ground and accent of each theme, so the choice can be seen before it is made. */
const SWATCH: Record<Theme, [string, string]> = { light: ["#f5f7fb", "#35559e"], sand: ["#f3e7d0", "#7a5222"], pearl: ["#ffffff", "#3b4252"], dark: ["#0e1626", "#4a6fc4"] };
export const Swatch = ({ t }: { t: Theme }) => <i aria-hidden className="size-5 shrink-0 rounded-full border border-line" style={{ background: `linear-gradient(135deg, ${SWATCH[t][0]} 50%, ${SWATCH[t][1]} 50%)` }} />;
export function ThemeMenu() {
  const i = useI18n(), [theme, set] = useTheme();
  return <Menu trigger={<IconBtn label={i.t("u.theme")} icon={<Palette size={18} />} />} items={THEMES.map((t) => ({ label: <>{i.t(`u.th_${t}`)}{t === theme && <Check size={15} className="ms-auto" aria-label={i.t("u.selected")} />}</>, icon: <Swatch t={t} />, onClick: () => set(t) }))} />;
}
export function ThemeChoice() {
  const i = useI18n(), [theme, set] = useTheme();
  return <fieldset><legend className="mb-2 font-semibold">{i.t("u.theme")}</legend><div className="grid grid-cols-2 gap-2">{THEMES.map((t) => <button key={t} type="button" aria-pressed={t === theme} onClick={() => set(t)} className={cn("flex min-h-12 items-center gap-2.5 rounded-md border border-line bg-panel px-3 font-semibold", t === theme && "border-brand bg-tint text-brand-ink")}><Swatch t={t} />{i.t(`u.th_${t}`)}</button>)}</div></fieldset>;
}
