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
