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
import { buildStrategies, type BaseStrategy } from '../strategies/index.js';

const log = childLogger('engine');

export class TradingEngine {
  readonly state: StateManager;
  readonly scanner: MarketScanner;
  readonly risk: RiskManager;
  readonly executor: OrderExecutor;
  readonly positions: PositionManager;
  readonly telegram: TelegramNotifier;
  readonly signalGen: SignalGenerator;
  strategies: BaseStrategy[] = [];
  optimizer: SelfOptimizer | null = null;

  private running = false;
  private loopPromise: Promise<void> | null = null;
  private tickMs = env.TICK_MS || 8_000;
  public lastTickMs = 0;
  public lastSignals = 0;
  public lastExecuted = 0;
  public lastTickAt = 0;
  public lastError: string | null = null;
  public ticks = 0;

  constructor() {
    this.state = new StateManager();
    this.scanner = new MarketScanner();
    this.risk = new RiskManager();
    this.executor = new OrderExecutor(this.state, this.scanner);
    this.positions = new PositionManager(this.state, this.scanner);
    this.telegram = new TelegramNotifier(this.state, this.risk);
    this.signalGen = new SignalGenerator();
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    await this.executor.init();
    this.signalGen.start();
    this.strategies = buildStrategies(this.scanner, this.state, this.signalGen);
    this.optimizer = new SelfOptimizer(this.state, this.strategies);
    this.optimizer.start();
    this.telegram.setStrategies(this.strategies);
    this.telegram.setOptimizer(this.optimizer);
    await this.telegram.start();

    await this.telegram.notify(
      `🚀 Polymarket Quantum Bot started\nDRY_RUN=${env.DRY_RUN}\ncapital=$${env.TOTAL_CAPITAL_USD}\nstrategies=${this.strategies.map((s) => s.id).join(',')}`,
    );

    this.loopPromise = this.loop();
    log.info('Engine started');
  }

  async stop(): Promise<void> {
    this.running = false;
    this.signalGen.stop();
    this.optimizer?.stop();
    if (this.loopPromise) {
      await Promise.race([this.loopPromise, sleep(5000)]);
    }
    this.state.close();
    log.info('Engine stopped');
  }

  private async loop(): Promise<void> {
    while (this.running) {
      try {
        await this.tick();
        this.lastError = null;
      } catch (e) {
        this.lastError = String(e);
        log.error({ err: this.lastError }, 'tick failed');
        this.state.addAlert('error', `Tick failed: ${this.lastError}`);
        await this.telegram.notify(`⚠️ Tick error: ${this.lastError.slice(0, 500)}`);
      }
      await sleep(this.tickMs);
    }
  }

  async tick(): Promise<void> {
    const t0 = Date.now();
    this.ticks += 1;
    this.lastTickAt = t0;

    if (this.risk.isKilled()) {
      log.warn('Kill switch active — skip trading');
      return;
    }

    const markets = await this.scanner.scanActive(60);
    await this.scanner.hydrateBooks(markets, 18);

    const allSignals: Signal[] = [];
    for (const strat of this.strategies) {
      if (!strat.getConfig().enabled) continue;
      try {
        const sigs = await strat.evaluate(markets);
        allSignals.push(...sigs);
      } catch (e) {
        log.warn({ strategy: strat.id, err: String(e) }, 'strategy evaluate failed');
      }
    }

    // Sort by edge * confidence
    allSignals.sort((a, b) => b.edge * b.confidence - a.edge * a.confidence);

    let executed = 0;
    for (const signal of allSignals.slice(0, env.MAX_SIGNALS_PER_TICK)) {
      const strat = this.strategies.find((s) => s.id === signal.strategyId);
      if (!strat) continue;
      const st = strat.getState();
      const cfg = strat.getConfig();
      const depth = this.scanner.depthUsd(
        signal.tokenId,
        signal.side === 'BUY' ? 'BUY' : 'SELL',
      );

      const decision = this.risk.evaluate(signal, st, cfg, depth);
      if (!decision.allowed) {
        log.debug({ reason: decision.reason, strategy: signal.strategyId }, 'risk reject');
        continue;
      }

      const sizeUsd = decision.adjustedSizeUsd ?? signal.sizeUsd;
      const sizeShares =
        signal.price > 0 ? sizeUsd / signal.price : signal.sizeShares;

      const intent: OrderIntent = {
        ...signal,
        sizeUsd,
        sizeShares,
        clientOrderId: id('ord'),
      };

      const fill = await this.executor.execute(intent);
      if (fill) {
        const token = markets
          .flatMap((m) => m.tokens.map((t) => ({ m, t })))
          .find((x) => x.t.tokenId === fill.tokenId);
        this.positions.applyFill(fill, token?.t.outcome ?? 'YES');
        this.state.applyFillToState(fill, st);
        this.risk.maybeCompound(st);
        this.state.saveStrategyState(st);
        executed += 1;

        if (executed <= 5) {
          await this.telegram.notify(
            `${fill.dryRun ? '📄 PAPER' : '💰 LIVE'} ${fill.side} ${fill.size.toFixed(2)}@${fill.price.toFixed(3)}\n${signal.reason.slice(0, 200)}`,
          );
        }
      }

      // polite pacing
      await sleep(150);
    }

    this.positions.markUnrealized();
    this.positions.findMergeOpportunities();

    this.lastTickMs = Date.now() - t0;
    this.lastSignals = allSignals.length;
    this.lastExecuted = executed;
    log.info(
      {
        tick: this.ticks,
        markets: markets.length,
        signals: allSignals.length,
        executed,
        tickMs: this.lastTickMs,
        gammaMs: this.scanner.lastGammaMs,
        bookMs: this.scanner.lastBookMs,
        dryRun: env.DRY_RUN,
      },
      'tick complete',
    );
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

    return {
      dryRun: env.DRY_RUN,
      killSwitch: this.risk.isKilled(),
      totalCapital: env.TOTAL_CAPITAL_USD,
      orderSizing: runtime.snapshot(),
      executor: this.executor.getStatus(),
      latency: {
        tickMs: this.lastTickMs,
        gammaMs: this.scanner.lastGammaMs,
        bookMs: this.scanner.lastBookMs,
        orderMs: this.executor.getStatus().lastOrderLatencyMs,
        tickIntervalMs: this.tickMs,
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
