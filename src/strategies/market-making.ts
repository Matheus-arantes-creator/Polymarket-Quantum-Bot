import { BaseStrategy } from './base.js';
import type { Market, Signal } from '../types/index.js';
import { env } from '../config/env.js';
import { clamp, roundToTick } from '../utils/math.js';
import { OrderExecutor } from '../core/executor.js';

/**
 * Market Making / LP: quote both sides. Size = ORDER_SIZE_USD.
 */
export class MarketMakingStrategy extends BaseStrategy {
  readonly id = 'mm';
  readonly name = 'Market Making / Liquidity Provision';

  async evaluate(markets: Market[]): Promise<Signal[]> {
    if (!this.cfg.enabled) return [];
    const signals: Signal[] = [];
    const spreadBps = Number(this.cfg.params.spreadBps ?? env.MM_SPREAD_BPS);
    const maxInv = Number(this.cfg.params.maxInventoryUsd ?? env.MM_MAX_INVENTORY_USD);
    const positions = this.state.getPositions(this.id);
    const size = this.orderUsd();

    const sorted = [...markets]
      .filter((m) => (m.liquidity ?? 0) > 500 || (m.volume ?? 0) > 1000)
      .slice(0, 15);

    for (const m of sorted) {
      for (const token of m.tokens) {
        const ba = this.scanner.bestBidAsk(token.tokenId);
        if (!ba || ba.bid <= 0 || ba.ask >= 1) continue;
        const mid = ba.mid;
        const halfSpread = (spreadBps / 10_000) * mid + 0.005;
        let bid = roundToTick(mid - halfSpread);
        let ask = roundToTick(mid + halfSpread);

        const pos = positions.find((p) => p.tokenId === token.tokenId);
        const invUsd = pos ? pos.shares * pos.avgPrice : 0;
        if (invUsd > maxInv * 0.5) {
          bid = roundToTick(bid - 0.01);
          ask = roundToTick(ask - 0.01);
        } else if (invUsd < 0) {
          bid = roundToTick(bid + 0.01);
          ask = roundToTick(ask + 0.01);
        }

        bid = clamp(bid, 0.01, 0.98);
        ask = clamp(ask, 0.02, 0.99);
        if (ask <= bid) ask = roundToTick(bid + 0.02);
        if (size < 1) continue;

        const bidShares = OrderExecutor.sharesFromUsd(size, bid);
        const askShares = OrderExecutor.sharesFromUsd(size, ask);

        if (invUsd < maxInv && bidShares >= 1) {
          signals.push({
            strategyId: this.id,
            marketId: m.id,
            conditionId: m.conditionId,
            tokenId: token.tokenId,
            side: 'BUY',
            price: bid,
            sizeUsd: size,
            sizeShares: bidShares,
            edge: halfSpread,
            confidence: 0.55,
            reason: `MM bid ${token.outcome} @${bid.toFixed(3)} mid=${mid.toFixed(3)} size=$${size.toFixed(2)}`,
            orderType: 'GTC',
            preferMaker: true,
            createdAt: Date.now(),
            meta: { mm: 'bid', mid },
          });
        }

        if (pos && pos.shares >= askShares && askShares >= 1) {
          signals.push({
            strategyId: this.id,
            marketId: m.id,
            conditionId: m.conditionId,
            tokenId: token.tokenId,
            side: 'SELL',
            price: ask,
            sizeUsd: size,
            sizeShares: askShares,
            edge: halfSpread,
            confidence: 0.55,
            reason: `MM ask ${token.outcome} @${ask.toFixed(3)} inventory=${pos.shares.toFixed(1)}`,
            orderType: 'GTC',
            preferMaker: true,
            createdAt: Date.now(),
            meta: { mm: 'ask', mid },
          });
        }
      }
    }

    return signals;
  }
}
