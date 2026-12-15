import { useMemo, useState, type ReactNode } from "react";
import { BOTS } from "../config/bots";
import type { DeskLedger } from "../desk/ledger";
import { DEFAULT_PRESET, PROFILE_LIMITS, type DeskPreset } from "../desk/profiles";
import type { BotSettings, EngineResult } from "../engine";
import { money } from "../format";
import { useI18n } from "../i18n";
import { cents, useLive, type CardMarket } from "../live/feed";
import { PriceChart } from "../live/widgets";
import { marketWatchers } from "../pages/MarketsPage";
import { navigate } from "../router";
import { DeskHome, FirstSteps, OrderBlotter, RobotDetail, RobotStats, ValueChart } from "./DeskBoard";

export type DeskView = "visao" | "robos" | "operacoes" | "mercados" | "config";

export interface DeskPlan {
  label: string;
  status: string;
  days: string | null;
}

const PLAN_LABEL: Record<string, string> = {
  "1d": "1 dia",
  "7d": "7 dias",
  "30d": "30 dias",
  "90d": "90 dias",
};

export function planLabel(planId: string | null | undefined): string | null {
  if (!planId) return null;
  return PLAN_LABEL[planId] ?? null;
}

export function liveBots(engine: EngineResult | null): BotSettings[] | null {
  if (!engine?.ok || engine.data.illustrative || engine.data.mode !== "real") return null;
  return engine.data.bots;
}

function botStatus(botId: string, settings: BotSettings | undefined, engine: EngineResult | null): string {
  if (engine == null) return "Lendo";
  const bots = liveBots(engine);
  if (!bots || !settings) return "Sem leitura";
  if (!settings.enabled) return "Pausado";
  const open = engine?.ok ? engine.data.pnl?.by_bot?.find((row) => row.id === botId) : undefined;
  const positioned = engine?.ok
    ? (engine.data.positions ?? []).some((row) => (row as { bot?: string }).bot === botId)
    : false;
  if ((open && open.open !== 0) || positioned) return "Operando";
  return "Procurando";
}

function sharedPreset(bots: BotSettings[] | null): DeskPreset | "misto" | null {
  if (!bots || bots.length === 0) return null;
  const first = bots[0].preset;
  return bots.every((bot) => bot.preset === first) ? first : "misto";
}

function sharedLimit(bots: BotSettings[] | null, field: "stop_daily" | "max_order" | "max_position"): number | null {
  if (!bots || bots.length === 0) return null;
  const first = bots[0][field];
  return bots.every((bot) => bot[field] === first) ? first : null;
}

export function ClientDesk({
  view,
  plan,
  rank,
  engine,
  policyReady,
  notice,
  reconnecting,
  walletShort,
  saving,
  onLogout,
  onOpenRobos,
  onToggleAll,
  onToggleBot,
  onPreset,
  onSaveLimits,
  onRevoke,
  onRenew,
  accountReady,
  auth,
  ledger,
  robotId,
  onOpenRobot,
  onCloseRobot,
}: {
  view: DeskView;
  plan: DeskPlan | null;
  rank: "1d" | "full" | null;
  engine: EngineResult | null;
  policyReady: boolean;
  notice: string;
  reconnecting: boolean;
  walletShort: string | null;
  saving: boolean;
  onLogout: (() => void) | null;
  onOpenRobos: () => void;
  onToggleAll: () => void;
  onToggleBot: (id: string, enabled: boolean) => void;
  onPreset: (preset: DeskPreset) => void;
  onSaveLimits: (limits: { stop_daily: number; max_order: number; max_position: number }) => void;
  onRevoke: () => void;
  onRenew: (() => void) | null;
  accountReady?: boolean;
  auth: ReactNode;
  ledger: DeskLedger;
  robotId: string | null;
  onOpenRobot: (id: string) => void;
  onCloseRobot: () => void;
}) {
  const bots = liveBots(engine);
  const anyOn = bots?.some((bot) => bot.enabled) ?? false;
  const robotsOn = engine == null ? null : bots ? bots.filter((bot) => bot.enabled).length : 0;

  return (
    <div className="desk">
      <DeskBar walletShort={walletShort} plan={plan} reconnecting={reconnecting} onLogout={onLogout} />
      {notice ? <p className="desk-note" role="status">{notice}</p> : null}
      {view === "visao" ? (
        <DeskHome
          ledger={ledger}
          plan={plan}
          accountReady={accountReady !== false}
          anyOn={anyOn}
          hasBots={Boolean(bots && bots.length > 0)}
          robotsOn={robotsOn}
          hasWallet={Boolean(walletShort)}
          saving={saving}
          onToggleAll={onToggleAll}
          onOpenRobos={onOpenRobos}
          onOpenRobot={onOpenRobot}
          onRenew={onRenew}
        />
      ) : null}
      {view === "robos" ? (
        <Robos
          rank={rank}
          engine={engine}
          bots={bots}
          ledger={ledger}
          robotId={robotId}
          saving={saving}
          onToggleBot={onToggleBot}
          onOpenRobot={onOpenRobot}
          onCloseRobot={onCloseRobot}
          onPlans={() => navigate("/planos")}
        />
      ) : null}
      {view === "operacoes" ? (
        <Operacoes
          ledger={ledger}
          plan={plan}
          hasWallet={Boolean(walletShort)}
          robotsOn={robotsOn ?? 0}
          onOpenRobos={onOpenRobos}
        />
      ) : null}
      {view === "mercados" ? <DeskMarkets /> : null}
      {view === "config" ? (
        <Config
          bots={bots}
          saving={saving}
          policyReady={policyReady}
          onPreset={onPreset}
          onSaveLimits={onSaveLimits}
          onRevoke={onRevoke}
          auth={auth}
        />
      ) : null}
    </div>
  );
}

function orderCap(settings: BotSettings | undefined, lang: "pt" | "en" | "es"): string {
  const preset = settings?.preset === "conservador" || settings?.preset === "arrojado" ? settings.preset : DEFAULT_PRESET;
  const value = settings?.max_order ?? PROFILE_LIMITS[preset].max_order;
  return `Limite ${money(value, lang)}`;
}

function Robos({
  rank,
  engine,
  bots,
  ledger,
  robotId,
  saving,
  onToggleBot,
  onOpenRobot,
  onCloseRobot,
  onPlans,
}: {
  rank: "1d" | "full" | null;
  engine: EngineResult | null;
  bots: BotSettings[] | null;
  ledger: DeskLedger;
  robotId: string | null;
  saving: boolean;
  onToggleBot: (id: string, enabled: boolean) => void;
  onOpenRobot: (id: string) => void;
  onCloseRobot: () => void;
  onPlans: () => void;
}) {
  const { lang } = useI18n();
  const focus = BOTS.find((bot) => bot.id === robotId) ?? null;
  if (focus) {
    const unlocked = rank === "full" || (rank === "1d" && focus.minPlan === "1d");
    const settings = bots?.find((row) => row.id === focus.id);
    const row = ledger.robots.find((item) => item.id === focus.id);
    if (!row) return null;
    return (
      <section>
        <RobotDetail
          bot={focus}
          row={row}
          status={unlocked ? botStatus(focus.id, settings, engine) : "Fora do plano"}
          orders={ledger.orders.filter((order) => order.bot === focus.id)}
          limitText={orderCap(settings, lang)}
          onBack={onCloseRobot}
        />
      </section>
    );
  }
  return (
    <section>
      {!rank ? (
        <div className="desk-plan-line">
          <p>Estes robôs esperam um plano ativo.</p>
          <button className="btn" type="button" onClick={onPlans}>Ver planos</button>
        </div>
      ) : null}
      <div className="desk-robots">
        {BOTS.map((bot) => {
          const unlocked = rank === "full" || (rank === "1d" && bot.minPlan === "1d");
          const settings = bots?.find((row) => row.id === bot.id);
          const on = Boolean(settings?.enabled);
          const status = unlocked ? botStatus(bot.id, settings, engine) : "Fora do plano";
          const row = ledger.robots.find((item) => item.id === bot.id);
          return (
            <article className="desk-bot" key={bot.id}>
              <button className="desk-name" type="button" onClick={() => onOpenRobot(bot.id)}>
                {bot.name[lang] ?? bot.name.pt}
              </button>
              {row ? <RobotStats row={row} /> : null}
              <button
                className={on ? "desk-key on" : "desk-key"}
                type="button"
                aria-pressed={on}
                disabled={saving}
                onClick={() => onToggleBot(bot.id, !on)}
              >
                <i aria-hidden="true" />
                <span>{on ? "Ligado" : "Desligado"}</span>
              </button>
              <p className={`desk-status s-${statusKey(status)}`}>{status}</p>
              <p className="desk-limit">{orderCap(settings, lang)}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function statusKey(status: string): string {
  if (status === "Operando") return "on";
  if (status === "Procurando") return "seek";
  if (status === "Pausado") return "pause";
  return "off";
}

function Operacoes({
  ledger,
  plan,
  hasWallet,
  robotsOn,
  onOpenRobos,
}: {
  ledger: DeskLedger;
  plan: DeskPlan | null;
  hasWallet: boolean;
  robotsOn: number;
  onOpenRobos: () => void;
}) {
  return (
    <section className="desk-stack">
      {!ledger.ready ? <p className="desk-inline">sem leitura</p> : !ledger.lived ? (
        <FirstSteps plan={Boolean(plan)} wallet={hasWallet} robotsOn={robotsOn} onRobos={onOpenRobos} />
      ) : (
        <>
          {ledger.series.length >= 2 ? <ValueChart points={ledger.series} title="Valor da carteira" /> : null}
          {ledger.orders.length > 0 ? (
            <>
              <h2>Ordens</h2>
              <OrderBlotter orders={ledger.orders} empty="" />
            </>
          ) : null}
        </>
      )}
    </section>
  );
}

function DeskMarkets() {
  const { cards } = useLive();
  const [slug, setSlug] = useState<string | null>(null);
  const market = useMemo(
    () => cards.find((card) => card.slug === slug) ?? cards[0] ?? null,
    [cards, slug],
  );
  return (
    <section>
      {!market ? (
        <div className="desk-empty">
          <EmptyMark />
          <p>Os mercados ainda não chegaram nesta leitura.</p>
        </div>
      ) : (
        <div className="desk-market">
          <div className="desk-market-list" role="listbox" aria-label="Mercados">
            {cards.slice(0, 12).map((card) => (
              <button
                key={card.slug}
                type="button"
                className={card.slug === market.slug ? "ghost on" : "ghost"}
                onClick={() => setSlug(card.slug)}
              >
                <span>{card.title}</span>
                <strong>SIM {cents(card.yes)}</strong>
              </button>
            ))}
          </div>
          <div>
            <h2>{market.title}</h2>
            <p className="chart-now">SIM {cents(market.yes)} · NÃO {cents(market.no)}</p>
            <PriceChart market={market} />
            <Book market={market} />
            <h2>Robôs que podem atuar aqui</h2>
            <p className="muted">Pela regra de cada robô. Não é uma ordem já enviada.</p>
            <ul className="desk-watch">
              {marketWatchers(market).map((name) => <li key={name}>{name}</li>)}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function Book({ market }: { market: CardMarket }) {
  if (market.bid == null && market.ask == null) {
    return (
      <div className="desk-empty">
        <p>O livro público não veio nesta leitura.</p>
      </div>
    );
  }
  return (
    <div className="desk-book" aria-label="Livro de ofertas">
      <div className="desk-book-row bid">
        <span>Melhor compra</span>
        <strong>{market.bid == null ? "sem oferta" : cents(market.bid)}</strong>
      </div>
      <div className="desk-book-row ask">
        <span>Melhor venda</span>
        <strong>{market.ask == null ? "sem oferta" : cents(market.ask)}</strong>
      </div>
    </div>
  );
}

function Config({
  bots,
  saving,
  policyReady,
  onPreset,
  onSaveLimits,
  onRevoke,
  auth,
}: {
  bots: BotSettings[] | null;
  saving: boolean;
  policyReady: boolean;
  onPreset: (preset: DeskPreset) => void;
  onSaveLimits: (limits: { stop_daily: number; max_order: number; max_position: number }) => void;
  onRevoke: () => void;
  auth: ReactNode;
}) {
  const [picked, setPicked] = useState<DeskPreset | null>(null);
  const [askRevoke, setAskRevoke] = useState(false);
  const fromEngine = sharedPreset(bots);
  const mixed = picked == null && fromEngine === "misto";
  const preset: DeskPreset = picked
    ?? (fromEngine === "conservador" || fromEngine === "moderado" || fromEngine === "arrojado" ? fromEngine : DEFAULT_PRESET);
  const defaults = PROFILE_LIMITS[preset];
  const stop = picked == null ? (sharedLimit(bots, "stop_daily") ?? defaults.stop_daily) : defaults.stop_daily;
  const order = picked == null ? (sharedLimit(bots, "max_order") ?? defaults.max_order) : defaults.max_order;
  const position = picked == null ? (sharedLimit(bots, "max_position") ?? defaults.max_position) : defaults.max_position;
  function choose(next: DeskPreset) {
    setPicked(next);
    onPreset(next);
  }
  return (
    <section className="desk-stack">
      <h2>Perfil</h2>
      <div className="desk-profiles">
        <button className={!mixed && preset === "conservador" ? "ghost on" : "ghost"} type="button" aria-pressed={!mixed && preset === "conservador"} disabled={saving} onClick={() => choose("conservador")}>Cuidadoso</button>
        <button className={!mixed && preset === "moderado" ? "ghost on" : "ghost"} type="button" aria-pressed={!mixed && preset === "moderado"} disabled={saving} onClick={() => choose("moderado")}>Equilibrado</button>
        <button className={!mixed && preset === "arrojado" ? "ghost on" : "ghost"} type="button" aria-pressed={!mixed && preset === "arrojado"} disabled={saving} onClick={() => choose("arrojado")}>Arrojado</button>
      </div>
      {mixed ? <p className="muted">Os robôs estão com perfis diferentes.</p> : null}
      <h2>Limites</h2>
      <LimitsForm
        key={`${preset}-${stop}-${order}-${position}`}
        stop={stop}
        order={order}
        position={position}
        saving={saving}
        onSave={onSaveLimits}
      />
      <h2>Autorização</h2>
      {policyReady ? auth : null}
      <button className="ghost" type="button" onClick={() => setAskRevoke(true)}>Revogar autorização</button>
      {askRevoke ? (
        <div className="desk-confirm" role="dialog" aria-modal="true" aria-label="Revogar autorização">
          <p>Revogar a autorização da carteira?</p>
          <button className="btn" type="button" onClick={() => { setAskRevoke(false); onRevoke(); }}>Revogar</button>
          <button className="ghost" type="button" onClick={() => setAskRevoke(false)}>Manter</button>
        </div>
      ) : null}
      <p className="muted">Suporte: tradyn@odysseusia.com</p>
    </section>
  );
}

function readLimit(text: string): number {
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) return Number.NaN;
  return Number(trimmed);
}

function LimitsForm({
  stop,
  order,
  position,
  saving,
  onSave,
}: {
  stop: number;
  order: number;
  position: number;
  saving: boolean;
  onSave: (limits: { stop_daily: number; max_order: number; max_position: number }) => void;
}) {
  const { lang } = useI18n();
  const [stopText, setStopText] = useState(String(stop));
  const [orderText, setOrderText] = useState(String(order));
  const [positionText, setPositionText] = useState(String(position));
  const shown = `Stop diário ${money(stop, lang)}. Por ordem ${money(order, lang)}. Por posição ${money(position, lang)}.`;
  return (
    <form
      className="desk-limits"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          stop_daily: readLimit(stopText),
          max_order: readLimit(orderText),
          max_position: readLimit(positionText),
        });
      }}
    >
      <p>{shown}</p>
      <label>
        Stop diário
        <input inputMode="decimal" aria-label="Stop diário" value={stopText} onChange={(event) => setStopText(event.target.value)} disabled={saving} />
      </label>
      <label>
        Máximo por ordem
        <input inputMode="decimal" aria-label="Máximo por ordem" value={orderText} onChange={(event) => setOrderText(event.target.value)} disabled={saving} />
      </label>
      <label>
        Máximo por posição
        <input inputMode="decimal" aria-label="Máximo por posição" value={positionText} onChange={(event) => setPositionText(event.target.value)} disabled={saving} />
      </label>
      <button className="btn" type="submit" disabled={saving}>Gravar limites</button>
    </form>
  );
}

function planChip(plan: DeskPlan | null): string {
  if (!plan) return "Sem plano";
  if (!plan.days) return plan.label;
  if (plan.days === "encerrado") return `${plan.label} · encerrado`;
  return `${plan.label} · restam ${plan.days}`;
}

function DeskBar({
  walletShort,
  plan,
  reconnecting,
  onLogout,
}: {
  walletShort: string | null;
  plan: DeskPlan | null;
  reconnecting: boolean;
  onLogout: (() => void) | null;
}) {
  return (
    <header className="desk-bar">
      <span className="desk-wallet">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="6" width="18" height="13" rx="2" />
          <path d="M3 10h18" />
          <circle cx="16.5" cy="14.5" r="1.1" />
        </svg>
        <span>{walletShort ?? "Conectar carteira"}</span>
      </span>
      <span className="desk-plan-chip">{planChip(plan)}</span>
      {reconnecting ? <span className="desk-reconnect">Reconectando...</span> : null}
      {onLogout ? <button className="ghost" type="button" onClick={onLogout}>Sair</button> : null}
    </header>
  );
}

function EmptyMark() {
  return (
    <svg className="desk-mark" viewBox="0 0 72 72" aria-hidden="true">
      <circle cx="36" cy="36" r="22" />
      <path d="M36 22 v16 l10 6" />
    </svg>
  );
}
