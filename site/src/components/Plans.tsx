import { motion } from "motion/react";
import { shown, useCatalog } from "../catalog";
import { fill, money } from "../format";
import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { useBuy } from "./BuyModal";

export function Plans() {
  const { t, lang } = useI18n();
  const catalog = useCatalog();
  const { openBuy } = useBuy();
  // Show founder counter only when data came from the API, founder is active, and slots remain
  const founderLive = catalog.fromApi && catalog.founderActive && catalog.slotsLeft > 0;

  return (
    <section id="planos">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.plans.index}</span>
          <h2>{t.plans.title}</h2>
          <p className="lead">{t.plans.lead}</p>
        </div>
        {founderLive ? (
          <p className="founder-note">
            {fill(t.plans.founderNote, { n: catalog.slotsTotal })}
            {" · "}
            {fill(t.plans.slots, { n: catalog.slotsLeft, total: catalog.slotsTotal })}
          </p>
        ) : null}
        <div className="plans">
          {catalog.plans.map((plan, index) => {
            const price = shown(plan, catalog);
            const label =
              plan.days === 1
                ? fill(t.plans.day, { n: plan.days })
                : fill(t.plans.days, { n: plan.days });
            const perDayAmt = (price.amount / plan.days).toFixed(2);
            return (
              <motion.article
                className="plan"
                key={plan.id}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.35, delay: index * 0.08 }}
              >
                {plan.badge === "promo" ? (
                  <span className="badge teal">{t.plans.promo}</span>
                ) : null}
                {plan.badge === "bestValue" ? (
                  <span className="badge">{t.plans.bestValue}</span>
                ) : null}
                <span className="badge plan-robots-badge">
                  {plan.id === "1d" ? t.plans.badge1d : t.plans.badgeFull}
                </span>
                <h3>{label}</h3>
                <p className="amount">
                  {price.compareAt != null ? (
                    <s>{money(price.compareAt, lang)}</s>
                  ) : null}
                  {money(price.amount, lang)}
                </p>
                {plan.days > 1 ? (
                  <p className="per-day">{fill(t.plans.perDay, { n: perDayAmt })}</p>
                ) : null}
                {price.founder && founderLive ? (
                  <p className="meta-line">
                    {fill(t.plans.founderNote, { n: catalog.slotsTotal })}
                  </p>
                ) : null}
                {PRIVY_ENABLED ? (
                  <button className="btn block" type="button" onClick={() => openBuy(plan.id)}>
                    {t.plans.buy}
                  </button>
                ) : (
                  <button className="btn block" type="button" disabled>
                    {t.plans.buy}
                  </button>
                )}
              </motion.article>
            );
          })}
        </div>
        <p className="meta-line">{t.plans.fee}</p>
        <p className="risk">{t.risk}</p>
        <div className="section-cta">
          {PRIVY_ENABLED ? (
            <button className="btn" type="button" onClick={() => openBuy("1d")}>
              {t.plans.cta}
            </button>
          ) : (
            <a
              className="btn"
              href="/#planos"
              onClick={(event) => {
                event.preventDefault();
                navigate("/#planos");
              }}
            >
              {t.plans.cta}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
