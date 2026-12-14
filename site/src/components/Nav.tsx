import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import type { Lang } from "../copy";

const LINKS = [
  ["problem", "problem"],
  ["how", "how"],
  ["difference", "difference"],
  ["plans", "plans"],
  ["roadmap", "roadmap"],
  ["waitlist", "waitlist"],
] as const;

export function Nav() {
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <nav className="nav" aria-label="Tradyn">
      <a className="wordmark" href="#top">
        Tradyn
      </a>
      <div id="site-nav" className={open ? "nav-links open" : "nav-links"}>
        {LINKS.map(([key, href]) => (
          <a key={key} href={`#${href}`} onClick={() => setOpen(false)}>
            {t.nav[key]}
          </a>
        ))}
      </div>
      <div className="nav-tools">
        <div className="lang" role="group" aria-label={t.langLabel}>
          {(["en", "pt"] as const).map((code) => (
            <LangButton key={code} code={code} current={lang} onSelect={setLang} />
          ))}
        </div>
        <button
          className="menu-button"
          type="button"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t.close : t.menu}
        </button>
      </div>
    </nav>
  );
}

function LangButton({
  code,
  current,
  onSelect,
}: {
  code: Lang;
  current: Lang;
  onSelect: (lang: Lang) => void;
}) {
  const label = code === "en" ? "EN" : "PT";
  return (
    <button type="button" aria-pressed={current === code} onClick={() => onSelect(code)}>
      {label}
    </button>
  );
}
