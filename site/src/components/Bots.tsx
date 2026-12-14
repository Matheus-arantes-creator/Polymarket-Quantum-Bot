import { useState } from "react";
import { BOTS, type BotTier } from "../config/bots";
import { useI18n } from "../i18n";
import { BotGlyph } from "./Icons";

type Filter = "all" | BotTier;

// Paper ao vivo fica de fora: esta seção não chama /api/paper-status.php.
export function Bots() {
  const { t, lang } = useI18n();
  const [filter, setFilter] = useState<Filter>("all");
  const rows = BOTS.filter((bot) => filter === "all" || bot.tier === filter);
  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: t.bots.all },
    { id: "free", label: t.bots.free },
    { id: "pro", label: t.bots.pro },
  ];

  return (
    <section id="robos">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.bots.index}</span>
          <h2>{t.bots.title}</h2>
          <p className="lead">{t.bots.lead}</p>
        </div>
        <div className="filters" role="group">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              className={filter === item.id ? "ghost on" : "ghost"}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="bots">
          {rows.map((bot) => (
            <article className="bot" key={bot.id}>
              <div className="bot-top">
                <BotGlyph name={bot.icon} />
                <span className={bot.tier === "pro" ? "tier pro" : "tier"}>{bot.tier === "pro" ? t.bots.pro : t.bots.free}</span>
              </div>
              <h3>{bot.name[lang]}</h3>
              <p>{bot.oneLiner[lang]}</p>
              <p className="market">{bot.market[lang]}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
