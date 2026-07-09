import { TradingEngine } from '../core/engine.js';
import { logger } from '../utils/logger.js';

/** One-shot review (for cron sidecars / manual) */
async function main() {
  const engine = new TradingEngine();
  // Lightweight: only optimizer path
  engine.strategies = (await import('../strategies/index.js')).buildStrategies(
    engine.scanner,
    engine.state,
    engine.signalGen,
  );
  const { SelfOptimizer } = await import('../ai/self-optimizer.js');
  const opt = new SelfOptimizer(engine.state, engine.strategies);
  const result = await opt.runReview();
  logger.info(result);
  console.log(result.summary);
  console.log(JSON.stringify(result.suggestions, null, 2));
  engine.state.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
