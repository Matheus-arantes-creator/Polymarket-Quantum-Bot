import { motion } from "motion/react";
import { BOTS } from "../config/bots";
import { useI18n } from "../i18n";
import { navigate } from "../router";
import { BotGlyph } from "./Icons";

export function Bots() {
  const { t, lang } = useI18n();

  return (
    <section id="robos">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.bots.index}</span>
          <h2>{t.bots.title}</h2>
          <p className="lead">{t.bots.lead}</p>
        </div>
        <div className="bots">
          {BOTS.map((bot, index) => (
            <motion.article
              className="bot"
              key={bot.id}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: (index % 5) * 0.07 }}
            >
              <div className="bot-top">
                <BotGlyph name={bot.icon} />
                <span className={bot.minPlan === "1d" ? "badge teal" : "badge"}>
                  {bot.minPlan === "1d" ? t.bots.badge1d : t.bots.badgeFull}
                </span>
              </div>
              <h3>{bot.name[lang]}</h3>
              <p>{bot.oneLiner[lang]}</p>
              <p className="market">{bot.market[lang]}</p>
            </motion.article>
          ))}
        </div>
        <div className="section-cta">
          <a
            className="btn"
            href="/#planos"
            onClick={(event) => {
              event.preventDefault();
              navigate("/#planos");
            }}
          >
            {t.bots.cta}
          </a>
        </div>
      </div>
    </section>
  );
}
