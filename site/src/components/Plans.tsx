import { shown, useCatalog } from "../catalog";
import { fill, money } from "../format";
import { useI18n } from "../i18n";
import { useBuy } from "./BuyModal";

export function Plans() {
  const { t, lang } = useI18n();
  const catalog = useCatalog();
  const { openBuy } = useBuy();
  const founderLive = catalog.founderActive && catalog.slotsLeft > 0;

  return (
    <section id="planos">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.plans.index}</span>
          <h2>{t.plans.title}</h2>
          <p className="lead">{t.plans.lead}</p>
        </div>
        {founderLive ? (
          <p className="founder-note">{fill(t.plans.founderNote, { n: catalog.slotsTotal })}</p>
        ) : null}
        <p className="meta-line">{fill(t.plans.slots, { n: catalog.slotsLeft })}</p>
        <div className="plans">
          {catalog.plans.map((plan) => {
            const price = shown(plan, catalog);
            const label = plan.days === 1 ? fill(t.plans.day, { n: plan.days }) : fill(t.plans.days, { n: plan.days });
            return (
              <article className="plan" key={plan.id}>
                {plan.badge === "promo" ? <span className="badge teal">{t.plans.promo}</span> : null}
                {plan.badge === "bestValue" ? <span className="badge">{t.plans.bestValue}</span> : null}
                <h3>{label}</h3>
                <p className="amount">
                  {price.compareAt != null ? <s>{money(price.compareAt, lang)}</s> : null}
                  {money(price.amount, lang)}
                </p>
                <button className="btn block" type="button" onClick={() => openBuy(plan.id)}>
                  {t.plans.buy}
                </button>
              </article>
            );
          })}
        </div>
        <p className="meta-line">{t.plans.fee}</p>
        <p className="risk">{t.risk}</p>
      </div>
    </section>
  );
}
