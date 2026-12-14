import { motion } from "motion/react";
import { useI18n } from "../i18n";
import { navigate } from "../router";

export function Hero() {
  const { t } = useI18n();
  return (
    <section className="hero wrap">
      <div>
        <p className="kicker">{t.hero.kicker}</p>
        <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          {t.hero.title}
        </motion.h1>
        <p className="lead">{t.hero.subtitle}</p>
        <p className="seal">
          <i />
          {t.hero.seal}
        </p>
        <div className="hero-actions">
          <a
            className="btn"
            href="/#planos"
            onClick={(event) => {
              event.preventDefault();
              navigate("/#planos");
            }}
          >
            {t.hero.plans}
          </a>
          <a
            className="btn gold"
            href="/#robos"
            onClick={(event) => {
              event.preventDefault();
              navigate("/#robos");
            }}
          >
            {t.hero.bots}
          </a>
        </div>
      </div>
      <motion.img
        className="mark"
        src="/brand/logo-simbolo.svg"
        alt=""
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, y: [0, -8, 0] }}
        transition={{ opacity: { duration: 0.4 }, y: { duration: 7, repeat: Infinity, ease: "easeInOut" } }}
      />
    </section>
  );
}
