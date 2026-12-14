import { useI18n } from "../i18n";
import { Logo } from "./Nav";

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer wrap">
      <Logo />
      <div className="footer-row">
        <a href="https://www.odysseusia.com">{t.footer.brand}</a>
        <a href="https://x.com/matheus_no_x">{t.footer.x}</a>
      </div>
      <p className="risk">{t.risk}</p>
    </footer>
  );
}
