import { createContext, useContext, useState, type ReactNode } from "react";
import { copy, type Copy, type Lang } from "./copy";

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Copy;
}

const I18nContext = createContext<I18nValue | null>(null);

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem("tradyn-lang");
    if (saved === "en" || saved === "pt") return saved;
  } catch {
    /* private mode */
  }
  if (typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("pt")) {
    return "pt";
  }
  return "en";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang);
  return (
    <I18nContext.Provider value={{ lang, setLang, t: copy[lang] }}>{children}</I18nContext.Provider>
  );
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n outside provider");
  return value;
}
