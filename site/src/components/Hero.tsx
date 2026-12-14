import { motion } from "motion/react";
import { useEffect, useState } from "react";
import type { EngineResult } from "../engine";
import { engineGet } from "../engine";
import { money } from "../format";
import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { useBuy } from "./BuyModal";

export function Hero() {
  const { t } = useI18n();
  const { openBuy } = useBuy();
  const [engine, setEngine] = useState<EngineResult | null>(null);

  useEffect(() => {
    engineGet(null).then(setEngine).catch(() => {
      setEngine({ ok: false, disconnected: true, attemptedAt: new Date().toISOString() });
    });
  }, []);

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
        <PnlBlock engine={engine} />
      </div>
    </section>
  );
}

function PnlBlock({ engine }: { engine: EngineResult | null }) {
  const { t, lang } = useI18n();

  if (engine === null) return null;

  if (!engine.ok) {
    return (
      <div className="pnl-block pnl-disconnected">
        <p>{t.hero.pnlDisconnected}</p>
        <p className="meta-line">{engine.attemptedAt}</p>
      </div>
    );
  }

  const { pnl, illustrative } = engine.data;

  return (
    <div className={`pnl-block${illustrative ? " pnl-illustrative" : ""}`}>
      {illustrative ? (
        <p className="illustrative-banner" aria-label={t.hero.pnlIllustrative}>
          {t.hero.pnlIllustrative}
        </p>
      ) : null}
      <p className="pnl-label">{t.hero.pnlLabel}</p>
      <div className="pnl-row">
        <span>{t.hero.pnlRealized}</span>
        <strong className={pnl.realized >= 0 ? "pos" : "neg"}>
          {money(pnl.realized, lang)}
        </strong>
      </div>
      <div className="pnl-row">
        <span>{t.hero.pnlOpen}</span>
        <strong className={pnl.open >= 0 ? "pos" : "neg"}>
          {money(pnl.open, lang)}
        </strong>
      </div>
      <p className="pnl-since">
        {t.hero.pnlSince}: {pnl.since.slice(0, 10)}
      </p>
      <p className="meta-line warn">{t.hero.pnlWarning}</p>
    </div>
  );
}
