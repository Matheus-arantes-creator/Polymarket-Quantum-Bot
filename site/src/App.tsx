import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { CatalogProvider } from "./catalog";
import { BuyProvider } from "./components/BuyModal";
import { ClientPage } from "./components/ClientPage";
import { SiteFrame } from "./components/SiteFrame";
import { useDocumentMeta } from "./i18n";
import { I18nProvider } from "./i18n";
import { LiveProvider } from "./live/feed";
import { Home } from "./pages/Home";
import { HomeLangProvider } from "./vitrine/lang";
import { MarketsRoute } from "./pages/MarketsPage";
import { PlansPage } from "./pages/PlansPage";
import { RobotsPage } from "./pages/RobotsPage";
import { EnterPage, HowPage, LegalPage, NotFound } from "./pages/SimplePages";
import { MaybePrivyProvider } from "./privy";
import { usePath } from "./router";

export function App() {
  return (
    <I18nProvider>
      <MotionConfig reducedMotion="user">
        <MaybePrivyProvider>
          <CatalogProvider>
            <BuyProvider>
              <LiveProvider>
                <Shell />
              </LiveProvider>
            </BuyProvider>
          </CatalogProvider>
        </MaybePrivyProvider>
      </MotionConfig>
    </I18nProvider>
  );
}

function Shell() {
  useDocumentMeta();
  const path = usePath();
  if (path === "/cliente") return <ClientPage />;
  return (
    <HomeLangProvider>
      <PublicSite />
    </HomeLangProvider>
  );
}

function PublicSite() {
  const path = usePath();
  const page = route(path);
  return <SiteFrame title={page.title}>{page.node}</SiteFrame>;
}

function route(path: string): { title: string; node: ReactNode } {
  if (path === "/") return { title: "Início", node: <Home /> };
  if (path === "/mercados" || path.startsWith("/mercado/")) return { title: "Mercados", node: <MarketsRoute /> };
  if (path === "/robos") return { title: "Robôs", node: <RobotsPage /> };
  if (path === "/planos") return { title: "Planos", node: <PlansPage /> };
  if (path === "/como-funciona") return { title: "Como funciona", node: <HowPage /> };
  if (path === "/entrar") return { title: "Entrar", node: <EnterPage /> };
  if (path === "/termos") return { title: "Termos", node: <LegalPage kind="termos" /> };
  if (path === "/privacidade") return { title: "Privacidade", node: <LegalPage kind="privacidade" /> };
  if (path === "/risco") return { title: "Risco", node: <LegalPage kind="risco" /> };
  return { title: "Página não encontrada", node: <NotFound /> };
}
