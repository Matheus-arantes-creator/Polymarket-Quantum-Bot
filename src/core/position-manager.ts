import { childLogger } from '../utils/logger.js';
import type { Fill, Outcome, Position } from '../types/index.js';
import type { StateManager } from './state.js';
import type { MarketScanner } from './market-scanner.js';

const log = childLogger('positions');

/**
 * Tracks positions, updates avg price, estimates unrealized PnL.
 * Merge/redeem hooks are placeholders for live on-chain CTF operations.
 */
export class PositionManager {
  constructor(
    private state: StateManager,
    private scanner: MarketScanner,
  ) {}

  applyFill(fill: Fill, outcome: Outcome = 'YES'): Position {
    const positions = this.state.getPositions(fill.strategyId);
    let pos = positions.find((p) => p.tokenId === fill.tokenId);
    if (!pos) {
      pos = {
        strategyId: fill.strategyId,
        marketId: fill.marketId,
        conditionId: '',
        tokenId: fill.tokenId,
        outcome,
        shares: 0,
        avgPrice: 0,
        realizedPnl: 0,
        updatedAt: Date.now(),
      };
    }

    if (fill.side === 'BUY') {
      const totalCost = pos.avgPrice * pos.shares + fill.price * fill.size + fill.feeUsd;
      pos.shares += fill.size;
      pos.avgPrice = pos.shares > 0 ? totalCost / pos.shares : 0;
    } else {
      const sold = Math.min(pos.shares, fill.size);
      const pnl = (fill.price - pos.avgPrice) * sold - fill.feeUsd;
      pos.realizedPnl += pnl;
      pos.shares -= sold;
      if (pos.shares <= 1e-8) {
        pos.shares = 0;
        pos.avgPrice = 0;
      }
      // Update strategy realized
      const st = this.state.getStrategyState(fill.strategyId);
      if (st) {
        st.realizedPnl += pnl;
        st.dailyPnl += pnl;
        st.weeklyPnl += pnl;
        if (pnl >= 0) st.winCount += 1;
        else st.lossCount += 1;
        st.allocatedUsd = Math.max(0, st.allocatedUsd - fill.price * sold);
        this.state.saveStrategyState(st);
      }
    }

    pos.updatedAt = Date.now();
    this.state.upsertPosition(pos);
    return pos;
  }

  markUnrealized(): void {
    const all = this.state.getPositions();
    const byStrat = new Map<string, number>();
    for (const p of all) {
      if (p.shares <= 0) continue;
      const ba = this.scanner.bestBidAsk(p.tokenId);
      const mark = ba?.bid ?? ba?.mid ?? p.avgPrice;
      const u = (mark - p.avgPrice) * p.shares;
      byStrat.set(p.strategyId, (byStrat.get(p.strategyId) ?? 0) + u);
    }
    for (const [sid, u] of byStrat) {
      const st = this.state.getStrategyState(sid);
      if (st) {
        st.unrealizedPnl = u;
        this.state.saveStrategyState(st);
      }
    }
  }

  /**
   * When holding both YES and NO shares on same condition, merge is capital-efficient.
   * Live implementation would call CTF merge via RPC; here we log opportunity.
   */
  findMergeOpportunities(): Array<{ strategyId: string; marketId: string; shares: number }> {
    const positions = this.state.getPositions();
    const byMarket = new Map<string, Position[]>();
    for (const p of positions) {
      if (p.shares <= 0) continue;
      const key = `${p.strategyId}:${p.marketId}`;
      const arr = byMarket.get(key) ?? [];
      arr.push(p);
      byMarket.set(key, arr);
    }
    const ops: Array<{ strategyId: string; marketId: string; shares: number }> = [];
    for (const [, arr] of byMarket) {
      const yes = arr.find((p) => p.outcome === 'YES');
      const no = arr.find((p) => p.outcome === 'NO');
      if (yes && no) {
        const shares = Math.min(yes.shares, no.shares);
        if (shares > 0.5) {
          ops.push({ strategyId: yes.strategyId, marketId: yes.marketId, shares });
          log.info(
            { strategyId: yes.strategyId, marketId: yes.marketId, shares },
            'Merge opportunity (YES+NO) — execute on-chain in live mode',
          );
        }
      }
    }
    return ops;
  }
}
