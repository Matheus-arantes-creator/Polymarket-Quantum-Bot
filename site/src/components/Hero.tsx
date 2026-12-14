import { motion } from "motion/react";
import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { useBuy } from "./BuyModal";

export function Hero() {
  const { t } = useI18n();
  const { openBuy } = useBuy();

  function handleStart() {
    if (!PRIVY_ENABLED) return;
    openBuy("1d");
  }

  return (
    <section className="hero wrap">
      <div className="hero-content">
        <p className="kicker">{t.hero.kicker}</p>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          {t.hero.title}
        </motion.h1>
        <p className="lead">{t.hero.subtitle}</p>
        <div className="hero-actions">
          {PRIVY_ENABLED ? (
            <button className="btn" type="button" onClick={handleStart}>
              {t.hero.ctaStart}
            </button>
          ) : (
            <button className="btn" type="button" disabled title={t.hero.missingPrivy}>
              {t.hero.ctaStart}
            </button>
          )}
          <a
            className="btn gold"
            href="/#robos"
            onClick={(event) => {
              event.preventDefault();
              navigate("/#robos");
            }}
          >
            {t.hero.ctaBots}
          </a>
        </div>
        {!PRIVY_ENABLED ? (
          <p className="meta-line warn">{t.hero.missingPrivy}</p>
        ) : null}
      </div>
      <div className="hero-side">
        <motion.img
          className="mark"
          src="/brand/logo-simbolo.svg"
          alt=""
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, y: [0, -8, 0] }}
          transition={{
            opacity: { duration: 0.4 },
            y: { duration: 7, repeat: Infinity, ease: "easeInOut" },
          }}
        />
        <p className="paper-seal">{t.paperSeal}</p>
      </div>
    </section>
  );
}
