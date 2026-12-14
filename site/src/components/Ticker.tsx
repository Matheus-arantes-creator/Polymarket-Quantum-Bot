import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "../i18n";

export function Ticker() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const items = reduce ? t.ticker : [...t.ticker, ...t.ticker];

  return (
    <div className="ticker" role="region" aria-label={t.tickerLabel}>
      <p className="sr-only">{t.tickerLabel}</p>
      {reduce ? (
        <ul className="ticker-static">
          {t.ticker.map((item) => (
            <li key={item.text} className={item.tone}>
              {item.text}
            </li>
          ))}
        </ul>
      ) : (
        <div className="ticker-viewport" aria-hidden="true">
          <motion.div
            className="ticker-track"
            animate={{ x: ["0%", "-50%"] }}
            transition={{ duration: 42, ease: "linear", repeat: Infinity }}
          >
            {items.map((item, index) => (
              <span className={`ticker-item ${item.tone}`} key={`${item.text}-${index}`}>
                {item.text}
              </span>
            ))}
          </motion.div>
        </div>
      )}
    </div>
  );
}
