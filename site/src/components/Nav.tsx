import { useState } from "react";
import type { Lang } from "../i18n/types";
import { useI18n } from "../i18n";
import { navigate } from "../router";

const LANGS: Lang[] = ["pt", "es", "en"];

export function Logo() {
  return (
    <a
      className="brand"
      href="/"
      onClick={(event) => {
        event.preventDefault();
        navigate("/");
      }}
    >
      <img src="/brand/logo-simbolo.svg" alt="" width={42} height={42} />
      <span className="brand-name">
        <span className="brand-ody">ODYSSEUS</span>
        <span className="brand-tr">TRADYN</span>
      </span>
    </a>
  );
}

export function Nav({ subscribe }: { subscribe?: boolean }) {
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const go = (href: string) => {
    setOpen(false);
    navigate(href);
  };
  const links = [
    ["/#mercados", t.nav.markets],
    ["/#robos", t.nav.bots],
    ["/#planos", t.nav.plans],
    ["/#como", t.nav.how],
    ["/#faq", t.nav.faq],
    ["/cliente", t.nav.client],
  ] as const;

  return (
    <header className="nav">
      <Logo />
      <nav className="nav-links" aria-label="principal">
        {links.map(([href, label]) => (
          <a
            key={href}
            href={href}
            onClick={(event) => {
              event.preventDefault();
              go(href);
            }}
          >
            {label}
          </a>
        ))}
      </nav>
      <div className="nav-tools">
        <span className="paper-seal">{t.paperSeal}</span>
        <div className="langs" role="group" aria-label="idioma">
          {LANGS.map((code) => (
            <button key={code} type="button" className={code === lang ? "on" : ""} onClick={() => setLang(code)}>
              {code.toUpperCase()}
            </button>
          ))}
        </div>
        {subscribe ? (
          <a
            className="btn"
            href="/#planos"
            onClick={(event) => {
              event.preventDefault();
              go("/#planos");
            }}
          >
            {t.nav.subscribe}
          </a>
        ) : null}
        <button
          className="menu-btn"
          type="button"
          aria-expanded={open}
          aria-label={open ? t.nav.close : t.nav.menu}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "x" : "☰"}
        </button>
      </div>
      <div className={open ? "drawer open" : "drawer"}>
        {links.map(([href, label]) => (
          <a
            key={href}
            href={href}
            onClick={(event) => {
              event.preventDefault();
              go(href);
            }}
          >
            {label}
          </a>
        ))}
        {subscribe ? (
          <button className="btn" type="button" onClick={() => go("/#planos")}>
            {t.nav.subscribe}
          </button>
        ) : null}
      </div>
    </header>
  );
}
