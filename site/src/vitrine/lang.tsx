import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { homeCopy, type HomeLang } from "./copy";

const KEY = "tradyn-vitrine-lang";

function stored(): HomeLang {
  try {
    const value = localStorage.getItem(KEY);
    if (value === "en" || value === "pt") return value;
  } catch {
    /* modo privado */
  }
  return "en";
}

interface HomeLangValue {
  lang: HomeLang;
  setLang: (lang: HomeLang) => void;
  c: (typeof homeCopy)["en"];
}

const HomeLangContext = createContext<HomeLangValue | null>(null);

export function HomeLangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<HomeLang>(stored);
  const setLang = (next: HomeLang) => {
    setLangState(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* modo privado */
    }
  };
  const c = homeCopy[lang];
  useEffect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-BR" : "en";
    document.querySelector('meta[name="description"]')?.setAttribute("content", c.meta);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", c.meta);
    document.querySelector('meta[name="twitter:description"]')?.setAttribute("content", c.meta);
  }, [lang, c.meta]);
  return <HomeLangContext.Provider value={{ lang, setLang, c }}>{children}</HomeLangContext.Provider>;
}

export function useHomeLang(): HomeLangValue {
  const value = useContext(HomeLangContext);
  if (!value) throw new Error("useHomeLang outside provider");
  return value;
}
