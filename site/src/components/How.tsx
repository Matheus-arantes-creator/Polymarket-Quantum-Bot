import { useState, type KeyboardEvent } from "react";
import { useI18n } from "../i18n";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

export function How() {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const strategies = t.how.strategies;
  const current = strategies[active] ?? strategies[0];

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
      return;
    }
    event.preventDefault();
    const direction = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
    const next = (active + direction + strategies.length) % strategies.length;
    setActive(next);
    document.getElementById(`strategy-tab-${next}`)?.focus();
  }

  return (
    <section className="section section-alt" id="how" aria-labelledby="how-title">
      <div className="section-inner">
        <SectionHeading
          id="how-title"
          index={t.how.index}
          kicker={t.how.kicker}
          title={t.how.title}
          lead={t.how.lead}
        />
        <Reveal>
          <div className="strategy">
            <div role="tablist" aria-label={t.how.strategyLabel} aria-orientation="vertical" onKeyDown={onKeyDown}>
              {strategies.map((item, index) => (
                <button
                  key={item.name}
                  id={`strategy-tab-${index}`}
                  type="button"
                  role="tab"
                  aria-selected={index === active}
                  aria-controls="strategy-panel"
                  tabIndex={index === active ? 0 : -1}
                  onClick={() => setActive(index)}
                >
                  <span className="idx">0{index + 1}</span>
                  {item.name}
                </button>
              ))}
            </div>
            <div id="strategy-panel" role="tabpanel" aria-labelledby={`strategy-tab-${active}`}>
              <h3>{current.name}</h3>
              <p>{current.body}</p>
            </div>
          </div>
        </Reveal>
        <ul className="facts">
          {t.how.facts.map((fact) => (
            <li key={fact.label}>
              <h3>{fact.label}</h3>
              <p>{fact.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
