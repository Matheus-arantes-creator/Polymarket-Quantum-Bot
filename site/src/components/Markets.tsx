import { useEffect, useState } from "react";
import { countdown, fill, liquidity, quote } from "../format";
import { useI18n } from "../i18n";
import { loadMarkets, type MarketLoad } from "../markets";

export function Markets() {
  const { t, lang } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  const [load, setLoad] = useState<MarketLoad | null>(null);

  useEffect(() => {
    let stop = false;
    const run = () => {
      loadMarkets(fetch).then((data) => {
        if (!stop) setLoad(data);
      });
    };
    run();
    const refresh = window.setInterval(run, 15000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      stop = true;
      window.clearInterval(refresh);
      window.clearInterval(tick);
    };
  }, []);

  const age = load ? Math.max(0, Math.floor((now - load.fetchedAt) / 1000)) : 0;

  return (
    <section id="mercados">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.markets.index}</span>
          <h2>{t.markets.title}</h2>
          <p className="lead">{t.markets.lead}</p>
        </div>
        {load?.source === "illustrative" ? (
          <p className="illustrative" role="status">
            {t.markets.illustrative}
          </p>
        ) : null}
        <p className="meta-line">{load ? fill(t.markets.updated, { n: age }) : t.markets.loading}</p>
        {load && load.markets.length === 0 ? <p>{t.markets.empty}</p> : null}
        <div className="cards">
          {load?.markets.map((market) => (
            <article className="card" key={market.slug}>
              <div className="asset">
                <h3>{market.asset}</h3>
                <span className="window">{t.markets.windows[market.window]}</span>
              </div>
              {load.source !== "illustrative" && market.title ? <p className="title-sub">{market.title}</p> : null}
              {load.source === "illustrative" ? <p className="title-sub">{t.markets.sample}</p> : null}
              <div className="prices">
                <div>
                  <small>{t.markets.up}</small>
                  {quote(market.up)}
                </div>
                <div>
                  <small>{t.markets.down}</small>
                  {quote(market.down)}
                </div>
              </div>
              <div className="facts">
                <span>
                  <small>{t.markets.bid}</small>
                  {quote(market.bestBid)}
                </span>
                <span>
                  <small>{t.markets.ask}</small>
                  {quote(market.bestAsk)}
                </span>
                <span>
                  <small>{t.markets.liquidity}</small>
                  {liquidity(market.liquidity, lang)}
                </span>
                <span>
                  <small>{t.markets.ends}</small>
                  {countdown(market.endDate, now)}
                </span>
              </div>
              {market.href ? (
                <p>
                  <a href={market.href} target="_blank" rel="noreferrer">
                    {t.markets.open}
                  </a>
                </p>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
