import { useEffect, useRef, type ReactNode } from "react";
import { shown, useCatalog } from "../catalog";
import { useBuy } from "../components/BuyModal";
import { RuleDraw } from "../components/RuleDraw";
import { PriceChart, Spark } from "../live/widgets";
import { useLive, type CardMarket } from "../live/feed";
import { navigate } from "../router";
import { ROBOTS } from "./RobotsPage";
import { useHomeLang } from "../vitrine/lang";
import { displayTitle, formatPct, formatUsd, formatVolume } from "../vitrine/title";

const ICONS: Record<string, string> = {
  box: "M4 8l8-4 8 4-8 4-8-4zM4 8v8l8 4 8-4V8",
  wallet: "M4 7h16v12H4zM4 11h16M15 14h3",
  click: "M9 4l6 14-3-1-3 4-2-2 2-4-4-1 4-6z",
  plan: "M6 4h12v16H6zM9 8h6M9 12h6M9 16h3",
  power: "M12 3v8M7 6a7 7 0 1 0 10 0",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z",
};

function Mark({ name }: { name: string }) {
  return (
    <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.plan} />
    </svg>
  );
}

function Check() {
  return (
    <svg className="check" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12l5 5L19 7" />
    </svg>
  );
}

function Reveal({ id, band = false, children }: { id?: string; band?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.classList.add("show");
      return;
    }
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      el.classList.add("show");
      watcher.disconnect();
    }, { threshold: 0.12 });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);
  return (
    <section ref={ref} id={id} className={band ? "section reveal band" : "section reveal"}>
      <div className="wrap">{children}</div>
    </section>
  );
}

const GITHUB_REPO = "https://github.com/Matheus-arantes-creator/Polymarket-Quantum-Bot";
const githubOpen: boolean = false;
const githubHref = githubOpen ? GITHUB_REPO : "";

function elonOf(cards: CardMarket[]): CardMarket | null {
  const tweets = cards.filter((card) => /elon-musk/i.test(card.slug) && /tweet|post/i.test(`${card.slug} ${card.source}`));
  return (
    tweets.find((card) => /280-299/.test(`${card.slug} ${card.source}`))
    ?? tweets[0]
    ?? cards.find((card) => /elon-musk/i.test(card.slug))
    ?? null
  );
}

function leadOf(cards: CardMarket[], skip: string): CardMarket | null {
  const ranked = [...cards].sort((a, b) => b.volume - a.volume);
  return ranked.find((card) => card.slug !== skip) ?? ranked[0] ?? null;
}

export function Home() {
  const live = useLive();
  const catalog = useCatalog();
  const { openBuy } = useBuy();
  const { lang, c } = useHomeLang();
  const founder = catalog.fromApi && catalog.founderActive && catalog.slotsLeft > 0;
  const ratio = catalog.slotsTotal > 0 ? Math.max(0, Math.min(1, catalog.slotsLeft / catalog.slotsTotal)) : 0;
  const elon = elonOf(live.cards);
  const hero = elon ?? leadOf(live.cards, "");
  const focus = hero;
  const tape = [...live.cards].sort((a, b) => b.volume - a.volume).slice(0, 8);
  const chartLabels = {
    yesLabel: c.grok.yes,
    noLabel: c.grok.no,
    locale: lang === "pt" ? "pt-BR" : "en-US",
    weekLabel: c.grok.week,
    maxLabel: c.grok.all,
    fontFamily: '"JetBrains Mono", ui-monospace, monospace',
  };
  const sources = [
    focus ? { href: `https://polymarket.com/event/${focus.slug}`, label: c.grok.marketLink } : null,
    { href: "https://docs.grok.com/developers/tools/x-search", label: c.grok.docsLink },
  ].filter((item): item is { href: string; label: string } => item != null);

  return (
    <div className="vitrine">
      <section className="wrap v-hero">
        <div className="v-intro">
          <p className="v-kicker"><i className="pulse-dot" /> {c.hero.kicker}</p>
          <h1>{c.hero.title}</h1>
          <p className="lead">{c.hero.lead}</p>
          <ul className="v-marks">
            <li><strong>Grok</strong><span>{c.hero.grokLine}</span></li>
            <li><strong>X</strong><span>{elon ? c.hero.xLine : c.hero.xFallback}</span></li>
          </ul>
        </div>
        {hero ? (
          <div className="v-product">
            <div className="v-product-top">
              <span className="v-live"><i className="pulse-dot" /> {c.live}</span>
              <strong className="v-mono">{formatPct(hero.yes, lang)}</strong>
            </div>
            <p className="v-market-title">{displayTitle(hero, lang)}</p>
            <PriceChart market={hero} onlyYes {...chartLabels} />
          </div>
        ) : null}
        <div className="v-actions">
          <div className="benefits">
            <p><Mark name="box" /> {c.hero.b1}</p>
            <p><Mark name="wallet" /> {c.hero.b2}</p>
            <p><Mark name="click" /> {c.hero.b3}</p>
          </div>
          <p className="hero-actions">
            <a className="btn" href="#planos">{c.hero.plans}</a>
            <a className="ghost" href="#como">{c.hero.how}</a>
          </p>
        </div>
      </section>

      {tape.length > 0 ? (
        <Reveal id="mercados">
          <p className="v-rule">{c.nav.markets}</p>
          <h2>{c.nav.markets}</h2>
          <div className="tape">
            {tape.map((market) => {
              const pulse = live.flash[market.slug];
              return (
                <article className="mkt tape-card" key={market.slug}>
                  <a className="mkt-hit" href={`/mercado/${market.slug}`} onClick={(event) => { event.preventDefault(); navigate(`/mercado/${market.slug}`); }}>
                    <h3>{displayTitle(market, lang)}</h3>
                    <Spark token={market.tokenYes} />
                    <p className={pulse ? `tape-pct v-mono flash-${pulse}` : "tape-pct v-mono"}>{formatPct(market.yes, lang)}</p>
                    <p className="mkt-meta">{c.volume} {formatVolume(market.volume, lang)}</p>
                  </a>
                </article>
              );
            })}
          </div>
        </Reveal>
      ) : null}

      <Reveal id="grok" band>
        <p className="v-rule">Grok + X</p>
        <h2>{c.grok.title}</h2>
        <p className="lead">{c.grok.lead}</p>
        <div className="v-split">
          {focus ? (
            <div className="v-product">
              <div className="v-product-top">
                <span className="v-live"><i className="pulse-dot" /> {c.live}</span>
                <strong className="v-mono">{formatPct(focus.yes, lang)}</strong>
              </div>
              <p className="v-market-title">{displayTitle(focus, lang)}</p>
              <p className="muted">{elon ? c.grok.elonNote : c.grok.marketNote}</p>
              <PriceChart market={focus} {...chartLabels} />
              <p className="mkt-meta">{c.volume} {formatVolume(focus.volume, lang)}</p>
            </div>
          ) : null}
          <article className="v-brief">
            <h3>{c.grok.factsTitle}</h3>
            <ul>
              {c.grok.facts.map((item) => <li key={item}>{item}</li>)}
            </ul>
            <h3>{c.grok.sourcesTitle}</h3>
            <ul className="v-sources">
              {sources.map((item) => (
                <li key={item.href}>
                  <a href={item.href} target="_blank" rel="noreferrer">{item.label}</a>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </Reveal>

      <Reveal id="proximos">
        <div className="v-next">
          <p className="v-rule">X</p>
          <h2>{c.next.title}</h2>
          <p className="lead">{c.next.body}</p>
        </div>
      </Reveal>

      <Reveal id="open">
        <div className="v-open">
          <p className="v-rule">MIT</p>
          <h2>{c.open.title}</h2>
          <p className="lead">{c.open.body}</p>
          <p>{c.open.modules}</p>
          {githubHref ? (
            <a className="btn" href={githubHref}>{c.open.button}</a>
          ) : (
            <button className="btn" type="button">{c.open.button}</button>
          )}
        </div>
      </Reveal>

      <Reveal id="robos" band>
        <p className="v-rule">{c.nav.bots}</p>
        <h2>{c.robots.title}</h2>
        <p className="lead">{c.robots.lead}</p>
        <div className="robot-grid">
          {ROBOTS.map((robot) => (
            <article className="robot" key={robot.id}>
              <h3>{c.robots.names[robot.id] ?? robot.name}</h3>
              <p>{c.robots.lines[robot.id] ?? robot.line}</p>
              <div className="rule-art"><RuleDraw id={robot.id} labels={c.robots.draw[robot.id]} /></div>
            </article>
          ))}
        </div>
      </Reveal>

      <Reveal id="como">
        <p className="v-rule">{c.nav.how}</p>
        <h2>{c.how.title}</h2>
        <div className="steps">
          {c.how.steps.map((step, index) => (
            <article key={step.t}>
              <span className="step-no">{index + 1}</span>
              <Mark name={index === 0 ? "plan" : index === 1 ? "wallet" : "power"} />
              <h3>{step.t}</h3>
              <p>{step.d}</p>
            </article>
          ))}
        </div>
      </Reveal>

      <Reveal band>
        <h2>{c.wallet.title}</h2>
        <div className="grid-3 safe-grid">
          {c.wallet.items.map((item, index) => (
            <article className="story win" key={item.t}>
              <Mark name={index === 0 ? "wallet" : index === 1 ? "lock" : "click"} />
              <h3>{item.t}</h3>
              <p>{item.d}</p>
            </article>
          ))}
        </div>
      </Reveal>

      <Reveal id="planos">
        <p className="v-rule">{c.nav.plans}</p>
        <h2>{c.plans.title}</h2>
        {founder ? (
          <>
            <p className="seal seal-inline">{c.plans.founder.replace("{left}", String(catalog.slotsLeft)).replace("{total}", String(catalog.slotsTotal))}</p>
            <div className="slotbar" aria-hidden="true"><span style={{ width: `${ratio * 100}%` }} /></div>
          </>
        ) : null}
        <div className="grid-4 plan-board">
          {catalog.plans.map((plan) => {
            const price = shown(plan, catalog);
            const access = plan.days === 1 ? c.plans.oneAccess : c.plans.manyAccess.replace("{days}", String(plan.days));
            const name = plan.days === 1 ? (lang === "pt" ? "1 dia" : "1 day") : (lang === "pt" ? `${plan.days} dias` : `${plan.days} days`);
            return (
              <article className={plan.id === "90d" ? "plan plan-best" : "plan"} key={plan.id}>
                <h3>{name}</h3>
                {plan.id === "90d" ? <p className="tag">{c.plans.best}</p> : null}
                <p className="price v-mono">
                  {price.compareAt != null ? <s>{formatUsd(price.compareAt, lang)}</s> : null}
                  {formatUsd(price.amount, lang)}
                </p>
                <p className="per-day">{formatUsd(price.amount / plan.days, lang)} {c.plans.perDay}</p>
                <ul className="checks">
                  <li><Check /> {plan.id === "1d" ? c.plans.five : c.plans.ten}</li>
                  <li><Check /> {access}</li>
                  <li><Check /> {c.plans.noRenew}</li>
                </ul>
                <button className="btn" type="button" onClick={() => openBuy(plan.id)}>{c.plans.subscribe}</button>
              </article>
            );
          })}
        </div>
        {catalog.fromApi ? <p className="muted">{c.plans.noFee}</p> : null}
      </Reveal>

      <Reveal id="faq" band>
        <h2>{c.faq.title}</h2>
        <div className="faq">
          {c.faq.items.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
        <div className="final-cta">
          <h2>{c.cta.title}</h2>
          <p>{c.cta.body}</p>
          <a className="btn" href="#planos">{c.cta.button}</a>
        </div>
      </Reveal>
    </div>
  );
}
