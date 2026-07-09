import { BaseStrategy } from './base.js';
import type { Market, Signal } from '../types/index.js';
import { env } from '../config/env.js';
import { id, roundToTick } from '../utils/math.js';
import { OrderExecutor } from '../core/executor.js';

interface PricePoint {
  ts: number;
  mid: number;
}

/**
 * Dump-and-Hedge: detect sharp dump, buy dip, hedge other leg.
 * Size = ORDER_SIZE_USD (user-controlled).
 */
export class DumpHedgeStrategy extends BaseStrategy {
  readonly id = 'dump_hedge';
  readonly name = 'Dump-and-Hedge';

  private history = new Map<string, PricePoint[]>();

  async evaluate(markets: Market[]): Promise<Signal[]> {
    if (!this.cfg.enabled) return [];
    const signals: Signal[] = [];
    const dumpPct = Number(this.cfg.params.dumpThresholdPct ?? env.DUMP_THRESHOLD_PCT);
    const windowMs = Number(this.cfg.params.dumpWindowMs ?? env.DUMP_WINDOW_MS);
    const target = Number(this.cfg.params.targetSum ?? env.DUMP_HEDGE_TARGET_SUM);
    const st = this.getState();
    const now = Date.now();

    const universe = this.scanner.cryptoShortMarkets(markets);
    const list = universe.length ? universe : markets.slice(0, 30);

    for (const m of list) {
      for (const token of m.tokens) {
        const ba = this.scanner.bestBidAsk(token.tokenId);
        const mid = ba?.mid ?? token.price ?? 0.5;
        if (mid <= 0) continue;

        const arr = this.history.get(token.tokenId) ?? [];
        arr.push({ ts: now, mid });
        const trimmed = arr.filter((p) => now - p.ts < 10 * 60_000);
        this.history.set(token.tokenId, trimmed);

        const window = trimmed.filter((p) => now - p.ts <= windowMs);
        if (window.length < 3) continue;
        const peak = Math.max(...window.map((p) => p.mid));
        const dump = (peak - mid) / peak;
        if (dump < dumpPct) continue;

        const ask = ba?.ask ?? mid;
        const other = m.tokens.find((t) => t.tokenId !== token.tokenId);
        if (!other) continue;
        const otherBa = this.scanner.bestBidAsk(other.tokenId);
        const otherAsk = otherBa?.ask ?? other.price ?? 1 - mid;
        const sum = ask + otherAsk;
        const edge = target - sum;
        if (edge < this.cfg.minEdge) continue;

        const sizeUsd = this.sizeFor({
          bankroll: st.capitalUsd,
          winProb: Math.min(0.99, mid + edge),
          price: ask,
        });
        if (sizeUsd < 1) continue;
        const shares = OrderExecutor.sharesFromUsd(sizeUsd, ask);
        if (shares < 1) continue;

        const reason = `Dump ${(dump * 100).toFixed(1)}% on ${token.outcome}; buy @${ask.toFixed(3)}, hedge @${otherAsk.toFixed(3)}, sum=${sum.toFixed(3)} size=$${sizeUsd.toFixed(2)}`;

        signals.push({
          strategyId: this.id,
          marketId: m.id,
          conditionId: m.conditionId,
          tokenId: token.tokenId,
          side: 'BUY',
          price: roundToTick(ask),
          sizeUsd,
          sizeShares: shares,
          edge,
          confidence: Math.min(0.85, 0.5 + dump),
          reason,
          orderType: 'FAK',
          preferMaker: false,
          createdAt: now,
          meta: { dump, peak, mid, clientHint: id('dh') },
        });

        if (sum <= target) {
          const hedgeShares = OrderExecutor.sharesFromUsd(sizeUsd, otherAsk);
          signals.push({
            strategyId: this.id,
            marketId: m.id,
            conditionId: m.conditionId,
            tokenId: other.tokenId,
            side: 'BUY',
            price: roundToTick(otherAsk),
            sizeUsd: hedgeShares * otherAsk,
            sizeShares: Math.min(shares, hedgeShares),
            edge,
            confidence: 0.8,
            reason: `Hedge leg for dump-hedge on ${m.question.slice(0, 60)}`,
            orderType: 'FAK',
            preferMaker: false,
            createdAt: now,
            meta: { hedge: true },
          });
        }
      }
    }

    return signals;
  }
}
