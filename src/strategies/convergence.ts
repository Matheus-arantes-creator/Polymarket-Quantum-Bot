import { BaseStrategy } from './base.js';
import type { Market, Signal } from '../types/index.js';
import { env } from '../config/env.js';
import { bmProbNudge, clamp, expectedValue, roundToTick } from '../utils/math.js';
import { OrderExecutor } from '../core/executor.js';
import type { SignalGenerator } from '../ai/signal-generator.js';

/**
 * Filtered High-Prob Convergence: late-stage / high-confidence entries
 * using ensemble model + EV filter. Target 65-95% probability band with edge.
 */
export class ConvergenceStrategy extends BaseStrategy {
  readonly id = 'convergence';
  readonly name = 'Filtered High-Prob Convergence';

  constructor(
    cfg: ConstructorParameters<typeof BaseStrategy>[0],
    scanner: ConstructorParameters<typeof BaseStrategy>[1],
    state: ConstructorParameters<typeof BaseStrategy>[2],
    private signals?: SignalGenerator,
  ) {
    super(cfg, scanner, state);
  }

  async evaluate(markets: Market[]): Promise<Signal[]> {
    if (!this.cfg.enabled) return [];
    const out: Signal[] = [];
    const minP = Number(this.cfg.params.minProb ?? env.CONVERGENCE_MIN_PROB);
    const maxP = Number(this.cfg.params.maxProb ?? env.CONVERGENCE_MAX_PROB);
    const minEdge = Number(this.cfg.params.minEdge ?? env.CONVERGENCE_MIN_EDGE);
    const maxHours = Number(
      this.cfg.params.maxHoursToResolve ?? env.CONVERGENCE_HOURS_TO_RESOLVE_MAX,
    );
    const st = this.getState();
    const now = Date.now();
    const refRet = this.signals?.getRefReturn('btc') ?? 0;

    for (const m of markets) {
      if (m.endDate) {
        const end = Date.parse(m.endDate);
        if (Number.isFinite(end)) {
          const hours = (end - now) / 3_600_000;
          if (hours < 0 || hours > maxHours) continue;
        }
      }

      for (const token of m.tokens) {
        const ba = this.scanner.bestBidAsk(token.tokenId);
        const price = ba?.ask ?? token.price ?? (token.outcome === 'YES' ? m.yesPrice : m.noPrice);
        if (price < minP || price > maxP) continue;

        // Ensemble model probability
        let modelP = price;
        if (this.signals) {
          modelP = this.signals.ensembleProbability(m, token, refRet);
        } else {
          // lightweight local ensemble
          const ta = this.simpleTaBias(token.tokenId, price);
          const bm = bmProbNudge({ mid: price, refReturn: refRet });
          modelP = clamp(0.5 * price + 0.25 * ta + 0.25 * bm, 0.02, 0.98);
        }

        const edge = modelP - price;
        if (edge < minEdge) continue;

        const ev = expectedValue({
          modelProb: modelP,
          price,
          feeBps: env.TAKER_FEE_BPS,
          gasUsd: env.GAS_COST_USD_EST,
          sizeUsd: this.cfg.maxPositionUsd,
        });
        if (ev <= 0) continue;

        const sizeUsd = this.sizeFor({
          bankroll: st.capitalUsd,
          winProb: modelP,
          price,
        });
        if (sizeUsd < 1) continue;
        const shares = OrderExecutor.sharesFromUsd(sizeUsd, price);
        if (shares < 1) continue;

        out.push({
          strategyId: this.id,
          marketId: m.id,
          conditionId: m.conditionId,
          tokenId: token.tokenId,
          side: 'BUY',
          price: roundToTick(price),
          sizeUsd,
          sizeShares: shares,
          edge,
          confidence: modelP,
          reason: `Convergence ${token.outcome}: model=${modelP.toFixed(3)} vs ask=${price.toFixed(3)} edge=${edge.toFixed(3)} EV=${ev.toFixed(3)}`,
          orderType: 'GTC',
          preferMaker: true,
          createdAt: now,
          meta: { modelP, ev },
        });
      }
    }

    // Cap signals per tick
    return out.sort((a, b) => b.edge - a.edge).slice(0, 5);
  }

  private simpleTaBias(tokenId: string, price: number): number {
    const book = this.scanner.getBook(tokenId);
    if (!book) return price;
    const bidVol = book.bids.slice(0, 5).reduce((s, l) => s + l.size, 0);
    const askVol = book.asks.slice(0, 5).reduce((s, l) => s + l.size, 0);
    const imb = (bidVol - askVol) / Math.max(1, bidVol + askVol);
    return clamp(price + imb * 0.03, 0.02, 0.98);
  }
}
