import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { loadMarkets, type LiveMarket, type MarketLoad } from "../markets";

let shared: { at: number; load: MarketLoad } | null = null;
let pending: Promise<MarketLoad> | null = null;

function sharedMarkets(): Promise<MarketLoad> {
  if (shared && Date.now() - shared.at < 12000) return Promise.resolve(shared.load);
  if (pending) return pending;
  pending = loadMarkets(fetch)
    .then((load) => {
      shared = { at: Date.now(), load };
      pending = null;
      return load;
    })
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}

function pick(botId: string, markets: LiveMarket[]): LiveMarket | undefined {
  if (botId === "dump_hedge") {
    return markets.find((item) => item.asset === "BTC" && item.window === "15m") ?? markets[0];
  }
  if (botId === "convergence") {
    return markets.find((item) => item.window === "5m") ?? markets[0];
  }
  if (botId === "market_making") {
    return markets.find((item) => item.volume != null) ?? markets[0];
  }
  return markets[0];
}

function pct(value: number | null): string {
  if (value == null) return "-";
  return `${Math.round(value * 100)}%`;
}

export function BotWatch({ botId }: { botId: string }) {
  const { t } = useI18n();
  const [market, setMarket] = useState<LiveMarket | null | undefined>(undefined);
  const [dir, setDir] = useState<"" | "up" | "down">("");
  const prev = useRef<number | null>(null);

  useEffect(() => {
    let stop = false;
    const run = () => {
      sharedMarkets().then((load) => {
        if (stop) return;
        const next = pick(botId, load.markets) ?? null;
        const price = next?.up ?? null;
        if (prev.current != null && price != null && price !== prev.current) {
          setDir(price > prev.current ? "up" : "down");
        }
        if (price != null) prev.current = price;
        setMarket(next);
      });
    };
    run();
    const timer = window.setInterval(run, 15000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [botId]);

  if (market === undefined) return <p className="skeleton watch-skel" />;
  if (!market) return <p className="empty-note">{t.markets.empty}</p>;

  const bid = market.bestBid == null ? "-" : pct(market.bestBid);
  const ask = market.bestAsk == null ? "-" : pct(market.bestAsk);

  return (
    <p className="watch-line">
      <span>{t.client.watching}</span> {market.title || market.asset}
      <strong className={dir ? `flash-${dir}` : ""}> {pct(market.up)}</strong>
      <span className="meta-line">
        {" "}
        {t.client.book} {bid} / {ask}
      </span>
    </p>
  );
}
