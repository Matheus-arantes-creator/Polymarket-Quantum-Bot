import { MotionConfig } from "motion/react";
import { CatalogProvider } from "./catalog";
import { Bots } from "./components/Bots";
import { BuyProvider } from "./components/BuyModal";
import { ClientPage } from "./components/ClientPage";
import { Comparison } from "./components/Comparison";
import { Faq } from "./components/Faq";
import { Footer } from "./components/Footer";
import { Hero } from "./components/Hero";
import { How } from "./components/How";
import { MarketTape } from "./components/MarketTape";
import { Markets } from "./components/Markets";
import { MobileBar } from "./components/MobileBar";
import { Nav } from "./components/Nav";
import { Pain } from "./components/Pain";
import { Plans } from "./components/Plans";
import { Security } from "./components/Security";
import { I18nProvider, useDocumentMeta, useI18n } from "./i18n";
import { MaybePrivyProvider } from "./privy";
import { usePath } from "./router";

export function App() {
  return (
    <I18nProvider>
      <MotionConfig reducedMotion="user">
        <MaybePrivyProvider>
          <CatalogProvider>
            <BuyProvider>
              <Shell />
            </BuyProvider>
          </CatalogProvider>
        </MaybePrivyProvider>
      </MotionConfig>
    </I18nProvider>
  );
}

function Shell() {
  useDocumentMeta();
  const { t } = useI18n();
  const path = usePath();
  if (path === "/admin") {
    return (
      <main className="page wrap" id="main">
        <p className="paper-seal">{t.paperSeal}</p>
        <h1>404</h1>
      </main>
    );
  }
  if (path === "/cliente") return <ClientPage />;
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <MarketTape />
      <Nav subscribe />
      <main id="main">
        <Hero />
        <Markets />
        <Pain />
        <Bots />
        <Comparison />
        <How />
        <Security />
        <Plans />
        <Faq />
      </main>
      <Footer />
      <MobileBar />
    </>
  );
}
