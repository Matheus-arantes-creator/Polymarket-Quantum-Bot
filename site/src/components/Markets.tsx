import { useEffect, useRef, useState } from "react";
import { countdown, fill, liquidity } from "../format";
import { useI18n } from "../i18n";
import { loadMarkets, type LiveMarket, type MarketLoad } from "../markets";

function pct(value: number | null): string {
  if (value == null) return "-";
  return `${Math.round(value * 100)}%`;
}

function Spark({ token }: { token: string }) {
  const [pts, setPts] = useState<number[] | null>(null);

  useEffect(() => {
    if (!token) {
      setPts([]);
      return;
    }
    let stop = false;
    const url = `https://clob.polymarket.com/prices-history?market=${encodeURIComponent(token)}&interval=1h&fidelity=1`;
    fetch(url)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { history?: { p?: number }[] } | null) => {
        if (stop) return;
        const vals = (data?.history ?? [])
          .map((row) => Number(row.p))
          .filter((value) => Number.isFinite(value))
          .slice(-36);
        setPts(vals);
      })
      .catch(() => {
        if (!stop) setPts([]);
      });
    return () => {
      stop = true;
    };
  }, [token]);

  if (pts === null) return <div className="spark skeleton" />;
  if (pts.length < 2) return <div className="spark" />;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const d = pts
    .map((value, index) => {
      const x = (index / (pts.length - 1)) * 100;
      const y = 24 - ((value - min) / span) * 22;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const rising = pts[pts.length - 1] >= pts[0];
  return (
    <svg className={rising ? "spark up" : "spark down"} viewBox="0 0 100 28" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function Price({ market }: { market: LiveMarket }) {
  const prev = useRef<number | null>(null);
  const [dir, setDir] = useState<"" | "up" | "down">("");
  useEffect(() => {
    if (market.up == null) return;
    if (prev.current != null && market.up !== prev.current) {
      setDir(market.up > prev.current ? "up" : "down");
    }
    prev.current = market.up;
  }, [market.up]);
  return <strong className={dir ? `flash-${dir}` : ""}>{pct(market.up)}</strong>;
}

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
        {!load ? (
          <div className="cards">
            {[0, 1, 2].map((item) => (
              <article className="card skeleton" key={item} />
            ))}
          </div>
        ) : null}
        {load && load.markets.length === 0 ? <p className="empty-note">{t.markets.empty}</p> : null}
        <div className="cards">
          {load?.markets.map((market, index) => {
            const yes = market.up == null ? 50 : Math.round(market.up * 100);
            return (
            <article className="card" key={market.slug}>
              <div className="asset">
                <h3>{market.asset}</h3>
                <span className="window">{t.markets.windows[market.window]}</span>
                <Price market={market} />
              </div>
              {load.source !== "illustrative" && market.title ? <p className="title-sub">{market.title}</p> : null}
              {load.source === "illustrative" ? <p className="title-sub">{t.markets.sample}</p> : null}
              <div className="yn" aria-hidden="true">
                <i style={{ width: `${yes}%` }} />
              </div>
              <div className="prices">
                <div>
                  <small>{t.markets.yes}</small>
                  {pct(market.up)}
                </div>
                <div>
                  <small>{t.markets.no}</small>
                  {pct(market.down)}
                </div>
              </div>
              <Spark token={index < 9 ? market.yesToken : ""} />
              <div className="facts">
                <span>
                  <small>{t.markets.bid}</small>
                  {pct(market.bestBid)}
                </span>
                <span>
                  <small>{t.markets.ask}</small>
                  {pct(market.bestAsk)}
                </span>
                <span>
                  <small>{t.markets.volume}</small>
                  {liquidity(market.volume, lang)}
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
            );
          })}
        </div>
      </div>
    </section>
  );
}
