import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { hasKey, t as tr, type Key, type Lang } from "@easyswift/shared/i18n";
import { makeFormat, type Format } from "./format";

export type { Key, Lang };
export interface I18n extends Format { lang: Lang; rtl: boolean; sep: string; setLang: (l: Lang) => void; t: (k: Key, v?: Record<string, string | number>) => string; /** Label of a stored option such as a status. */ o: (v: string | number | null | undefined) => string; /** Arabic or English column of a row, with the other as a fallback. */ pick: (r: Record<string, unknown> | null | undefined, k: string) => string }
const Ctx = createContext<I18n | null>(null);
const stored = (): Lang => { const v = localStorage.getItem("es.lang"); return v === "en" || v === "ar" ? v : navigator.language.startsWith("en") ? "en" : "ar"; };
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(stored);
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = lang === "ar" ? "rtl" : "ltr"; document.title = tr(lang, "brand"); }, [lang]);
  const v = useMemo<I18n>(() => ({
    lang, rtl: lang === "ar", sep: lang === "ar" ? "، " : ", ", ...makeFormat(lang), setLang: (l) => { localStorage.setItem("es.lang", l); set(l); },
    t: (k, x) => tr(lang, k, x), o: (x) => (x == null || x === "" ? "—" : hasKey(`o.${x}`) ? tr(lang, `o.${x}` as Key) : String(x)),
    pick: (r, k) => String(r?.[`${k}_${lang}`] ?? r?.[`${k}_${lang === "ar" ? "en" : "ar"}`] ?? r?.[k] ?? "") || "—",
  }), [lang]);
  return <Ctx value={v}>{children}</Ctx>;
}
export const useI18n = () => useContext(Ctx)!;
