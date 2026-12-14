import { GITHUB, ODYSSEUS, X } from "../links";
import { useI18n } from "../i18n";
import { ExternalLink } from "./ExternalLink";

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer">
      <div className="section-inner footer-grid">
        <ul>
          <li>{t.footer.advice}</li>
          <li>{t.footer.profit}</li>
          <li>{t.footer.geo}</li>
        </ul>
        <p className="credit">
          {t.footer.by}{" "}
          <ExternalLink href={ODYSSEUS}>{t.footer.brand}</ExternalLink>
        </p>
        <p className="footer-links">
          <ExternalLink href={GITHUB}>GitHub</ExternalLink>
          <ExternalLink href={X}>@matheus_no_x</ExternalLink>
        </p>
      </div>
    </footer>
  );
}
