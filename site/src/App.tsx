import { MotionConfig } from "motion/react";
import { CatalogProvider } from "./catalog";
import { AdminPage } from "./components/AdminPage";
import { Bots } from "./components/Bots";
import { BuyProvider } from "./components/BuyModal";
import { ClientPage } from "./components/ClientPage";
import { Faq } from "./components/Faq";
import { Footer } from "./components/Footer";
import { Hero } from "./components/Hero";
import { How } from "./components/How";
import { Markets } from "./components/Markets";
import { Nav } from "./components/Nav";
import { Plans } from "./components/Plans";
import { I18nProvider, useDocumentMeta, useI18n } from "./i18n";
import { usePath } from "./router";

export function App() {
  return (
    <I18nProvider>
      <MotionConfig reducedMotion="user">
        <CatalogProvider>
          <BuyProvider>
            <Shell />
          </BuyProvider>
        </CatalogProvider>
      </MotionConfig>
    </I18nProvider>
  );
}

function Shell() {
  useDocumentMeta();
  const { t } = useI18n();
  const path = usePath();
  if (path === "/admin") return <AdminPage />;
  if (path === "/cliente") return <ClientPage />;
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <Nav subscribe />
      <main id="main">
        <Hero />
        <Markets />
        <Bots />
        <How />
        <Plans />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
