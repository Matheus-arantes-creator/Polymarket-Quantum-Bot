import type { Market, Signal, StrategyConfig, StrategyState } from '../types/index.js';
import type { MarketScanner } from '../core/market-scanner.js';
import type { StateManager } from '../core/state.js';
import { childLogger } from '../utils/logger.js';
import { kellySizeUsd } from '../utils/math.js';
import { runtime } from '../config/runtime.js';

export abstract class BaseStrategy {
  abstract readonly id: string;
  abstract readonly name: string;

  protected log = childLogger('strategy');
  protected cfg: StrategyConfig;

  constructor(
    cfg: StrategyConfig,
    protected scanner: MarketScanner,
    protected state: StateManager,
  ) {
    this.cfg = cfg;
    this.log = childLogger(cfg.id);
    this.state.saveStrategyConfig(cfg);
    this.state.ensureStrategyState(cfg);
  }

  getConfig(): StrategyConfig {
    return this.cfg;
  }

  updateConfig(partial: Partial<StrategyConfig> & { params?: Record<string, number | string | boolean> }): void {
    this.cfg = {
      ...this.cfg,
      ...partial,
      params: { ...this.cfg.params, ...(partial.params ?? {}) },
    };
    this.state.saveStrategyConfig(this.cfg);
  }

  getState(): StrategyState {
    return this.state.ensureStrategyState(this.cfg);
  }

  setPaused(paused: boolean): void {
    const st = this.getState();
    st.paused = paused;
    this.cfg.enabled = !paused;
    this.state.saveStrategyState(st);
    this.state.saveStrategyConfig(this.cfg);
  }

  /** Generate trade signals for current universe */
  abstract evaluate(markets: Market[]): Promise<Signal[]>;

  /**
   * Order size in USD — respects your ORDER_SIZE_USD (fixed or kelly-capped).
   * Change ORDER_SIZE_USD in env or via dashboard/API without redeploying strategies.
   */
  protected sizeFor(opts: {
    bankroll: number;
    winProb: number;
    price: number;
  }): number {
    const st = this.getState();
    const kelly = kellySizeUsd({
      bankroll: opts.bankroll * (st.sizeMultiplier || 1),
      winProb: opts.winProb,
      price: opts.price,
      kellyFraction: Number(this.cfg.params.kellyFraction ?? 0.25),
      maxUsd: Math.min(
        this.cfg.maxPositionUsd * (st.sizeMultiplier || 1),
        runtime.maxOrderUsd,
      ),
    });
    return runtime.resolveOrderUsd({
      kellyUsd: kelly,
      sizeMultiplier: st.sizeMultiplier || 1,
    });
  }

  /** Fixed/user order size only (no Kelly) */
  protected orderUsd(): number {
    const st = this.getState();
    return runtime.resolveOrderUsd({
      kellyUsd: runtime.orderSizeUsd,
      sizeMultiplier: st.sizeMultiplier || 1,
    });
  }
}
