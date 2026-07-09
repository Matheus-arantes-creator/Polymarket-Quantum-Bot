import { env } from './env.js';
import { clamp } from '../utils/math.js';

/**
 * Runtime knobs you can change without restart (dashboard / API / Telegram).
 * ORDER_SIZE_USD is the primary "how much $ per real Polymarket order" control.
 */
export type SizeMode = 'fixed' | 'kelly';

class RuntimeConfig {
  /** USD notional per order (you set this for live Polymarket) */
  orderSizeUsd = env.ORDER_SIZE_USD;
  /** Cap for any single order after multipliers */
  maxOrderUsd = env.MAX_ORDER_USD;
  /** fixed = always ORDER_SIZE_USD; kelly = Kelly then clamp to order size band */
  sizeMode: SizeMode = env.SIZE_MODE;
  /** Minimum order notional */
  minOrderUsd = env.MIN_ORDER_USD;

  setOrderSizeUsd(v: number): number {
    this.orderSizeUsd = clamp(v, this.minOrderUsd, this.maxOrderUsd);
    return this.orderSizeUsd;
  }

  setMaxOrderUsd(v: number): number {
    this.maxOrderUsd = Math.max(this.minOrderUsd, v);
    if (this.orderSizeUsd > this.maxOrderUsd) this.orderSizeUsd = this.maxOrderUsd;
    return this.maxOrderUsd;
  }

  setSizeMode(mode: SizeMode): SizeMode {
    this.sizeMode = mode === 'kelly' ? 'kelly' : 'fixed';
    return this.sizeMode;
  }

  /**
   * Resolve final order USD for a signal.
   * - fixed: use orderSizeUsd * sizeMultiplier (capped)
   * - kelly: use Kelly suggestion but never above orderSizeUsd * mult, never above max
   */
  resolveOrderUsd(opts: {
    kellyUsd?: number;
    sizeMultiplier?: number;
  }): number {
    const mult = Math.max(0.1, opts.sizeMultiplier ?? 1);
    if (this.sizeMode === 'fixed') {
      return clamp(this.orderSizeUsd * mult, this.minOrderUsd, this.maxOrderUsd);
    }
    const kelly = opts.kellyUsd ?? this.orderSizeUsd;
    // Kelly proposes size, but hard-cap at user order size * mult
    return clamp(Math.min(kelly, this.orderSizeUsd * mult), this.minOrderUsd, this.maxOrderUsd);
  }

  snapshot() {
    return {
      orderSizeUsd: this.orderSizeUsd,
      maxOrderUsd: this.maxOrderUsd,
      minOrderUsd: this.minOrderUsd,
      sizeMode: this.sizeMode,
      dryRun: env.DRY_RUN,
      totalCapitalUsd: env.TOTAL_CAPITAL_USD,
    };
  }
}

export const runtime = new RuntimeConfig();
