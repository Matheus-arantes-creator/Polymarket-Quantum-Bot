import { motion } from "motion/react";
import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { useBuy } from "./BuyModal";

export function How() {
  const { t } = useI18n();
  const { openBuy } = useBuy();

  return (
    <section id="como">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.how.index}</span>
          <h2>{t.how.title}</h2>
          <p className="lead">{t.how.lead}</p>
        </div>
        <div className="steps">
          {t.how.steps.map((step, index) => (
            <motion.article
              className="step"
              key={step.title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: index * 0.08 }}
            >
              <b>0{index + 1}</b>
              <div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </motion.article>
          ))}
        </div>
        <div className="section-cta">
          {PRIVY_ENABLED ? (
            <button className="btn" type="button" onClick={() => openBuy("1d")}>
              {t.how.cta}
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
              {t.how.cta}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
