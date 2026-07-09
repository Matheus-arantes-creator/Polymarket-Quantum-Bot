import { env } from '../config/env.js';
import { runtime } from '../config/runtime.js';
import type { Signal, StrategyConfig, StrategyState } from '../types/index.js';
import { childLogger } from '../utils/logger.js';
import { expectedValue } from '../utils/math.js';

const log = childLogger('risk');

export interface RiskDecision {
  allowed: boolean;
  reason: string;
  adjustedSizeUsd?: number;
}

export class RiskManager {
  private globalPaused = false;

  setKillSwitch(on: boolean): void {
    this.globalPaused = on;
    log.warn({ on }, 'Kill switch updated');
  }

  isKilled(): boolean {
    return this.globalPaused || env.KILL_SWITCH;
  }

  evaluate(
    signal: Signal,
    st: StrategyState,
    cfg: StrategyConfig,
    bookDepthUsd: number,
  ): RiskDecision {
    if (this.isKilled()) {
      return { allowed: false, reason: 'KILL_SWITCH active' };
    }
    if (st.paused || !cfg.enabled) {
      return { allowed: false, reason: 'strategy paused/disabled' };
    }
    if (st.dailyPnl <= -Math.abs(cfg.dailyLossLimitUsd)) {
      return { allowed: false, reason: `daily loss limit hit (${st.dailyPnl.toFixed(2)})` };
    }
    if (st.weeklyPnl <= -Math.abs(cfg.weeklyLossLimitUsd)) {
      return { allowed: false, reason: `weekly loss limit hit (${st.weeklyPnl.toFixed(2)})` };
    }
    if (signal.edge < cfg.minEdge) {
      return { allowed: false, reason: `edge ${signal.edge.toFixed(4)} < min ${cfg.minEdge}` };
    }

    const modelProb =
      signal.side === 'BUY'
        ? signal.price + signal.edge
        : signal.price - signal.edge;
    const ev = expectedValue({
      modelProb: Math.min(0.99, Math.max(0.01, modelProb)),
      price: signal.price,
      feeBps: signal.preferMaker ? -env.MAKER_REBATE_BPS : env.TAKER_FEE_BPS,
      gasUsd: env.GAS_COST_USD_EST,
      sizeUsd: signal.sizeUsd,
    });
    if (ev <= 0 && !signal.preferMaker) {
      return { allowed: false, reason: `non-positive EV after fees (${ev.toFixed(4)})` };
    }

    if (bookDepthUsd < env.MIN_BOOK_DEPTH_USD && !signal.preferMaker) {
      return {
        allowed: false,
        reason: `book depth $${bookDepthUsd.toFixed(2)} < min $${env.MIN_BOOK_DEPTH_USD}`,
      };
    }

    // User-controlled order size is the hard ceiling for every order
    const userOrder = runtime.resolveOrderUsd({
      kellyUsd: signal.sizeUsd,
      sizeMultiplier: st.sizeMultiplier || 1,
    });
    const maxPos = Math.min(
      cfg.maxPositionUsd * (st.sizeMultiplier || 1),
      runtime.maxOrderUsd,
    );
    const free = Math.max(0, st.capitalUsd * (st.sizeMultiplier || 1) - st.allocatedUsd);
    let size = Math.min(signal.sizeUsd, userOrder, maxPos, free);

    if (size < runtime.minOrderUsd) {
      return {
        allowed: false,
        reason: `size $${size.toFixed(2)} < min order $${runtime.minOrderUsd}`,
      };
    }

    return { allowed: true, reason: 'ok', adjustedSizeUsd: size };
  }

  maybeCompound(st: StrategyState): StrategyState {
    const target = (env.COMPOUND_PROFIT_TARGET_PCT / 100) * st.capitalUsd;
    if (st.realizedPnl >= target && st.sizeMultiplier < 3) {
      const step = env.COMPOUND_SIZE_STEP_PCT / 100;
      st.sizeMultiplier = Math.min(3, st.sizeMultiplier * (1 + step));
      st.capitalUsd += st.realizedPnl * 0.5;
      st.realizedPnl *= 0.5;
      log.info(
        { strategyId: st.strategyId, sizeMultiplier: st.sizeMultiplier, capital: st.capitalUsd },
        'Compounding step applied',
      );
    }
    return st;
  }
}
