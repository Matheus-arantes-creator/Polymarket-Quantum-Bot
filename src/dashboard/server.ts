import express from 'express';
import cors from 'cors';
import type { TradingEngine } from '../core/engine.js';
import { env, liveReadiness } from '../config/env.js';
import { runtime, type SizeMode } from '../config/runtime.js';
import { childLogger } from '../utils/logger.js';
import { deskHtml } from './desk-html.js';

const log = childLogger('dashboard');

function healthPayload(engine: TradingEngine) {
  return {
    ok: true,
    service: 'polymarket-quantum-bot',
    dryRun: env.DRY_RUN,
    killSwitch: engine.risk.isKilled(),
    ticks: engine.ticks,
    lastTickAt: engine.lastTickAt,
    uptime: process.uptime(),
    orderSizeUsd: runtime.orderSizeUsd,
  };
}

export function createDashboard(engine: TradingEngine) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Render / load balancers probe these — keep them cheap and always 200 when process is up
  const health = (_req: express.Request, res: express.Response) => {
    res.status(200).json(healthPayload(engine));
  };
  app.get('/health', health);
  app.get('/healthz', health);
  app.get('/api/health', health);
  app.head('/health', (_req, res) => res.status(200).end());

  app.get('/api/snapshot', (_req, res) => {
    res.json(engine.snapshot());
  });

  app.get('/api/audit', (_req, res) => {
    const r1 = (x: unknown) => {
      const n = Number(x);
      return Number.isFinite(n) ? Math.round(n * 10) / 10 : n;
    };

    const snap = engine.snapshot() as Record<string, unknown>;
    const lat = (snap.latency || {}) as Record<string, unknown>;
    const ex = (snap.executor || {}) as Record<string, unknown>;
    const ready = liveReadiness();
    const trades = (snap.trades as unknown[]) || [];
    const positions = ((snap.positions as Array<{ shares?: number }>) || []).filter((p) => Number(p.shares) > 0);
    const kpis = {
      timestamp: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime()),
      mode: env.DRY_RUN ? 'PAPER' : 'LIVE',
      canTradeLive: ready.canTradeLive,
      blockers: ready.blockers,
      capitalUsd: snap.totalCapital,
      orderSizeUsd: runtime.orderSizeUsd,
      totalPnl: snap.totalPnl,
      dailyPnl: snap.dailyPnl,
      ticks: snap.ticks,
      lastTickAt: snap.lastTickAt,
      lastTickAgeMs: snap.lastTickAt ? Date.now() - Number(snap.lastTickAt) : null,
      lastSignals: snap.lastSignals,
      lastExecuted: snap.lastExecuted,
      strategiesActive: ((snap.strategies as unknown[]) || []).length,
      openPositions: positions.length,
      tradesLogged: trades.length,
      paperTrades: trades.filter((x: any) => x && x.dryRun).length,
      liveTrades: trades.filter((x: any) => x && !x.dryRun).length,
      marketsScanned: ((snap.markets as unknown[]) || []).length,
      latency: {
        hotLoopMs: r1(lat.tickIntervalMs),
        tickDurationMs: r1(lat.tickMs),
        tickDurationUs: lat.tickUs,
        gammaMs: r1(lat.gammaMs),
        bookMs: r1(lat.bookMs),
        orderRttMs: r1(lat.orderMs),
        wsAgeMs: r1(lat.wsAgeMs),
        bookSource: lat.bookSource,
        wsConnected: lat.wsConnected,
        wsMessages: lat.wsMessages,
        wsKicks: lat.wsKicks,
      },
      executor: {
        mode: (ex as any).mode,
        wallet: (ex as any).wallet,
        ready: (ex as any).ready,
        liveInitError: (ex as any).liveInitError,
      },
      killSwitch: snap.killSwitch,
      lastError: snap.lastError,
      auditUrls: {
        health: '/healthz',
        ready: '/api/ready',
        snapshot: '/api/snapshot',
        sizing: '/api/sizing',
        audit: '/api/audit',
      },
    };
    res.json(kpis);
  });

  app.get('/api/ready', (_req, res) => {
    const r = liveReadiness();
    const snap = engine.snapshot() as { latency?: Record<string, unknown>; executor?: unknown };
    res.status(r.canTradeLive ? 200 : 503).json({
      ...r,
      ticks: engine.ticks,
      lastTickAt: engine.lastTickAt,
      latency: snap.latency,
      executor: snap.executor,
      orderSizeUsd: runtime.orderSizeUsd,
    });
  });

  app.post('/api/kill', (req, res) => {
    const on = req.body?.on !== false;
    engine.risk.setKillSwitch(on);
    engine.state.addAlert('critical', `Kill switch ${on ? 'ON' : 'OFF'} via dashboard`);
    res.json({ killSwitch: engine.risk.isKilled() });
  });

  app.post('/api/strategy/:id/pause', (req, res) => {
    const s = engine.strategies.find((x) => x.id === req.params.id);
    if (!s) {
      res.status(404).json({ error: 'not found' });
      return;
    }
    const paused = req.body?.paused !== false;
    s.setPaused(paused);
    res.json({ id: s.id, paused });
  });

  app.post('/api/strategy/:id/config', (req, res) => {
    const s = engine.strategies.find((x) => x.id === req.params.id);
    if (!s) {
      res.status(404).json({ error: 'not found' });
      return;
    }
    s.updateConfig(req.body ?? {});
    res.json(s.getConfig());
  });

  app.get('/api/sizing', (_req, res) => {
    res.json(runtime.snapshot());
  });

  app.post('/api/sizing', (req, res) => {
    const body = req.body ?? {};
    if (body.orderSizeUsd != null) {
      const n = Number(body.orderSizeUsd);
      if (!Number.isFinite(n) || n <= 0) {
        res.status(400).json({ error: 'orderSizeUsd must be a positive number' });
        return;
      }
      runtime.setOrderSizeUsd(n);
    }
    if (body.maxOrderUsd != null) {
      const n = Number(body.maxOrderUsd);
      if (Number.isFinite(n) && n > 0) runtime.setMaxOrderUsd(n);
    }
    if (body.sizeMode === 'fixed' || body.sizeMode === 'kelly') {
      runtime.setSizeMode(body.sizeMode as SizeMode);
    }
    engine.state.addAlert('info', `Order size set to $${runtime.orderSizeUsd} mode=${runtime.sizeMode}`);
    res.json(runtime.snapshot());
  });

  app.post('/api/review', async (_req, res) => {
    if (!engine.optimizer) {
      res.status(400).json({ error: 'no optimizer' });
      return;
    }
    const r = await engine.optimizer.runReview();
    res.json(r);
  });

  app.get('/', (_req, res) => {
    res.type('html').send(deskHtml(engine));
  });

  return app;
}

export function startDashboard(engine: TradingEngine, port = env.PORT) {
  const app = createDashboard(engine);
  // 0.0.0.0 required on Render/Docker (not only localhost)
  const host = process.env.HOST || '0.0.0.0';
  const server = app.listen(port, host, () => {
    log.info({ port, host }, 'Dashboard listening');
  });
  return server;
}

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
