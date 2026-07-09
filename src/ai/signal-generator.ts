import WebSocket from 'ws';
import { env } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import { bmProbNudge, clamp } from '../utils/math.js';
import type { Market, MarketToken } from '../types/index.js';

const log = childLogger('signal-gen');

/**
 * Ensemble of ~10 lightweight TA / microstructure features + BM nudge from BTC/ETH.
 * Optional LLM overlay when AI_PROVIDER is configured.
 */
export class SignalGenerator {
  private btcReturn = 0;
  private ethReturn = 0;
  private lastBtc = 0;
  private lastEth = 0;
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;

  start(): void {
    this.connectBinance();
  }

  stop(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.ws = null;
  }

  getRefReturn(asset: 'btc' | 'eth' = 'btc'): number {
    return asset === 'eth' ? this.ethReturn : this.btcReturn;
  }

  private connectBinance(): void {
    try {
      const streams = `${env.BTC_SYMBOL}@trade/${env.ETH_SYMBOL}@trade`;
      const url = `${env.BINANCE_WS}/${streams}`;
      this.ws = new WebSocket(url);
      this.ws.on('open', () => log.info('Binance WS connected'));
      this.ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw)) as {
            data?: { s?: string; p?: string };
            s?: string;
            p?: string;
          };
          const s = (msg.data?.s ?? msg.s ?? '').toLowerCase();
          const p = Number(msg.data?.p ?? msg.p ?? 0);
          if (!p) return;
          if (s.includes('btc')) {
            if (this.lastBtc > 0) this.btcReturn = (p - this.lastBtc) / this.lastBtc;
            this.lastBtc = p;
          }
          if (s.includes('eth')) {
            if (this.lastEth > 0) this.ethReturn = (p - this.lastEth) / this.lastEth;
            this.lastEth = p;
          }
        } catch {
          // ignore parse errors
        }
      });
      this.ws.on('close', () => {
        log.warn('Binance WS closed — reconnect in 5s');
        this.reconnectTimer = setTimeout(() => this.connectBinance(), 5000);
      });
      this.ws.on('error', (err) => log.debug({ err: String(err) }, 'Binance WS error'));
    } catch (e) {
      log.warn({ err: String(e) }, 'Binance WS unavailable');
    }
  }

  /**
   * 10-12 feature ensemble → probability estimate for a token.
   */
  ensembleProbability(market: Market, token: MarketToken, refReturn?: number): number {
    const mid = token.price ?? (token.outcome === 'YES' ? market.yesPrice : market.noPrice);
    const r = refReturn ?? this.btcReturn;

    // Features (normalized-ish to probability space)
    const f1 = mid; // market mid as prior
    const f2 = bmProbNudge({ mid, refReturn: r, beta: 0.12, vol: 0.015 });
    const f3 = bmProbNudge({ mid, refReturn: this.ethReturn, beta: 0.08, vol: 0.02 });
    const f4 = this.momentumProxy(mid, market); // volume/liquidity quality
    const f5 = this.meanReversion(mid);
    const f6 = this.timeDecayBias(market, mid);
    const f7 = this.yesNoConsistency(market, token, mid);
    const f8 = clamp(0.5 + r * 2, 0.05, 0.95); // raw crypto direction
    const f9 = this.liquidityConfidence(market, mid);
    const f10 = this.extremeFade(mid);
    const f11 = this.categoryBias(market, mid);
    const f12 = clamp(mid + (market.yesPrice + market.noPrice - 1) * -0.5, 0.02, 0.98);

    const weights = [0.22, 0.1, 0.06, 0.08, 0.07, 0.08, 0.1, 0.05, 0.08, 0.06, 0.05, 0.05];
    const feats = [f1, f2, f3, f4, f5, f6, f7, f8, f9, f10, f11, f12];
    const wsum = weights.reduce((a, b) => a + b, 0);
    let p = 0;
    for (let i = 0; i < feats.length; i++) p += feats[i] * weights[i];
    p /= wsum;
    return clamp(p, 0.02, 0.98);
  }

  private momentumProxy(mid: number, market: Market): number {
    const liq = market.liquidity ?? 0;
    const vol = market.volume ?? 0;
    const score = Math.log10(1 + vol) / 10 + Math.log10(1 + liq) / 12;
    return clamp(mid * (1 - 0.05) + 0.5 * 0.05 + score * 0.02, 0.02, 0.98);
  }

  private meanReversion(mid: number): number {
    // pull toward 0.5 slightly when extreme
    return clamp(mid + (0.5 - mid) * 0.08, 0.02, 0.98);
  }

  private timeDecayBias(market: Market, mid: number): number {
    if (!market.endDate) return mid;
    const end = Date.parse(market.endDate);
    if (!Number.isFinite(end)) return mid;
    const hours = (end - Date.now()) / 3_600_000;
    if (hours > 48) return mid;
    // near resolve: trust mid more, slight push away from 0.5 if already skewed
    const strength = clamp(1 - hours / 48, 0, 1);
    const pushed = mid + (mid - 0.5) * 0.1 * strength;
    return clamp(pushed, 0.02, 0.98);
  }

  private yesNoConsistency(market: Market, token: MarketToken, mid: number): number {
    const sum = market.yesPrice + market.noPrice;
    if (sum <= 0) return mid;
    // if sum > 1 overpriced both; fade slightly
    const adj = sum > 1.02 ? -0.02 : sum < 0.98 ? 0.02 : 0;
    return clamp(mid + adj, 0.02, 0.98);
  }

  private liquidityConfidence(market: Market, mid: number): number {
    const liq = market.liquidity ?? 0;
    if (liq < 100) return clamp(0.5 * mid + 0.25, 0.05, 0.95); // distrust thin books
    return mid;
  }

  private extremeFade(mid: number): number {
    if (mid > 0.92) return mid - 0.01;
    if (mid < 0.08) return mid + 0.01;
    return mid;
  }

  private categoryBias(market: Market, mid: number): number {
    const q = `${market.question} ${market.category ?? ''}`.toLowerCase();
    if (/crypto|btc|eth|bitcoin/.test(q)) {
      return clamp(mid + this.btcReturn * 1.5, 0.02, 0.98);
    }
    return mid;
  }
}
