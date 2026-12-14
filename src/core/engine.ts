import { env } from '../config/env.js';
import { runtime } from '../config/runtime.js';
import { childLogger } from '../utils/logger.js';
import { id, sleep } from '../utils/math.js';
import type { OrderIntent, Signal } from '../types/index.js';
import { MarketScanner } from './market-scanner.js';
import { StateManager } from './state.js';
import { OrderExecutor } from './executor.js';
import { RiskManager } from './risk.js';
import { PositionManager } from './position-manager.js';
import { TelegramNotifier } from './telegram.js';
import { SignalGenerator } from '../ai/signal-generator.js';
import { SelfOptimizer } from '../ai/self-optimizer.js';
import { ProbabilityEstimator } from '../ai/grok/probability-estimator.js';
import { GrokGuard } from '../ai/grok/guard.js';
import { TradeExplainer, type TradeExplanationInput } from '../ai/grok/trade-explainer.js';
import { Geoblock } from './geoblock.js';
import { isShortHorizon } from './short-horizon.js';
import { buildStrategies, type BaseStrategy } from '../strategies/index.js';

const log = childLogger('engine');

/**
 * Dual-loop engine:
 * - HOT loop (default 50ms): strategies on cached markets + WS books → orders
 * - Gamma refresh is cached inside scanner (GAMMA_REFRESH_MS)
 * 8s polling is dead for second-by-second Polymarket microstructure.
 */
export class TradingEngine {
  readonly state: StateManager;
  readonly scanner: MarketScanner;
  readonly risk: RiskManager;
  readonly executor: OrderExecutor;
  readonly positions: PositionManager;
  readonly telegram: TelegramNotifier;
  readonly signalGen: SignalGenerator;
  readonly grokShadow: ProbabilityEstimator;
  readonly grokGuard: GrokGuard;
  readonly geoblock: Geoblock;
  readonly explainer: TradeExplainer;
  strategies: BaseStrategy[] = [];
  optimizer: SelfOptimizer | null = null;

  private running = false;
  private loopPromise: Promise<void> | null = null;
  /** Hot loop interval — default 50ms, not 8s */
  private tickMs = env.TICK_MS;
  public lastTickMs = 0;
  public lastTickUs = 0;
  public lastSignals = 0;
  public lastExecuted = 0;
  public lastTickAt = 0;
  public lastError: string | null = null;
  public ticks = 0;
  private lastMarkAt = 0;
  private lastTelegramBurst = 0;
  private wakeResolve: (() => void) | null = null;
  private tickInFlight = false;
  public wsKicks = 0;

  constructor(
    grokShadow?: ProbabilityEstimator,
    grokGuard?: GrokGuard,
    geoblock?: Geoblock,
    explainer?: TradeExplainer,
  ) {
    this.state = new StateManager();
    this.scanner = new MarketScanner();
    this.risk = new RiskManager();
    this.executor = new OrderExecutor(this.state, this.scanner);
    this.positions = new PositionManager(this.state, this.scanner);
    this.telegram = new TelegramNotifier(this.state, this.risk);
    this.signalGen = new SignalGenerator();
    this.grokShadow = grokShadow ?? ProbabilityEstimator.fromEnv();
    this.grokGuard = grokGuard ?? GrokGuard.fromEnv(this.grokShadow);
    this.geoblock = geoblock ?? Geoblock.fromEnv();
    this.explainer = explainer ?? TradeExplainer.fromEnv(this.grokShadow);
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    this.geoblock.start();
    await this.geoblock.whenReady();

    await this.executor.init();
    this.signalGen.start();
    this.scanner.startWs();
    this.scanner.onBookKick = () => this.kickFromWs();
    this.strategies = buildStrategies(this.scanner, this.state, this.signalGen);
    this.optimizer = new SelfOptimizer(this.state, this.strategies);
    this.optimizer.start();
    this.telegram.setStrategies(this.strategies);
    this.telegram.setOptimizer(this.optimizer);
    await this.telegram.start();

    // Prime Gamma + REST books once so first hot ticks aren't empty
    try {
      const markets = await this.scanner.scanActive(env.MARKET_LIMIT);
      await this.scanner.hydrateBooks(markets, env.HOT_BOOK_MARKETS);
    } catch (e) {
      log.warn({ err: String(e) }, 'prime scan failed — will retry in hot loop');
    }

    await this.telegram.notify(
      `⚡ Quantum HOT loop ${this.tickMs}ms\nDRY_RUN=${env.DRY_RUN} LIVE_ARMED=${env.LIVE_ARMED}\nWS books + Gamma cache ${env.GAMMA_REFRESH_MS}ms`,
    );

    this.loopPromise = this.loop();
    log.info({ tickMs: this.tickMs, gammaRefreshMs: env.GAMMA_REFRESH_MS }, 'Engine HOT started');
  }

  async stop(): Promise<void> {
    this.running = false;
    this.geoblock.stop();
    this.signalGen.stop();
    this.scanner.stopWs();
    this.optimizer?.stop();
    if (this.loopPromise) {
      await Promise.race([this.loopPromise, sleep(3000)]);
    }
    this.state.close();
    log.info('Engine stopped');
  }

  /** Immediate re-evaluate when CLOB WS book moves (event-driven, not only timer). */
  kickFromWs(): void {
    this.wsKicks += 1;
    const r = this.wakeResolve;
    this.wakeResolve = null;
    r?.();
  }

  private waitNext(ms: number): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.wakeResolve = null;
        clearTimeout(timer);
        resolve();
      };
      this.wakeResolve = finish;
      const timer = setTimeout(finish, ms);
    });
  }

  private async loop(): Promise<void> {
    while (this.running) {
      const loopStart = performance.now();
      if (this.tickInFlight) {
        await this.waitNext(this.tickMs);
        continue;
      }
      this.tickInFlight = true;
      try {
        await this.tick();
        this.lastError = null;
      } catch (e) {
        this.lastError = String(e);
        log.error({ err: this.lastError }, 'tick failed');
        this.state.addAlert('error', `Tick failed: ${this.lastError}`);
        if (Date.now() - this.lastTelegramBurst > 15_000) {
          this.lastTelegramBurst = Date.now();
          await this.telegram.notify(`⚠️ Tick error: ${this.lastError.slice(0, 400)}`);
        }
      } finally {
        this.tickInFlight = false;
      }
      const elapsed = performance.now() - loopStart;
      const wait = Math.max(0, this.tickMs - elapsed);
      // Timer OR WS kick — whichever first
      if (wait > 0) await this.waitNext(wait);
    }
  }

  async tick(): Promise<void> {
    const t0 = performance.now();
    this.ticks += 1;
    this.lastTickAt = Date.now();

    if (this.risk.isKilled()) {
      if (this.ticks % 100 === 0) log.warn('Kill switch active — skip trading');
      return;
    }

    // Cached Gamma + WS books; REST only for stale tokens
    const markets = await this.scanner.marketsHot(env.MARKET_LIMIT);
    await this.scanner.hydrateBooks(markets, env.HOT_BOOK_MARKETS);

    const allSignals: Signal[] = [];
    // parallel strategy eval
    const results = await Promise.all(
      this.strategies.map(async (strat) => {
        if (!strat.getConfig().enabled) return [] as Signal[];
        try {
          return await strat.evaluate(markets);
        } catch (e) {
          log.warn({ strategy: strat.id, err: String(e) }, 'strategy evaluate failed');
          return [] as Signal[];
        }
      }),
    );
    for (const sigs of results) allSignals.push(...sigs);

    allSignals.sort((a, b) => b.edge * b.confidence - a.edge * a.confidence);

    let executed = 0;
    const maxSig = env.MAX_SIGNALS_PER_TICK;
    for (const signal of allSignals.slice(0, maxSig)) {
      const strat = this.strategies.find((s) => s.id === signal.strategyId);
      if (!strat) continue;
      const st = strat.getState();
      const cfg = strat.getConfig();
      const depth = this.scanner.depthUsd(
        signal.tokenId,
        signal.side === 'BUY' ? 'BUY' : 'SELL',
      );

      const decision = this.risk.evaluate(signal, st, cfg, depth);
      if (!decision.allowed) continue;

      const sizeUsd = decision.adjustedSizeUsd ?? signal.sizeUsd;
      const sizeShares = signal.price > 0 ? sizeUsd / signal.price : signal.sizeShares;

      const intent: OrderIntent = {
        ...signal,
        sizeUsd,
        sizeShares,
        clientOrderId: id('ord'),
      };

      let liveIntent = intent;
      if (!this.geoblock.allowsNewOrders()) {
        const held = this.sharesHeld(intent.strategyId, intent.tokenId);
        if (intent.side !== 'SELL' || held <= 0) {
          log.info(
            { marketId: intent.marketId, side: intent.side, reason: this.geoblock.reason() },
            'geoblock: ordem nova bloqueada',
          );
          continue;
        }
        const closeShares = Math.min(intent.sizeShares, held);
        const closeUsd = intent.price > 0 ? closeShares * intent.price : intent.sizeUsd;
        liveIntent = { ...intent, sizeShares: closeShares, sizeUsd: closeUsd };
      }
      let grokFacts: Pick<TradeExplanationInput, 'reason' | 'botProbability' | 'grokProbability'> | null =
        null;
      if (this.grokGuard.applies()) {
        try {
          const market = markets.find((item) => item.id === liveIntent.marketId);
          if (market && isShortHorizon(market)) {
            log.info(
              { marketId: market.id, slug: market.slug },
              'grok fora do ciclo de decisao de 5, 15 e 60 min',
            );
          } else if (market) {
            const decision = await this.grokGuard.review(liveIntent, market);
            grokFacts = {
              reason: decision.reason,
              botProbability: decision.botProbability,
              grokProbability: decision.grokProbability,
            };
            if (decision.action === 'veto' || decision.sizeUsd <= 0) {
              this.explainer.note(explanationInput(liveIntent, market.question, 'vetoed', grokFacts));
              continue;
            }
            const capped = Math.min(liveIntent.sizeUsd, decision.sizeUsd);
            liveIntent = {
              ...liveIntent,
              sizeUsd: capped,
              sizeShares: liveIntent.price > 0 ? capped / liveIntent.price : liveIntent.sizeShares,
              edge: decision.edge < liveIntent.edge ? decision.edge : liveIntent.edge,
            };
          }
        } catch (err) {
          log.warn({ err: String(err), marketId: liveIntent.marketId }, 'grok guard failed, order unchanged');
        }
      }

      const fill = await this.executor.execute(liveIntent);
      if (fill) {
        const question = markets.find((item) => item.id === liveIntent.marketId)?.question ?? '';
        this.explainer.note(
          explanationInput(liveIntent, question, 'sent', {
            reason: grokFacts?.reason ?? liveIntent.reason,
            botProbability: grokFacts?.botProbability ?? null,
            grokProbability: grokFacts?.grokProbability ?? null,
          }),
        );
        const token = markets
          .flatMap((m) => m.tokens.map((t) => ({ m, t })))
          .find((x) => x.t.tokenId === fill.tokenId);
        this.positions.applyFill(fill, token?.t.outcome ?? 'YES');
        this.state.applyFillToState(fill, st);
        this.risk.maybeCompound(st);
        this.state.saveStrategyState(st);
        executed += 1;

        if (executed <= 3 && Date.now() - this.lastTelegramBurst > 2000) {
          this.lastTelegramBurst = Date.now();
          void this.telegram.notify(
            `${fill.dryRun ? '📄' : '💰'} ${fill.side} ${fill.size.toFixed(2)}@${fill.price.toFixed(3)} ${signal.strategyId}`,
          );
        }
      }

      if (env.ORDER_PACING_MS > 0) await sleep(env.ORDER_PACING_MS);
    }

    // mark positions less often (hot loop is 50ms)
    if (Date.now() - this.lastMarkAt > 2000) {
      this.lastMarkAt = Date.now();
      this.positions.markUnrealized();
      this.positions.findMergeOpportunities();
    }

    const elapsedMs = performance.now() - t0;
    this.lastTickMs = elapsedMs;
    this.lastTickUs = Math.round(elapsedMs * 1000);
    this.lastSignals = allSignals.length;
    this.lastExecuted = executed;

    if (this.ticks % 40 === 0 || executed > 0) {
      log.info(
        {
          tick: this.ticks,
          markets: markets.length,
          signals: allSignals.length,
          executed,
          tickUs: this.lastTickUs,
          gammaMs: Number(this.scanner.lastGammaMs.toFixed?.(1) ?? this.scanner.lastGammaMs),
          bookMs: Number(this.scanner.lastBookMs.toFixed?.(1) ?? this.scanner.lastBookMs),
          wsAge: this.scanner.lastWsAgeMs,
          books: this.scanner.bookSource,
          dryRun: env.DRY_RUN,
        },
        'hot tick',
      );
    }

    // After orders. Shadow only logs. It does not await and does not change intents.
    this.grokShadow.note(markets, allSignals);
  }

  private sharesHeld(strategyId: string, tokenId: string): number {
    const pos = this.state.getPositions(strategyId).find((row) => row.tokenId === tokenId);
    return pos && pos.shares > 0 ? pos.shares : 0;
  }

  snapshot() {
    const states = this.state.getAllStrategyStates();
    const configs = this.state.getAllStrategyConfigs();
    const trades = this.state.getTrades(50);
    const positions = this.state.getPositions();
    const alerts = this.state.getAlerts(30);
    const review = this.state.getLatestAiReview();
    const totalPnl = states.reduce((a, s) => a + s.realizedPnl + s.unrealizedPnl, 0);
    const dailyPnl = states.reduce((a, s) => a + s.dailyPnl, 0);
    const ex = this.executor.getStatus();

    return {
      dryRun: env.DRY_RUN,
      killSwitch: this.risk.isKilled(),
      totalCapital: env.TOTAL_CAPITAL_USD,
      orderSizing: runtime.snapshot(),
      executor: ex,
      latency: {
        tickMs: this.lastTickMs,
        tickUs: this.lastTickUs,
        gammaMs: this.scanner.lastGammaMs,
        bookMs: this.scanner.lastBookMs,
        orderMs: ex.lastOrderLatencyMs,
        tickIntervalMs: this.tickMs,
        wsAgeMs: this.scanner.lastWsAgeMs,
        bookSource: this.scanner.bookSource,
        wsConnected: this.scanner.bookWs.connected,
        wsMessages: this.scanner.bookWs.messages,
        wsKicks: this.wsKicks,
      },
      lastSignals: this.lastSignals,
      lastExecuted: this.lastExecuted,
      totalPnl,
      dailyPnl,
      ticks: this.ticks,
      lastTickAt: this.lastTickAt,
      lastError: this.lastError,
      strategies: states,
      configs,
      trades,
      positions,
      alerts,
      review,
      markets: this.scanner.getMarkets().slice(0, 40).map((m) => ({
        id: m.id,
        question: m.question,
        yes: m.yesPrice,
        no: m.noPrice,
        volume: m.volume,
      })),
    };
  }
}

function explanationInput(
  intent: OrderIntent,
  question: string,
  action: TradeExplanationInput['action'],
  facts: Pick<TradeExplanationInput, 'reason' | 'botProbability' | 'grokProbability'>,
): TradeExplanationInput {
  return {
    marketId: intent.marketId,
    action,
    question,
    side: intent.side,
    price: intent.price,
    sizeUsd: intent.sizeUsd,
    reason: facts.reason,
    botProbability: facts.botProbability,
    grokProbability: facts.grokProbability,
  };
}
