import { BaseStrategy } from './base.js';
import type { Market, Signal } from '../types/index.js';
import { env } from '../config/env.js';
import { id, roundToTick } from '../utils/math.js';
import { OrderExecutor } from '../core/executor.js';

/**
 * Mispricing / Dutch-book: buy YES + NO when combined ask < target (e.g. 0.98)
 * after fees. Size comes from ORDER_SIZE_USD (split across legs).
 */
export class ArbitrageStrategy extends BaseStrategy {
  readonly id = 'arb';
  readonly name = 'Mispricing / Dutch-Book Arbitrage';

  async evaluate(markets: Market[]): Promise<Signal[]> {
    if (!this.cfg.enabled) return [];
    const target = Number(this.cfg.params.targetSum ?? env.ARB_TARGET_SUM);
    const signals: Signal[] = [];

    for (const m of markets) {
      const yes = m.tokens.find((t) => t.outcome === 'YES');
      const no = m.tokens.find((t) => t.outcome === 'NO');
      if (!yes || !no) continue;

      const yesBa = this.scanner.bestBidAsk(yes.tokenId);
      const noBa = this.scanner.bestBidAsk(no.tokenId);
      const yesAsk = yesBa?.ask ?? m.yesPrice;
      const noAsk = noBa?.ask ?? m.noPrice;
      if (yesAsk <= 0 || noAsk <= 0 || yesAsk >= 1 || noAsk >= 1) continue;

      const sum = yesAsk + noAsk;
      const feeBuffer = (env.TAKER_FEE_BPS / 10_000) * 2 + env.GAS_COST_USD_EST / 50;
      const effective = sum + feeBuffer;
      if (effective >= target) continue;

      const edge = target - effective;
      if (edge < this.cfg.minEdge) continue;

      // Total package ≈ ORDER_SIZE_USD, half per leg
      const sizeUsd = this.orderUsd();
      const half = sizeUsd / 2;
      const yesShares = OrderExecutor.sharesFromUsd(half, yesAsk);
      const noShares = OrderExecutor.sharesFromUsd(half, noAsk);
      const shares = Math.min(yesShares, noShares);
      if (shares < 1) continue;

      const reason = `Dutch-book: YES@${yesAsk.toFixed(3)}+NO@${noAsk.toFixed(3)}=${sum.toFixed(3)} < ${target} (edge~${edge.toFixed(3)}) size~$${sizeUsd.toFixed(2)}`;

      signals.push({
        strategyId: this.id,
        marketId: m.id,
        conditionId: m.conditionId,
        tokenId: yes.tokenId,
        side: 'BUY',
        price: roundToTick(yesAsk),
        sizeUsd: shares * yesAsk,
        sizeShares: shares,
        edge,
        confidence: 0.9,
        reason,
        orderType: 'FOK',
        preferMaker: false,
        createdAt: Date.now(),
        meta: { leg: 'YES', pairSum: sum, clientHint: id('arb') },
      });
      signals.push({
        strategyId: this.id,
        marketId: m.id,
        conditionId: m.conditionId,
        tokenId: no.tokenId,
        side: 'BUY',
        price: roundToTick(noAsk),
        sizeUsd: shares * noAsk,
        sizeShares: shares,
        edge,
        confidence: 0.9,
        reason,
        orderType: 'FOK',
        preferMaker: false,
        createdAt: Date.now(),
        meta: { leg: 'NO', pairSum: sum },
      });
    }

    return signals;
  }
}
