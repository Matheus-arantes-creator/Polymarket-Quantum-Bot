import { env } from '../config/env.js';
import type { MarketScanner } from '../core/market-scanner.js';
import type { StateManager } from '../core/state.js';
import type { StrategyConfig } from '../types/index.js';
import type { SignalGenerator } from '../ai/signal-generator.js';
import { BaseStrategy } from './base.js';
import { ArbitrageStrategy } from './arbitrage.js';
import { DumpHedgeStrategy } from './dump-hedge.js';
import { MarketMakingStrategy } from './market-making.js';
import { ConvergenceStrategy } from './convergence.js';
import { WhaleCopyStrategy } from './whale-copy.js';

function capitalSlice(weight: number): number {
  return Math.max(5, env.TOTAL_CAPITAL_USD * weight);
}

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
    {
      id: 'dump_hedge',
      name: 'Dump-and-Hedge',
      enabled: env.ENABLE_DUMP_HEDGE,
      capitalUsd: capitalSlice(0.2),
      maxPositionUsd: env.DEFAULT_MAX_POSITION_USD,
      dailyLossLimitUsd: env.DEFAULT_DAILY_LOSS_LIMIT_USD,
      weeklyLossLimitUsd: env.DEFAULT_WEEKLY_LOSS_LIMIT_USD,
      minEdge: env.DEFAULT_MIN_EDGE,
      preferMaker: false,
      params: {
        dumpThresholdPct: env.DUMP_THRESHOLD_PCT,
        dumpWindowMs: env.DUMP_WINDOW_MS,
        targetSum: env.DUMP_HEDGE_TARGET_SUM,
        kellyFraction: env.KELLY_FRACTION,
      },
    },
    {
      id: 'mm',
      name: 'Market Making / Liquidity Provision',
      enabled: env.ENABLE_MARKET_MAKING,
      capitalUsd: capitalSlice(0.25),
      maxPositionUsd: env.MM_MAX_INVENTORY_USD,
      dailyLossLimitUsd: env.DEFAULT_DAILY_LOSS_LIMIT_USD,
      weeklyLossLimitUsd: env.DEFAULT_WEEKLY_LOSS_LIMIT_USD,
      minEdge: 0.005,
      preferMaker: true,
      params: {
        spreadBps: env.MM_SPREAD_BPS,
        orderSizeUsd: env.MM_ORDER_SIZE_USD,
        maxInventoryUsd: env.MM_MAX_INVENTORY_USD,
        kellyFraction: env.KELLY_FRACTION,
      },
    },
    {
      id: 'convergence',
      name: 'Filtered High-Prob Convergence',
      enabled: env.ENABLE_CONVERGENCE,
      capitalUsd: capitalSlice(0.2),
      maxPositionUsd: env.DEFAULT_MAX_POSITION_USD,
      dailyLossLimitUsd: env.DEFAULT_DAILY_LOSS_LIMIT_USD,
      weeklyLossLimitUsd: env.DEFAULT_WEEKLY_LOSS_LIMIT_USD,
      minEdge: env.CONVERGENCE_MIN_EDGE,
      preferMaker: true,
      params: {
        minProb: env.CONVERGENCE_MIN_PROB,
        maxProb: env.CONVERGENCE_MAX_PROB,
        minEdge: env.CONVERGENCE_MIN_EDGE,
        maxHoursToResolve: env.CONVERGENCE_HOURS_TO_RESOLVE_MAX,
        kellyFraction: env.KELLY_FRACTION,
      },
    },
    {
      id: 'whale_copy',
      name: 'Whale Copy-Trade (Filtered)',
      enabled: env.ENABLE_WHALE_COPY,
      capitalUsd: capitalSlice(0.1),
      maxPositionUsd: Math.min(env.DEFAULT_MAX_POSITION_USD, 10),
      dailyLossLimitUsd: env.DEFAULT_DAILY_LOSS_LIMIT_USD,
      weeklyLossLimitUsd: env.DEFAULT_WEEKLY_LOSS_LIMIT_USD,
      minEdge: 0.01,
      preferMaker: false,
      params: {
        minWinrate: env.WHALE_MIN_WINRATE,
        minTrades: env.WHALE_MIN_TRADES,
        copySizePct: env.WHALE_COPY_SIZE_PCT,
        kellyFraction: env.KELLY_FRACTION,
      },
    },
  ];
}

export function buildStrategies(
  scanner: MarketScanner,
  state: StateManager,
  signalGen?: SignalGenerator,
): BaseStrategy[] {
  const configs = defaultConfigs().map((c) => {
    const saved = state.getStrategyConfig(c.id);
    return saved ? { ...c, ...saved, params: { ...c.params, ...saved.params } } : c;
  });

  const strategies: BaseStrategy[] = [];
  for (const cfg of configs) {
    switch (cfg.id) {
      case 'arb':
        strategies.push(new ArbitrageStrategy(cfg, scanner, state));
        break;
      case 'dump_hedge':
        strategies.push(new DumpHedgeStrategy(cfg, scanner, state));
        break;
      case 'mm':
        strategies.push(new MarketMakingStrategy(cfg, scanner, state));
        break;
      case 'convergence':
        strategies.push(new ConvergenceStrategy(cfg, scanner, state, signalGen));
        break;
      case 'whale_copy':
        strategies.push(new WhaleCopyStrategy(cfg, scanner, state));
        break;
      default:
        break;
    }
  }
  return strategies;
}

export { BaseStrategy, ArbitrageStrategy, DumpHedgeStrategy, MarketMakingStrategy, ConvergenceStrategy, WhaleCopyStrategy };
