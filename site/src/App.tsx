import { MotionConfig } from "motion/react";
import { useEffect } from "react";
import { Difference } from "./components/Difference";
import { Footer } from "./components/Footer";
import { Hero } from "./components/Hero";
import { How } from "./components/How";
import { Nav } from "./components/Nav";
import { Plans } from "./components/Plans";
import { Problem } from "./components/Problem";
import { Roadmap } from "./components/Roadmap";
import { Ticker } from "./components/Ticker";
import { Waitlist } from "./components/Waitlist";
import { I18nProvider, useI18n } from "./i18n";

export function App() {
  return (
    <I18nProvider>
      <MotionConfig reducedMotion="user">
        <DocumentMeta />
        <Shell />
      </MotionConfig>
    </I18nProvider>
  );
}

function DocumentMeta() {
  const { lang, t } = useI18n();
  useEffect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-BR" : "en";
    document.title = t.title;
    try {
      localStorage.setItem("tradyn-lang", lang);
    } catch {
      /* ignore */
    }
  }, [lang, t.title]);
  return null;
}

function Shell() {
  const { t } = useI18n();
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <div className="topbar">
        <Nav />
        <Ticker />
      </div>
      <main id="main">
        <Hero />
        <Problem />
        <How />
        <Difference />
        <Plans />
        <Roadmap />
        <Waitlist />
      </main>
      <Footer />
    </>
  );
}
