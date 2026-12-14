import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { en } from "./i18n/en";
import { es } from "./i18n/es";
import { pt } from "./i18n/pt";
import type { Lang, Msg } from "./i18n/types";

const copy: Record<Lang, Msg> = { pt, es, en };

export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem("tradyn-lang");
    if (saved === "pt" || saved === "es" || saved === "en") return saved;
  } catch {
    /* modo privado */
  }
  const nav = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "en";
  if (nav.startsWith("pt")) return "pt";
  if (nav.startsWith("es")) return "es";
  return "en";
}

export function htmlLang(lang: Lang): string {
  return lang === "pt" ? "pt-BR" : lang;
}

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Msg;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang);
  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem("tradyn-lang", next);
    } catch {
      /* modo privado */
    }
  };
  return (
    <I18nContext.Provider value={{ lang, setLang, t: copy[lang] }}>{children}</I18nContext.Provider>
  );
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n outside provider");
  return value;
}

export function useDocumentMeta(): void {
  const { lang, t } = useI18n();
  useEffect(() => {
    document.documentElement.lang = htmlLang(lang);
    document.title = t.metaTitle;
    document.querySelector('meta[name="description"]')?.setAttribute("content", t.metaDescription);
  }, [lang, t.metaDescription, t.metaTitle]);
}
