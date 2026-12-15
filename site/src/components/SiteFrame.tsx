import { useEffect, useState, type ReactNode } from "react";
import { useBuy } from "./BuyModal";
import { Logo } from "./Nav";
import { navigate, usePath } from "../router";
import { useLive } from "../live/feed";
import { useHomeLang } from "../vitrine/lang";
import { displayTitle, formatPct } from "../vitrine/title";

export const RISK =
  "Mercados de previsão têm risco de perda. Isto não é recomendação de investimento. Não há promessa de resultado. Você é responsável por cumprir as leis e os termos da Polymarket no seu país. A Polymarket restringe algumas jurisdições.";

function docTitle(path: string, markets: string, bots: string, plans: string, how: string, enter: string, terms: string, privacy: string, risk: string, missing: string): string {
  const name = path === "/"
    ? ""
    : path === "/mercados" || path.startsWith("/mercado/")
      ? markets
      : path === "/robos"
        ? bots
        : path === "/planos"
          ? plans
          : path === "/como-funciona"
            ? how
            : path === "/entrar"
              ? enter
              : path === "/termos"
                ? terms
                : path === "/privacidade"
                  ? privacy
                  : path === "/risco"
                    ? risk
                    : missing;
  return name ? `${name} · Odysseus Tradyn` : "Odysseus Tradyn";
}

export function SiteFrame({ children }: { title?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { openBuy } = useBuy();
  const path = usePath();
  const { lang, setLang, c } = useHomeLang();
  const live = useLive();
  const links = [
    ["/#mercados", c.nav.markets],
    ["/#grok", c.nav.grok],
    ["/#robos", c.nav.bots],
    ["/#planos", c.nav.plans],
    ["/#como", c.nav.how],
  ] as const;
  useEffect(() => {
    document.title = docTitle(
      path,
      c.nav.markets,
      c.nav.bots,
      c.nav.plans,
      c.nav.how,
      c.nav.enter,
      c.footer.terms,
      c.footer.privacy,
      c.footer.riskLink,
      c.notFound.title,
    );
  }, [path, c]);
  useEffect(() => {
    document.body.classList.toggle("nav-lock", open);
    return () => document.body.classList.remove("nav-lock");
  }, [open]);
  const go = (href: string) => {
    setOpen(false);
    navigate(href);
  };
  const tape = [...live.cards].sort((a, b) => b.volume - a.volume).slice(0, 12);
  const loop = tape.length > 0 ? [...tape, ...tape] : [];
  return (
    <>
      <a className="skip" href="#main">{c.skip}</a>
      <header className="topbar">
        <Logo />
        <nav className="nav-links" aria-label="principal">
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={(event) => { event.preventDefault(); go(href); }}>{label}</a>
          ))}
        </nav>
        <div className="nav-tools">
          <div className="lang-switch" role="group" aria-label={c.langLabel}>
            <button type="button" className={lang === "en" ? "on" : ""} aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
            <span aria-hidden="true">|</span>
            <button type="button" className={lang === "pt" ? "on" : ""} aria-pressed={lang === "pt"} onClick={() => setLang("pt")}>PT</button>
          </div>
          <button className="ghost" type="button" onClick={() => go("/entrar")}>{c.nav.enter}</button>
          <button className="btn" type="button" onClick={() => openBuy("7d")}>{c.nav.subscribe}</button>
          <button className="ghost menu-btn" type="button" aria-expanded={open} onClick={() => setOpen(true)}>{c.nav.menu}</button>
        </div>
      </header>
      {loop.length > 0 ? (
        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {loop.map((market, index) => (
              <span className="ticker-item" key={`${market.slug}-${index}`}>
                <span>{displayTitle(market, lang)}</span>
                <span className="tick-px">{formatPct(market.yes, lang)}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
      {open ? (
        <div className="drawer" role="dialog" aria-label={c.nav.menu}>
          <button className="ghost drawer-close" type="button" onClick={() => setOpen(false)}>{c.nav.close}</button>
          <div className="lang-switch" role="group" aria-label={c.langLabel}>
            <button type="button" className={lang === "en" ? "on" : ""} aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
            <span aria-hidden="true">|</span>
            <button type="button" className={lang === "pt" ? "on" : ""} aria-pressed={lang === "pt"} onClick={() => setLang("pt")}>PT</button>
          </div>
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={(event) => { event.preventDefault(); go(href); }}>{label}</a>
          ))}
          <a href="/#faq" onClick={(event) => { event.preventDefault(); go("/#faq"); }}>{c.nav.faq}</a>
          <button className="linkish" type="button" onClick={() => go("/entrar")}>{c.nav.enter}</button>
          <button className="btn" type="button" onClick={() => { setOpen(false); openBuy("7d"); }}>{c.nav.subscribe}</button>
        </div>
      ) : null}
      <main id="main">{children}</main>
      <footer className="site-footer">
        <div className="wrap foot-grid">
          <div>
            <Logo />
            <p><a href="https://odysseusia.com">{c.footer.brand}</a></p>
            <p><a href="mailto:tradyn@odysseusia.com">tradyn@odysseusia.com</a></p>
          </div>
          <div>
            {links.map(([href, label]) => (
              <a key={href} href={href} onClick={(event) => { event.preventDefault(); go(href); }}>{label}</a>
            ))}
            <a href="/#faq" onClick={(event) => { event.preventDefault(); go("/#faq"); }}>{c.nav.faq}</a>
            <a href="/entrar" onClick={(event) => { event.preventDefault(); go("/entrar"); }}>{c.nav.enter}</a>
          </div>
          <div>
            <a href="/termos" onClick={(event) => { event.preventDefault(); go("/termos"); }}>{c.footer.terms}</a>
            <a href="/privacidade" onClick={(event) => { event.preventDefault(); go("/privacidade"); }}>{c.footer.privacy}</a>
            <a href="/risco" onClick={(event) => { event.preventDefault(); go("/risco"); }}>{c.footer.riskLink}</a>
          </div>
        </div>
        <div className="wrap"><p className="risk">{c.risk}</p></div>
      </footer>
    </>
  );
}
