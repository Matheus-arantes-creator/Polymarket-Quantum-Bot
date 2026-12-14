import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { useBuy } from "./BuyModal";

export function MobileBar() {
  const { t } = useI18n();
  const { openBuy } = useBuy();

  return (
    <div className="mobile-bar" aria-hidden="false">
      {PRIVY_ENABLED ? (
        <button className="btn block" type="button" onClick={() => openBuy("1d")}>
          {t.pain.cta}
        </button>
      ) : (
        <a className="btn block" href="/#planos">
          {t.pain.cta}
        </a>
      )}
    </div>
  );
}
