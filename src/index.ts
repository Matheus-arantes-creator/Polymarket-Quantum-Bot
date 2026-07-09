import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import { TradingEngine } from './core/engine.js';
import { startDashboard } from './dashboard/server.js';

async function main() {
  logger.info(
    {
      dryRun: env.DRY_RUN,
      dataDir: env.DATA_DIR,
      capital: env.TOTAL_CAPITAL_USD,
      port: env.PORT,
    },
    'Starting Polymarket Quantum Bot',
  );

  if (env.KILL_SWITCH) {
    logger.warn('KILL_SWITCH=true at boot — engine will not place orders');
  }

  const engine = new TradingEngine();
  // Bind HTTP first so Render health checks / dashboard work even if scanner is slow
  const server = startDashboard(engine, env.PORT);
  // Don't block process boot forever if market APIs hang
  void engine.start().catch((e) => {
    logger.error({ err: String(e) }, 'engine.start failed');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown');
    try {
      await engine.stop();
    } catch (e) {
      logger.error({ err: String(e) }, 'shutdown engine error');
    }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 8000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error({ reason: String(reason) }, 'unhandledRejection');
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
