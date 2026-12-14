import { motion } from "motion/react";
import { useI18n } from "../i18n";
import { navigate } from "../router";

export function Security() {
  const { t } = useI18n();
  const POLICY_ID = import.meta.env.VITE_PRIVY_POLICY_ID as string | undefined;
  const policyConfigured = typeof POLICY_ID === "string" && POLICY_ID.length > 0;

  return (
    <section id="seguranca">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.security.index}</span>
          <h2>{t.security.title}</h2>
          <p className="lead">{t.security.lead}</p>
        </div>
        <ul className="security-list">
          {t.security.items.map((item, index) => (
            <motion.li
              key={index}
              initial={{ opacity: 0, x: -12 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: index * 0.08 }}
            >
              {item}
            </motion.li>
          ))}
        </ul>
        {!policyConfigured ? (
          <p className="meta-line">{t.security.policyNote}</p>
        ) : null}
        <div className="section-cta">
          <a
            className="btn"
            href="/#planos"
            onClick={(event) => {
              event.preventDefault();
              navigate("/#planos");
            }}
          >
            {t.security.cta}
          </a>
        </div>
      </div>
    </section>
  );
}
