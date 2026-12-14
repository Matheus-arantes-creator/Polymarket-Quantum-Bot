import { env } from '../config/env.js';
import type { MarketScanner } from '../core/market-scanner.js';
import type { StateManager } from '../core/state.js';
import type { StrategyConfig } from '../types/index.js';
import { BaseStrategy } from './base.js';
import { ArbitrageStrategy } from './arbitrage.js';

function capitalSlice(weight: number): number {
  return Math.max(5, env.TOTAL_CAPITAL_USD * weight);
}

/** O repositório público só opera o Dutch Book. Os outros robôs ficam no servidor hospedado. */
export function defaultConfigs(): StrategyConfig[] {
  return [
    {
      id: 'arb',
      name: 'Mispricing / Dutch-Book Arbitrage',
      enabled: env.ENABLE_ARBITRAGE,
      capitalUsd: capitalSlice(0.25),
      maxPositionUsd: env.DEFAULT_MAX_POSITION_USD,
      dailyLossLimitUsd: env.DEFAULT_DAILY_LOSS_LIMIT_USD,
      weeklyLossLimitUsd: env.DEFAULT_WEEKLY_LOSS_LIMIT_USD,
      minEdge: env.DEFAULT_MIN_EDGE,
      preferMaker: false,
      params: { targetSum: env.ARB_TARGET_SUM, kellyFraction: env.KELLY_FRACTION },
    },
  ];
}

export function buildStrategies(
  scanner: MarketScanner,
  state: StateManager,
  _signalGen?: unknown,
): BaseStrategy[] {
  const configs = defaultConfigs().map((c) => {
    const saved = state.getStrategyConfig(c.id);
    return saved ? { ...c, ...saved, params: { ...c.params, ...saved.params } } : c;
  });

  const strategies: BaseStrategy[] = [];
  for (const cfg of configs) {
    if (cfg.id === 'arb') strategies.push(new ArbitrageStrategy(cfg, scanner, state));
  }
  return strategies;
}

export { BaseStrategy, ArbitrageStrategy };
