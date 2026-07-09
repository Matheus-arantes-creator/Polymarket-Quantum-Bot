/**
 * Simple historical replay / Monte Carlo stress of EV filters.
 * Usage: npm run backtest
 */
import { env } from '../config/env.js';
import { expectedValue, kellySizeUsd, sharpeLike } from '../utils/math.js';
import { MarketScanner } from '../core/market-scanner.js';

async function main() {
  const scanner = new MarketScanner();
  console.log('Fetching live markets as proxy history snapshot…');
  const markets = await scanner.scanActive(40);
  await scanner.hydrateBooks(markets, 15);

  const results: number[] = [];
  let opportunities = 0;

  for (const m of markets) {
    const sum = m.yesPrice + m.noPrice;
    if (sum < env.ARB_TARGET_SUM) {
      opportunities += 1;
      const edge = 1 - sum; // theoretical full resolve edge if perfect
      const fee = (env.TAKER_FEE_BPS / 10_000) * sum + env.GAS_COST_USD_EST / 25;
      results.push(edge - fee);
    }

    // Convergence-style
    for (const t of m.tokens) {
      const p = t.price ?? 0.5;
      if (p >= env.CONVERGENCE_MIN_PROB && p <= env.CONVERGENCE_MAX_PROB) {
        const model = Math.min(0.99, p + 0.02); // assume small edge model
        const ev = expectedValue({
          modelProb: model,
          price: p,
          feeBps: env.TAKER_FEE_BPS,
          gasUsd: env.GAS_COST_USD_EST,
          sizeUsd: 10,
        });
        if (ev > 0) {
          opportunities += 1;
          const size = kellySizeUsd({
            bankroll: env.TOTAL_CAPITAL_USD,
            winProb: model,
            price: p,
            kellyFraction: env.KELLY_FRACTION,
            maxUsd: env.DEFAULT_MAX_POSITION_USD,
          });
          results.push(ev * size);
        }
      }
    }
  }

  // Monte Carlo noise
  const mc: number[] = [];
  for (let i = 0; i < 1000; i++) {
    let pnl = 0;
    for (const r of results) {
      const noise = (Math.random() - 0.5) * 0.02;
      pnl += r + noise;
    }
    mc.push(pnl);
  }
  mc.sort((a, b) => a - b);

  console.log('=== Backtest / Opportunity Scan ===');
  console.log('Markets scanned:', markets.length);
  console.log('Positive-EV style opportunities:', opportunities);
  console.log(
    'Sum theoretical edges (not guaranteed):',
    results.reduce((a, b) => a + b, 0).toFixed(4),
  );
  console.log('Sharpe-like on edges:', sharpeLike(results).toFixed(3));
  console.log('MC p5:', mc[Math.floor(mc.length * 0.05)]?.toFixed(4));
  console.log('MC p50:', mc[Math.floor(mc.length * 0.5)]?.toFixed(4));
  console.log('MC p95:', mc[Math.floor(mc.length * 0.95)]?.toFixed(4));
  console.log(
    '\nWARNING: This is NOT a guarantee of profit. Fees, competition, latency, and resolution risk dominate.',
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
