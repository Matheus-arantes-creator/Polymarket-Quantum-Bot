import { useEffect, useRef, useState } from "react";
import { ColorType, createChart, type IChartApi, type ISeriesApi } from "lightweight-charts";
import { navigate } from "../router";
import { useHomeLang } from "../vitrine/lang";
import { displayTitle, formatEnds, formatVolume } from "../vitrine/title";
import {
  cents,
  loadHistory,
  readLines,
  useLive,
  type CardMarket,
} from "./feed";

export function Ticker() {
  const { cards } = useLive();
  const items = cards.filter((card) => card.volume > 0).slice(0, 12);
  if (items.length === 0) return null;
  const loop = [...items, ...items];
  return (
    <div className="ticker" aria-label="Mercados ao vivo">
      <div className="ticker-track">
        {loop.map((card, index) => (
          <button
            key={`${card.slug}-${index}`}
            type="button"
            className="ticker-item"
            onClick={() => navigate(`/mercado/${card.slug}`)}
          >
            <span>{card.title}</span>
            <span className="up">SIM {cents(card.yes)}</span>
            <span className="down">NÃO {cents(card.no)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function MarketCard({ market, large = false }: { market: CardMarket; large?: boolean }) {
  const { flash, at } = useLive();
  const { lang, c } = useHomeLang();
  const pulse = flash[market.slug];
  return (
    <article className={large ? "mkt mkt-large" : "mkt"}>
      <button type="button" className="mkt-hit" onClick={() => navigate(`/mercado/${market.slug}`)}>
        <div className="mkt-top">
          {market.image ? (
            <img src={market.image} alt="" width={44} height={44} loading="lazy" />
          ) : (
            <span className="mkt-fallback" aria-hidden="true" />
          )}
          <div>
            <h3>{displayTitle(market, lang)}</h3>
          </div>
        </div>
        <div className="yn">
          <span className={pulse === "up" ? "yes flash-up" : "yes"}>{c.grok.yes} {cents(market.yes)}</span>
          <span className={pulse === "down" ? "no flash-down" : "no"}>{c.grok.no} {cents(market.no)}</span>
        </div>
        <div className="bar" aria-hidden="true">
          <span style={{ width: `${Math.round(market.yes * 100)}%` }} />
        </div>
        <p className="mkt-meta">
          <span>{c.volume} {formatVolume(market.volume, lang)}</span>
          <span>{formatEnds(market.end, at || Date.now(), lang)}</span>
        </p>
      </button>
      {large ? null : <Spark token={market.tokenYes} />}
    </article>
  );
}

export function Spark({ token }: { token: string }) {
  const [pts, setPts] = useState<number[] | null>(null);
  useEffect(() => {
    let stop = false;
    void loadHistory(token, "1d").then((points) => {
      const values = points.map((point) => point.value);
      const next = values.length <= 64 ? values : sampleSeries(values, 64);
      if (!stop && next.length >= 2) setPts(next);
    });
    return () => {
      stop = true;
    };
  }, [token]);
  if (!pts || pts.length < 2) return null;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const line = pts
    .map((value, index) => {
      const x = (index / (pts.length - 1)) * 100;
      const y = 46 - ((value - min) / span) * 36;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  const area = `${line} L100 52 L0 52 Z`;
  return (
    <svg className="spark" viewBox="0 0 100 56" aria-hidden="true">
      <path className="spark-area" d={area} />
      <path d={line} />
    </svg>
  );
}

function sampleSeries(values: number[], count: number): number[] {
  const out: number[] = [];
  const last = values.length - 1;
  const step = last / (count - 1);
  for (let index = 0; index < count; index += 1) {
    out.push(values[Math.round(index * step)] ?? values[last]);
  }
  return out;
}

function chartPct(value: number, locale: string): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value * 100)}%`;
}

const RANGES = [
  ["1h", "1H"],
  ["6h", "6H"],
  ["1d", "1D"],
  ["1w", "1S"],
  ["1m", "1M"],
  ["max", "TUDO"],
] as const;

export function PriceChart({
  market,
  onlyYes = false,
  yesLabel = "SIM",
  noLabel = "NÃO",
  locale = "pt-BR",
  weekLabel = "1S",
  maxLabel = "TUDO",
  fontFamily = "Manrope, sans-serif",
}: {
  market: CardMarket;
  onlyYes?: boolean;
  yesLabel?: string;
  noLabel?: string;
  locale?: string;
  weekLabel?: string;
  maxLabel?: string;
  fontFamily?: string;
}) {
  const { flash } = useLive();
  const pulse = flash[market.slug];
  const box = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const yesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const noRef = useRef<ISeriesApi<"Line"> | null>(null);
  const [range, setRange] = useState<(typeof RANGES)[number][0]>("1d");
  const [hover, setHover] = useState("");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight || 280,
      layout: {
        background: { type: ColorType.Solid, color: "#081727" },
        textColor: "rgba(244,235,221,0.72)",
        fontFamily,
      },
      grid: {
        vertLines: { color: "rgba(244,235,221,0.08)" },
        horzLines: { color: "rgba(244,235,221,0.08)" },
      },
      rightPriceScale: { borderColor: "rgba(201,164,92,0.35)" },
      timeScale: { borderColor: "rgba(201,164,92,0.35)", timeVisible: range === "1h" || range === "6h" },
      crosshair: {
        vertLine: { color: "#C9A45C", labelBackgroundColor: "#0B1F33" },
        horzLine: { color: "#C9A45C", labelBackgroundColor: "#0B1F33" },
      },
    });
    const yes = chart.addLineSeries({ color: "#35C9C0", lineWidth: 2, title: yesLabel });
    const no = onlyYes ? null : chart.addLineSeries({ color: "#C9A45C", lineWidth: 2, title: noLabel });
    const mark = locale.startsWith("en") ? "." : ",";
    chart.subscribeCrosshairMove((param) => {
      const row = param.seriesData.get(yes);
      if (row && "value" in row) setHover(`${Number(row.value).toFixed(1).replace(".", mark)}%`);
      else setHover("");
    });
    chartRef.current = chart;
    yesRef.current = yes;
    noRef.current = no;
    const watch = new ResizeObserver(() => {
      chart.applyOptions({ width: el.clientWidth, height: el.clientHeight || 280 });
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [range, onlyYes, yesLabel, noLabel, locale, fontFamily]);

  useEffect(() => {
    let stop = false;
    void Promise.all([
      loadHistory(market.tokenYes, range),
      onlyYes ? Promise.resolve([]) : loadHistory(market.tokenNo, range),
    ]).then(([yes, no]) => {
      if (stop) return;
      if (yes.length >= 2) yesRef.current?.setData(yes.map((point) => ({ time: point.time as never, value: point.value })));
      if (no.length >= 2) noRef.current?.setData(no.map((point) => ({ time: point.time as never, value: point.value })));
      if (yes.length >= 2 || no.length >= 2) chartRef.current?.timeScale().fitContent();
    });
    return () => {
      stop = true;
    };
  }, [market.tokenYes, market.tokenNo, range, onlyYes, yesLabel, noLabel, locale, fontFamily]);

  return (
    <div className="chart-card">
      <div className="chart-head">
        <div>
          <p className={pulse ? `chart-now flash-${pulse}` : "chart-now"}>{chartPct(market.yes, locale)}{hover ? ` · ${hover}` : ""}</p>
          <p className="chart-legend"><i className="swatch sim" /> {yesLabel} {onlyYes ? null : <><i className="swatch nao" /> {noLabel}</>}</p>
        </div>
        <div className="ranges" role="tablist">
          {([
            ["1h", "1H"],
            ["6h", "6H"],
            ["1d", "1D"],
            ["1w", weekLabel],
            ["1m", "1M"],
            ["max", maxLabel],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className={range === id ? "on" : ""} onClick={() => setRange(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className="chart-box" />
    </div>
  );
}

export function ReadLog() {
  const { cards, at } = useLive();
  const lines = readLines(cards, at || Date.now());
  return (
    <div className="readlog" aria-live="polite">
      <p className="readlog-title">Leitura ao vivo dos mercados</p>
      {lines.length === 0 ? <p>Aguardando mercados com volume.</p> : lines.map((line) => <p key={line}>{line}</p>)}
    </div>
  );
}

export function LiveDot() {
  const { at, cards } = useLive();
  const clock = at ? new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <p className="livedot">
      <span>{cards.length > 0 ? "ao vivo" : "aguardando"}</span>
      {clock ? <span>atualizado {clock}</span> : null}
    </p>
  );
}
