import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { Nav } from "./Nav";
import { PrivyClientInner } from "./PrivyClientInner";

export function ClientPage() {
  const { t } = useI18n();
  return (
    <>
      <Nav />
      <main className="page wrap" id="main">
        <h1 className="serif">{t.client.title}</h1>
        {PRIVY_ENABLED ? (
          <PrivyClientInner />
        ) : (
          <div>
            <p className="lead">{t.hero.missingPrivy}</p>
            <button className="ghost" type="button" onClick={() => navigate("/")}>
              {t.buy.close}
            </button>
          </div>
        )}
      </main>
    </>
  );
}
