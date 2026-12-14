import { motion } from "motion/react";
import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { useBuy } from "./BuyModal";

export function Pain() {
  const { t } = useI18n();
  const { openBuy } = useBuy();

  return (
    <section id="dores">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.pain.index}</span>
          <h2>{t.pain.title}</h2>
          <p className="lead">{t.pain.lead}</p>
        </div>
        <div className="pain-grid">
          {t.pain.items.map((item, index) => (
            <motion.article
              className="pain-card"
              key={item.title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: index * 0.1 }}
            >
              <span className="pain-num">0{index + 1}</span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </motion.article>
          ))}
        </div>
        <p className="pain-answer">{t.pain.answer}</p>
        <div className="section-cta">
          {PRIVY_ENABLED ? (
            <button className="btn" type="button" onClick={() => openBuy("1d")}>
              {t.pain.cta}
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
              {t.pain.cta}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
