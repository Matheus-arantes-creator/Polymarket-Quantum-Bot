import { BaseStrategy } from './base.js';
import type { Market, Signal, WhaleStats } from '../types/index.js';
import { env, whaleAddressList } from '../config/env.js';
import { clamp, id, roundToTick } from '../utils/math.js';
import { OrderExecutor } from '../core/executor.js';

interface WhaleTrade {
  proxyWallet?: string;
  side?: string;
  size?: number;
  price?: number;
  asset?: string;
  conditionId?: string;
  timestamp?: number;
  title?: string;
  outcome?: string;
}

/**
 * Whale Copy with smart filters: only copy wallets that pass winrate,
 * trade count, and consistency gates. Size via proportional Kelly-cap.
 */
export class WhaleCopyStrategy extends BaseStrategy {
  readonly id = 'whale_copy';
  readonly name = 'Whale Copy-Trade (Filtered)';

  private stats = new Map<string, WhaleStats>();
  private seen = new Set<string>();

  async evaluate(markets: Market[]): Promise<Signal[]> {
    if (!this.cfg.enabled) return [];
    const wallets = whaleAddressList();
    if (!wallets.length) return [];

    const signals: Signal[] = [];
    const minWr = Number(this.cfg.params.minWinrate ?? env.WHALE_MIN_WINRATE);
    const minTrades = Number(this.cfg.params.minTrades ?? env.WHALE_MIN_TRADES);
    const copyPct = Number(this.cfg.params.copySizePct ?? env.WHALE_COPY_SIZE_PCT);
    const st = this.getState();

    for (const addr of wallets) {
      try {
        await this.refreshStats(addr);
        const s = this.stats.get(addr);
        if (!s) continue;
        if (s.trades < minTrades || s.winrate < minWr || s.consistency < 0.4) {
          this.log.debug({ addr, s }, 'whale filtered out');
          continue;
        }

        const trades = await this.fetchRecentTrades(addr, 15);
        for (const t of trades) {
          const key = `${addr}:${t.timestamp}:${t.asset}:${t.side}:${t.price}`;
          if (this.seen.has(key)) continue;
          this.seen.add(key);
          if (this.seen.size > 5000) {
            // crude cap
            const first = this.seen.values().next().value;
            if (first) this.seen.delete(first);
          }

          const tokenId = t.asset;
          if (!tokenId) continue;
          const market = markets.find(
            (m) =>
              m.conditionId === t.conditionId ||
              m.tokens.some((tok) => tok.tokenId === tokenId),
          );
          if (!market) continue;

          const side = (t.side ?? 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
          const price = Number(t.price ?? 0);
          if (price <= 0 || price >= 1) continue;

          const whaleNotional = Number(t.size ?? 0) * price;
          // Cap copy at user ORDER_SIZE_USD (runtime)
          const sizeUsd = Math.min(
            this.orderUsd(),
            clamp(whaleNotional * copyPct, 1, this.cfg.maxPositionUsd * st.sizeMultiplier),
          );
          const shares = OrderExecutor.sharesFromUsd(sizeUsd, price);
          if (shares < 1) continue;

          // Confidence from whale quality
          const conf = clamp(0.4 + s.winrate * 0.4 + s.consistency * 0.2, 0.4, 0.9);
          const edge = Math.max(this.cfg.minEdge, (s.winrate - 0.5) * 0.1);

          signals.push({
            strategyId: this.id,
            marketId: market.id,
            conditionId: market.conditionId,
            tokenId,
            side,
            price: roundToTick(price),
            sizeUsd,
            sizeShares: shares,
            edge,
            confidence: conf,
            reason: `Copy ${addr.slice(0, 8)}… ${side} ${t.outcome ?? ''} @${price.toFixed(3)} wr=${(s.winrate * 100).toFixed(0)}% n=${s.trades}`,
            orderType: 'FAK',
            preferMaker: false,
            createdAt: Date.now(),
            meta: { whale: addr, whaleStats: s, clientHint: id('wc') },
          });
        }
      } catch (e) {
        this.log.warn({ err: String(e), addr }, 'whale poll failed');
      }
    }

    return signals.slice(0, 8);
  }

  private async fetchRecentTrades(address: string, limit: number): Promise<WhaleTrade[]> {
    const url = `${env.DATA_HOST}/trades?user=${encodeURIComponent(address)}&limit=${limit}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const data = (await res.json()) as WhaleTrade[] | { trades?: WhaleTrade[] };
    if (Array.isArray(data)) return data;
    return data.trades ?? [];
  }

  private async refreshStats(address: string): Promise<void> {
    const existing = this.stats.get(address);
    if (existing && Date.now() - existing.lastSeen < 5 * 60_000) return;

    const trades = await this.fetchRecentTrades(address, 100);
    if (!trades.length) {
      this.stats.set(address, {
        address,
        trades: 0,
        wins: 0,
        winrate: 0,
        pnl: 0,
        consistency: 0,
        lastSeen: Date.now(),
      });
      return;
    }

    // Heuristic: profitable sells or buys near extremes as weak win proxy
    // Real winrate needs resolution data; we approximate consistency via PnL variance
    let pnl = 0;
    const rets: number[] = [];
    for (const t of trades) {
      const p = Number(t.price ?? 0.5);
      const sz = Number(t.size ?? 0);
      // crude: buy low / sell high scoring
      const r = t.side === 'BUY' ? 0.5 - p : p - 0.5;
      pnl += r * sz;
      rets.push(r);
    }
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
    const wins = rets.filter((r) => r > 0).length;
    const winrate = wins / rets.length;
    const variance =
      rets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, rets.length - 1);
    const consistency = clamp(1 / (1 + Math.sqrt(variance) * 10), 0, 1);

    this.stats.set(address, {
      address,
      trades: trades.length,
      wins,
      winrate,
      pnl,
      consistency,
      lastSeen: Date.now(),
    });
  }

  getWhaleStats(): WhaleStats[] {
    return [...this.stats.values()];
  }
}
