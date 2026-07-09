import express from 'express';
import cors from 'cors';
import type { TradingEngine } from '../core/engine.js';
import { env } from '../config/env.js';
import { runtime, type SizeMode } from '../config/runtime.js';
import { childLogger } from '../utils/logger.js';

const log = childLogger('dashboard');

export function createDashboard(engine: TradingEngine) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      dryRun: env.DRY_RUN,
      killSwitch: engine.risk.isKilled(),
      ticks: engine.ticks,
      lastTickAt: engine.lastTickAt,
      uptime: process.uptime(),
    });
  });

  app.get('/api/snapshot', (_req, res) => {
    res.json(engine.snapshot());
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
    res.type('html').send(dashboardHtml());
  });

  return app;
}

export function startDashboard(engine: TradingEngine, port = env.PORT) {
  const app = createDashboard(engine);
  const server = app.listen(port, () => {
    log.info({ port }, 'Dashboard listening');
  });
  return server;
}

function dashboardHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Polymarket Quantum Bot</title>
  <style>
    :root {
      --bg: #0b0f14;
      --card: #121821;
      --border: #1e2a3a;
      --text: #e7eef7;
      --muted: #8aa0b5;
      --accent: #3dffa8;
      --warn: #ffc14d;
      --danger: #ff5c7a;
      --blue: #5bb8ff;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif;
      background: radial-gradient(1200px 600px at 10% -10%, #132033 0%, var(--bg) 55%);
      color: var(--text); min-height: 100vh;
    }
    header {
      display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between;
      padding: 16px 20px; border-bottom: 1px solid var(--border);
      backdrop-filter: blur(8px); position: sticky; top: 0; background: rgba(11,15,20,.85); z-index: 10;
    }
    h1 { font-size: 1.1rem; margin: 0; letter-spacing: .02em; }
    .badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px;
      font-size: 12px; border: 1px solid var(--border); color: var(--muted);
    }
    .badge.on { color: var(--accent); border-color: rgba(61,255,168,.35); }
    .badge.warn { color: var(--warn); border-color: rgba(255,193,77,.35); }
    .badge.danger { color: var(--danger); border-color: rgba(255,92,122,.35); }
    main { padding: 16px 20px 40px; max-width: 1400px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 12px; }
    .card {
      background: linear-gradient(180deg, rgba(255,255,255,.02), transparent), var(--card);
      border: 1px solid var(--border); border-radius: 14px; padding: 14px;
    }
    .span-3 { grid-column: span 3; }
    .span-4 { grid-column: span 4; }
    .span-6 { grid-column: span 6; }
    .span-8 { grid-column: span 8; }
    .span-12 { grid-column: span 12; }
    @media (max-width: 960px) {
      .span-3, .span-4, .span-6, .span-8 { grid-column: span 12; }
    }
    .metric { font-size: 1.6rem; font-weight: 700; }
    .metric.pos { color: var(--accent); }
    .metric.neg { color: var(--danger); }
    .label { color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: .06em; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; }
    button {
      background: #1a2736; color: var(--text); border: 1px solid var(--border);
      border-radius: 10px; padding: 8px 12px; cursor: pointer; font-weight: 600;
    }
    button:hover { border-color: var(--blue); }
    button.danger { background: rgba(255,92,122,.12); border-color: rgba(255,92,122,.4); color: #ffb3c0; }
    button.ok { background: rgba(61,255,168,.1); border-color: rgba(61,255,168,.35); color: var(--accent); }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
    .muted { color: var(--muted); }
    pre {
      white-space: pre-wrap; background: #0a1018; border: 1px solid var(--border);
      border-radius: 10px; padding: 10px; max-height: 220px; overflow: auto; font-size: 12px;
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>⚡ Polymarket Quantum Bot</h1>
      <div class="muted mono" id="sub">loading…</div>
    </div>
    <div class="actions">
      <span class="badge" id="mode">MODE</span>
      <span class="badge" id="kill">KILL</span>
      <button class="danger" onclick="setKill(true)">Kill Switch</button>
      <button class="ok" onclick="setKill(false)">Resume</button>
      <button onclick="runReview()">Force Review</button>
    </div>
  </header>
  <main>
    <div class="grid">
      <div class="card span-3"><div class="label">Total PnL</div><div class="metric" id="pnl">—</div></div>
      <div class="card span-3"><div class="label">Daily PnL</div><div class="metric" id="dpnl">—</div></div>
      <div class="card span-3"><div class="label">Capital</div><div class="metric" id="cap">—</div></div>
      <div class="card span-3"><div class="label">Ticks</div><div class="metric" id="ticks">—</div></div>

      <div class="card span-8">
        <div class="label">Strategies</div>
        <table>
          <thead><tr><th>ID</th><th>PnL</th><th>Daily</th><th>Trades</th><th>Mult</th><th>Status</th><th></th></tr></thead>
          <tbody id="strats"></tbody>
        </table>
      </div>
      <div class="card span-4">
        <div class="label">Alerts</div>
        <div id="alerts" class="mono muted">—</div>
      </div>

      <div class="card span-6">
        <div class="label">Recent Trades</div>
        <table>
          <thead><tr><th>Time</th><th>Strat</th><th>Side</th><th>Px</th><th>Sz</th><th>Reason</th></tr></thead>
          <tbody id="trades"></tbody>
        </table>
      </div>
      <div class="card span-6">
        <div class="label">Positions</div>
        <table>
          <thead><tr><th>Strat</th><th>Token</th><th>Shares</th><th>Avg</th><th>Realized</th></tr></thead>
          <tbody id="pos"></tbody>
        </table>
      </div>

      <div class="card span-6">
        <div class="label">Top Markets (scan)</div>
        <table>
          <thead><tr><th>Question</th><th>Yes</th><th>No</th><th>Vol</th></tr></thead>
          <tbody id="mkts"></tbody>
        </table>
      </div>
      <div class="card span-6">
        <div class="label">Latest AI / Self Review</div>
        <pre id="review">No review yet</pre>
      </div>
    </div>
  </main>
  <script>
    const $ = (id) => document.getElementById(id);
    const fmt = (n) => (n == null || Number.isNaN(n) ? '—' : (n >= 0 ? '+' : '') + Number(n).toFixed(2));
    const money = (n) => '$' + Number(n || 0).toFixed(2);

    async function refresh() {
      const r = await fetch('/api/snapshot');
      const d = await r.json();
      $('sub').textContent = 'last tick ' + (d.lastTickAt ? new Date(d.lastTickAt).toLocaleTimeString() : '—')
        + (d.lastError ? ' | err: ' + d.lastError : '');
      $('mode').textContent = d.dryRun ? 'PAPER / DRY_RUN' : 'LIVE';
      $('mode').className = 'badge ' + (d.dryRun ? 'warn' : 'on');
      $('kill').textContent = d.killSwitch ? 'KILL ON' : 'KILL OFF';
      $('kill').className = 'badge ' + (d.killSwitch ? 'danger' : 'on');
      const pnlEl = $('pnl');
      pnlEl.textContent = money(d.totalPnl);
      pnlEl.className = 'metric ' + (d.totalPnl >= 0 ? 'pos' : 'neg');
      const dEl = $('dpnl');
      dEl.textContent = money(d.dailyPnl);
      dEl.className = 'metric ' + (d.dailyPnl >= 0 ? 'pos' : 'neg');
      $('cap').textContent = money(d.totalCapital);
      $('ticks').textContent = String(d.ticks || 0);

      $('strats').innerHTML = (d.strategies || []).map(s => \`
        <tr>
          <td class="mono">\${s.strategyId}</td>
          <td>\${fmt(s.realizedPnl + (s.unrealizedPnl||0))}</td>
          <td>\${fmt(s.dailyPnl)}</td>
          <td>\${s.tradeCount}</td>
          <td>\${Number(s.sizeMultiplier||1).toFixed(2)}x</td>
          <td>\${s.paused ? 'paused' : 'active'}</td>
          <td><button onclick="toggle('\${s.strategyId}', \${!!!s.paused})">\${s.paused ? 'Unpause' : 'Pause'}</button></td>
        </tr>\`).join('') || '<tr><td colspan="7" class="muted">No strategy state yet</td></tr>';

      $('trades').innerHTML = (d.trades || []).slice(0, 20).map(t => \`
        <tr>
          <td class="mono">\${new Date(t.ts).toLocaleTimeString()}</td>
          <td>\${t.strategyId}</td>
          <td>\${t.side}</td>
          <td>\${Number(t.price).toFixed(3)}</td>
          <td>\${Number(t.size).toFixed(2)}</td>
          <td class="muted">\${(t.reason||'').slice(0,80)}</td>
        </tr>\`).join('') || '<tr><td colspan="6" class="muted">No trades</td></tr>';

      $('pos').innerHTML = (d.positions || []).filter(p => p.shares > 0).map(p => \`
        <tr>
          <td>\${p.strategyId}</td>
          <td class="mono">\${String(p.tokenId).slice(0,10)}…</td>
          <td>\${Number(p.shares).toFixed(2)}</td>
          <td>\${Number(p.avgPrice).toFixed(3)}</td>
          <td>\${fmt(p.realizedPnl)}</td>
        </tr>\`).join('') || '<tr><td colspan="5" class="muted">Flat</td></tr>';

      $('mkts').innerHTML = (d.markets || []).slice(0, 12).map(m => \`
        <tr>
          <td>\${(m.question||'').slice(0,70)}</td>
          <td>\${Number(m.yes).toFixed(2)}</td>
          <td>\${Number(m.no).toFixed(2)}</td>
          <td class="muted">\${Number(m.volume||0).toFixed(0)}</td>
        </tr>\`).join('') || '<tr><td colspan="4" class="muted">Waiting for scan…</td></tr>';

      $('alerts').innerHTML = (d.alerts || []).slice(0, 12).map(a =>
        \`<div>[\${new Date(a.ts).toLocaleTimeString()}] <b>\${a.level}</b> \${a.message}</div>\`
      ).join('') || 'No alerts';

      $('review').textContent = d.review
        ? (d.review.summary || JSON.stringify(d.review.suggestions, null, 2)).slice(0, 4000)
        : 'No review yet';
    }

    async function setKill(on) {
      await fetch('/api/kill', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });
      refresh();
    }
    async function toggle(id, paused) {
      await fetch('/api/strategy/' + id + '/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paused }) });
      refresh();
    }
    async function runReview() {
      $('review').textContent = 'Running…';
      const r = await fetch('/api/review', { method: 'POST' });
      const d = await r.json();
      $('review').textContent = (d.summary || '').slice(0, 4000);
      refresh();
    }
    refresh();
    setInterval(refresh, 4000);
  </script>
</body>
</html>`;
}
