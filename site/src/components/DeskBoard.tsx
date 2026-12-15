import { useEffect, useMemo, useRef } from "react";
import { ColorType, createChart, type IChartApi, type ISeriesApi } from "lightweight-charts";
import { BOTS, type BotCard } from "../config/bots";
import type { DeskLedger, DeskOrder, Point, RobotLedger } from "../desk/ledger";
import { cents, useLive } from "../live/feed";
import { marketWatchers } from "../pages/MarketsPage";
import { navigate } from "../router";
import { RuleDraw } from "./RuleDraw";

function moneyParts(value: number): { num: string; tone: "up" | "down" | "flat" } {
  const tone = value > 0 ? "up" : value < 0 ? "down" : "flat";
  return {
    num: value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    tone,
  };
}

function countText(value: number): string {
  return value.toLocaleString("pt-BR");
}

export function Sparkline({ points }: { points: Point[] }) {
  if (points.length < 2) return <span className="kpi-spark empty" aria-hidden="true" />;
  const first = points[0].v;
  const last = points[points.length - 1].v;
  const tone = last > first ? "up" : last < first ? "down" : "flat";
  const width = 88;
  const height = 32;
  const min = Math.min(...points.map((point) => point.v));
  const max = Math.max(...points.map((point) => point.v));
  const span = max - min || 1;
  const d = points.map((point, index) => {
    const x = (index / (points.length - 1)) * width;
    const y = height - ((point.v - min) / span) * (height - 6) - 3;
    return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
  const mid = height / 2;
  return (
    <svg className={`kpi-spark ${tone}`} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path className="track" d={`M0 ${mid} H${width}`} />
      <path d={d} />
    </svg>
  );
}

function KpiIcon({ kind }: { kind: "wallet" | "day" | "total" | "open" | "orders" | "bots" }) {
  const path = {
    wallet: "M4 7h16v12H4zM4 11h16M15 14h3",
    day: "M5 6h14v13H5zM8 4v4M16 4v4M5 10h14",
    total: "M4 16l5-6 4 3 7-8",
    open: "M5 8h14v10H5zM8 8V6h8v2",
    orders: "M6 5h12v14H6zM9 9h6M9 13h6M9 17h3",
    bots: "M8 8a2 2 0 1 0 0.01 0M16 8a2 2 0 1 0 0.01 0M12 16a2 2 0 1 0 0.01 0M9.5 9.5l1.8 5M14.5 9.5l-1.8 5",
  }[kind];
  return (
    <svg className="kpi-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function Delta({ value, mode }: { value: number | null; mode: "money" | "count" | "total" }) {
  if (value == null) return <span className="kpi-delta flat">sem leitura</span>;
  if (mode === "count") {
    return <span className={`kpi-delta ${value > 0 ? "up" : "flat"}`}>{value === 0 ? "0 hoje" : `${countText(value)} agora`}</span>;
  }
  const tone = value > 0 ? "up" : value < 0 ? "down" : "flat";
  const shown = value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = value > 0 ? "+" : "";
  return <span className={`kpi-delta ${tone}`}>{sign}{shown}{mode === "money" ? " hoje" : ""}</span>;
}

function Figure({ value, money }: { value: number | null; money?: boolean }) {
  if (value == null) return <p className="kpi-num flat">sem leitura</p>;
  if (!money) return <p className="kpi-num flat">{countText(value)}</p>;
  const parts = moneyParts(value);
  return (
    <p className={`kpi-num ${parts.tone}`}>
      {parts.num}
      <small> USDC</small>
    </p>
  );
}

export function ValueChart({ points, title }: { points: Point[]; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const tone = points.length >= 2 && points[points.length - 1].v < points[0].v
    ? "#E5604D"
    : points.length >= 2 && points[points.length - 1].v > points[0].v
      ? "#35C9C0"
      : "#C9A45C";

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight || 300,
      layout: {
        background: { type: ColorType.Solid, color: "#081727" },
        textColor: "rgba(244,235,221,0.72)",
        fontFamily: "Manrope, sans-serif",
      },
      grid: {
        vertLines: { color: "rgba(244,235,221,0.08)" },
        horzLines: { color: "rgba(244,235,221,0.08)" },
      },
      rightPriceScale: { borderColor: "rgba(201,164,92,0.35)" },
      localization: { locale: "pt-BR" },
      timeScale: {
        borderColor: "rgba(201,164,92,0.35)",
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: number) => new Date(time * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      },
      crosshair: {
        vertLine: { color: "#C9A45C", labelBackgroundColor: "#0B1F33" },
        horzLine: { color: "#C9A45C", labelBackgroundColor: "#0B1F33" },
      },
    });
    const series = chart.addLineSeries({
      color: tone,
      lineWidth: 2,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
      autoscaleInfoProvider: (original: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => {
        const base = original();
        if (!base?.priceRange) return base;
        const span = base.priceRange.maxValue - base.priceRange.minValue;
        if (span > 0.000001) return base;
        const mid = (base.priceRange.maxValue + base.priceRange.minValue) / 2;
        return { priceRange: { minValue: mid - 1, maxValue: mid + 1 } };
      },
    });
    chartRef.current = chart;
    seriesRef.current = series;
    const watch = new ResizeObserver(() => {
      chart.applyOptions({ width: el.clientWidth, height: el.clientHeight || 300 });
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [tone]);

  useEffect(() => {
    if (points.length < 2) return;
    seriesRef.current?.setData(points.map((point) => ({ time: point.t as never, value: point.v })));
    chartRef.current?.timeScale().fitContent();
  }, [points]);

  return (
    <div className="chart-card value-chart">
      <div className="chart-head">
        <div>
          <h2>{title}</h2>
          <p className="chart-legend">Hoje</p>
        </div>
      </div>
      <div ref={box} className="chart-box" />
    </div>
  );
}

function sideLabel(side: string): string {
  const key = side.trim().toLowerCase();
  if (key === "yes" || key === "sim" || key === "buy" || key === "compra") return "SIM";
  if (key === "no" || key === "nao" || key === "não" || key === "sell" || key === "venda") return "NÃO";
  return side;
}

function priceLabel(price: number): string {
  if (!Number.isFinite(price)) return "sem preço";
  if (price >= 0 && price <= 1) return cents(price);
  return price.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function whenLabel(at: string | null): string {
  if (!at) return "sem horário";
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "sem horário";
  return date.toLocaleString("pt-BR");
}

function botName(id: string | null): string {
  if (!id) return "sem robô";
  return BOTS.find((bot) => bot.id === id)?.name.pt ?? "sem robô";
}

export function OrderBlotter({ orders, empty }: { orders: DeskOrder[]; empty: string }) {
  if (orders.length === 0) {
    return <p className="desk-inline">{empty}</p>;
  }
  return (
    <div className="desk-orders">
      <div className="desk-order head">
        <span>Mercado</span><span>Lado</span><span>Preço</span><span>Horário</span><span>Robô</span><span>Ordem</span>
      </div>
      {orders.map((order, index) => (
        <div className="desk-order" key={`${order.market}-${order.side}-${index}`}>
          <span data-k="Mercado">{order.market}</span>
          <span data-k="Lado">{sideLabel(order.side)}</span>
          <span data-k="Preço">{priceLabel(order.price)}</span>
          <span data-k="Horário">{whenLabel(order.at)}</span>
          <span data-k="Robô">{botName(order.bot)}</span>
          <span data-k="Ordem">
            {order.href ? <a href={order.href} target="_blank" rel="noreferrer">Abrir na Polymarket</a> : "sem link"}
          </span>
        </div>
      ))}
    </div>
  );
}

function resultLabel(value: number | null): { text: string; tone: "up" | "down" | "flat" | "mute" } {
  if (value == null) return { text: "sem leitura", tone: "mute" };
  const parts = moneyParts(value);
  return { text: `${parts.num} USDC`, tone: parts.tone };
}

export function FirstSteps({
  plan,
  wallet,
  robotsOn,
  onRobos,
}: {
  plan: boolean;
  wallet: boolean;
  robotsOn: number;
  onRobos: () => void;
}) {
  const steps = [
    { title: "Escolher plano", done: plan, label: "Ver planos", go: () => navigate("/planos") },
    { title: "Conectar carteira", done: wallet, label: "", go: null },
    { title: "Ligar robôs", done: robotsOn > 0, label: "Ver robôs", go: onRobos },
  ];
  const done = steps.filter((step) => step.done).length;
  return (
    <article className="steps-card">
      <div className="steps-head">
        <h2>Primeiros passos</h2>
        <p className="steps-progress">{done} de 3</p>
      </div>
      <div className="steps-track" aria-hidden="true"><i style={{ width: `${(done / 3) * 100}%` }} /></div>
      <ol className="steps-list">
        {steps.map((step, index) => (
          <li key={step.title} className={step.done ? "done" : ""}>
            <span className="steps-n">{step.done ? "ok" : index + 1}</span>
            <span>{step.title}</span>
            {!step.done && step.go ? (
              <button className="ghost" type="button" onClick={step.go}>{step.label}</button>
            ) : null}
          </li>
        ))}
      </ol>
    </article>
  );
}

export function DeskHome({
  ledger,
  plan,
  accountReady,
  anyOn,
  hasBots,
  robotsOn,
  hasWallet,
  saving,
  onToggleAll,
  onOpenRobos,
  onOpenRobot,
  onRenew,
}: {
  ledger: DeskLedger;
  plan: { label: string; status: string; days: string | null } | null;
  accountReady: boolean;
  anyOn: boolean;
  hasBots: boolean;
  robotsOn: number | null;
  hasWallet: boolean;
  saving: boolean;
  onToggleAll: () => void;
  onOpenRobos: () => void;
  onOpenRobot: (id: string) => void;
  onRenew: (() => void) | null;
}) {
  const { cards } = useLive();
  const ranked = useMemo(() => {
    return [...ledger.robots].sort((a, b) => {
      const delta = (b.result ?? Number.NEGATIVE_INFINITY) - (a.result ?? Number.NEGATIVE_INFINITY);
      if (delta !== 0) return delta;
      return BOTS.findIndex((bot) => bot.id === a.id) - BOTS.findIndex((bot) => bot.id === b.id);
    });
  }, [ledger.robots]);
  const markets = cards.slice(0, 6);

  return (
    <section className="dash">
      <div className="desk-command">
        <article className="desk-slot">
          <h2>Plano</h2>
          {!accountReady ? <p>Lendo a conta.</p> : plan ? (
            <>
              <p className="desk-value">{plan.label}</p>
              <p>{plan.status}{plan.days ? ` · restam ${plan.days}` : ""}</p>
              {onRenew ? <button className="ghost" type="button" onClick={onRenew}>Renovar</button> : null}
            </>
          ) : (
            <>
              <p>Sem plano ativo.</p>
              <p>Escolha um plano para ligar os robôs.</p>
              <button className="btn" type="button" onClick={() => navigate("/planos")}>Ver planos</button>
            </>
          )}
          {accountReady && plan && hasBots && !anyOn ? (
            <button className="ghost" type="button" onClick={onOpenRobos}>Ver robôs</button>
          ) : null}
        </article>
        <article className="desk-slot desk-power-slot">
          <button className="btn block desk-power" type="button" disabled={saving} onClick={onToggleAll}>
            {anyOn ? "Desligar todos os robôs" : "Ligar todos os robôs"}
          </button>
        </article>
      </div>
      <div className={ledger.ready && !ledger.lived ? "kpi-row quiet" : "kpi-row"}>
        <Kpi label="Valor da carteira" icon="wallet" value={ledger.value} money delta={ledger.day} deltaMode="money" series={ledger.series} />
        <Kpi label="Resultado do dia" icon="day" value={ledger.day} money delta={ledger.day} deltaMode="money" series={flatSeries(ledger.series, ledger.day)} />
        <Kpi label="Resultado total" icon="total" value={ledger.total} money delta={ledger.total} deltaMode="total" series={flatSeries(ledger.series, ledger.total)} />
        <Kpi label="Posições abertas" icon="open" value={ledger.openPositions} delta={ledger.openPositions} deltaMode="count" series={flatSeries(ledger.series, ledger.openPositions)} />
        <Kpi label="Ordens hoje" icon="orders" value={ledger.ordersToday} delta={ledger.ordersToday} deltaMode="count" series={flatSeries(ledger.series, ledger.ordersToday)} />
        <Kpi label="Robôs ligados" icon="bots" value={robotsOn} delta={robotsOn} deltaMode="count" series={flatSeries(ledger.series, robotsOn)} />
      </div>
      {!accountReady ? <p className="desk-inline">Lendo a conta.</p> : !ledger.ready ? <p className="desk-inline">sem leitura</p> : !ledger.lived ? (
        <FirstSteps plan={Boolean(plan)} wallet={hasWallet} robotsOn={robotsOn ?? 0} onRobos={onOpenRobos} />
      ) : (
        <div className="dash-main">
          <div>
            {ledger.series.length >= 2 ? <ValueChart points={ledger.series} title="Valor da carteira" /> : null}
          </div>
          <article className="desk-slot rank-card">
            <h2>Robôs por resultado</h2>
            <ol className="rank-list">
              {ranked.map((row) => {
                const name = BOTS.find((bot) => bot.id === row.id)?.name.pt ?? row.id;
                const shown = resultLabel(row.result);
                return (
                  <li key={row.id}>
                    <button type="button" onClick={() => onOpenRobot(row.id)}>{name}</button>
                    <Sparkline points={row.series} />
                    <strong className={shown.tone}>{shown.text}</strong>
                  </li>
                );
              })}
            </ol>
          </article>
        </div>
      )}
      <div className="dash-lower">
        {ledger.lived ? (
          <article className="desk-slot">
            <h2>Últimas ordens</h2>
            <OrderBlotter orders={ledger.orders.slice(0, 8)} empty="Nenhuma ordem ainda." />
          </article>
        ) : null}
        <article className="desk-slot">
          <h2>Mercados</h2>
          <p className="desk-inline">
            {ledger.lived
              ? "Mercados à vista. A lista de robôs é a regra, não uma ordem já enviada."
              : "Estes são os mercados à vista."}
          </p>
          {markets.length === 0 ? <p className="desk-inline">Os mercados ainda não chegaram nesta leitura.</p> : (
            <div className="mkt-strip">
              {markets.map((card) => (
                <button key={card.slug} type="button" onClick={() => navigate(`/mercado/${card.slug}`)}>
                  <span>{card.title}</span>
                  <strong>SIM {cents(card.yes)}</strong>
                  <small>{marketWatchers(card).slice(0, 2).join(" · ")}</small>
                </button>
              ))}
            </div>
          )}
        </article>
      </div>
    </section>
  );
}

function flatSeries(base: Point[], value: number | null): Point[] {
  if (value == null || base.length < 2) return [];
  return base.map((point) => ({ t: point.t, v: value }));
}

function Kpi({
  label,
  icon,
  value,
  money,
  delta,
  deltaMode,
  series,
}: {
  label: string;
  icon: "wallet" | "day" | "total" | "open" | "orders" | "bots";
  value: number | null;
  money?: boolean;
  delta: number | null;
  deltaMode: "money" | "count" | "total";
  series: Point[];
}) {
  return (
    <article className="kpi-card">
      <div className="kpi-top">
        <KpiIcon kind={icon} />
        <p className="kpi-label">{label}</p>
      </div>
      <Figure value={value} money={money} />
      <div className="kpi-foot">
        <Delta value={delta} mode={deltaMode} />
        <Sparkline points={series} />
      </div>
    </article>
  );
}

export function RobotDetail({
  bot,
  row,
  status,
  orders,
  limitText,
  onBack,
}: {
  bot: BotCard;
  row: RobotLedger;
  status: string;
  orders: DeskOrder[];
  limitText: string;
  onBack: () => void;
}) {
  const result = resultLabel(row.result);
  const win = row.closed === 0 ? "—" : `${Math.round((row.wins / row.closed) * 100)}%`;
  const last = row.lastAt ? whenLabel(row.lastAt) : "—";
  return (
    <section className="dash">
      <div className="robot-head">
        <button className="ghost" type="button" onClick={onBack}>Voltar aos robôs</button>
        <h2>{bot.name.pt}</h2>
        <p className={`desk-status s-${statusKey(status)}`}>{status}</p>
        <p className="desk-limit">{limitText}</p>
      </div>
      <div className="robot-board">
        <div className="kpi-row robot-kpis">
          <article className="kpi-card"><p className="kpi-label">Ordens</p><p className="kpi-num flat">{countText(row.orders)}</p></article>
          <article className="kpi-card"><p className="kpi-label">Taxa de acerto</p><p className="kpi-num flat">{win}</p></article>
          <article className="kpi-card"><p className="kpi-label">Resultado</p><p className={`kpi-num ${result.tone}`}>{result.text}</p></article>
          <article className="kpi-card"><p className="kpi-label">Volume</p><p className="kpi-num flat">{row.volume.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<small> USDC</small></p></article>
          <article className="kpi-card"><p className="kpi-label">Posição aberta</p><p className="kpi-num flat">{row.open.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}</p></article>
          <article className="kpi-card"><p className="kpi-label">Última ação</p><p className="kpi-num flat kpi-time">{last}</p>{row.lastText ? <p className="desk-inline">{row.lastText}</p> : null}</article>
        </div>
        <article className="desk-slot rule-slot">
          <h2>A regra</h2>
          <div className="rule-art"><RuleDraw id={bot.id} /></div>
          <p>{bot.oneLiner.pt}</p>
        </article>
      </div>
      {row.series.length >= 2 ? <ValueChart points={row.series} title="Resultado acumulado" /> : null}
      {orders.length > 0 ? (
        <article className="desk-slot">
          <h2>Ordens deste robô</h2>
          <OrderBlotter orders={orders} empty="" />
        </article>
      ) : null}
    </section>
  );
}

function statusKey(status: string): string {
  if (status === "Operando") return "on";
  if (status === "Procurando") return "seek";
  if (status === "Pausado") return "pause";
  return "off";
}

export function RobotStats({ row }: { row: RobotLedger }) {
  const result = resultLabel(row.result);
  return (
    <div className="bot-face">
      <Sparkline points={row.series} />
      <div className="bot-stats">
        <span><small>Resultado</small><strong className={result.tone}>{result.text}</strong></span>
        <span><small>Ordens</small><strong>{countText(row.orders)}</strong></span>
        <span><small>Volume</small><strong>{row.volume.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</strong></span>
      </div>
    </div>
  );
}
