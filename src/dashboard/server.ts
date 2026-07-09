import express from 'express';
import cors from 'cors';
import type { TradingEngine } from '../core/engine.js';
import { env } from '../config/env.js';
import { runtime, type SizeMode } from '../config/runtime.js';
import { childLogger } from '../utils/logger.js';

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
    res.type('html').send(dashboardHtml(engine));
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

function dashboardHtml(engine: TradingEngine): string {
  // First paint without waiting for client JS (helps when free tier is flaky)
  let snap: ReturnType<TradingEngine['snapshot']> | null = null;
  try {
    snap = engine.snapshot();
  } catch {
    snap = null;
  }

  const boot = snap
    ? {
        dryRun: snap.dryRun,
        ticks: snap.ticks,
        totalPnl: snap.totalPnl,
        totalCapital: snap.totalCapital,
        strategies: (snap.strategies || []).length,
        trades: (snap.trades || []).length,
        markets: (snap.markets || []).length,
      }
    : { dryRun: env.DRY_RUN, ticks: 0, totalPnl: 0, totalCapital: env.TOTAL_CAPITAL_USD, strategies: 0, trades: 0, markets: 0 };

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Polymarket Quantum Bot</title>
  <style>
    :root {
      --bg: #0b0f14; --card: #121821; --border: #1e2a3a; --text: #e7eef7;
      --muted: #8aa0b5; --accent: #3dffa8; --warn: #ffc14d; --danger: #ff5c7a;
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
      position: sticky; top: 0; background: rgba(11,15,20,.92); z-index: 10;
    }
    h1 { font-size: 1.15rem; margin: 0; }
    .muted { color: var(--muted); } .mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
    .badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px;
      font-size: 12px; border: 1px solid var(--border); color: var(--muted);
    }
    .badge.on { color: var(--accent); border-color: rgba(61,255,168,.35); }
    .badge.warn { color: var(--warn); border-color: rgba(255,193,77,.35); }
    .badge.danger { color: var(--danger); border-color: rgba(255,92,122,.35); }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button, .btn {
      background: #1a2433; color: var(--text); border: 1px solid var(--border);
      border-radius: 10px; padding: 8px 12px; cursor: pointer; font-size: 13px;
    }
    button.danger { border-color: rgba(255,92,122,.4); color: var(--danger); }
    button.ok { border-color: rgba(61,255,168,.35); color: var(--accent); }
    main { padding: 16px 20px 40px; max-width: 1400px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 12px; }
    .card {
      background: linear-gradient(180deg, #141b25, var(--card));
      border: 1px solid var(--border); border-radius: 14px; padding: 14px;
      grid-column: span 12;
    }
    @media (min-width: 900px) {
      .span-3 { grid-column: span 3; } .span-4 { grid-column: span 4; }
      .span-6 { grid-column: span 6; } .span-8 { grid-column: span 8; }
    }
    .label { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin-bottom: 8px; }
    .metric { font-size: 1.6rem; font-weight: 700; }
    .pos { color: var(--accent); } .neg { color: var(--danger); }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; }
    pre { white-space: pre-wrap; word-break: break-word; color: var(--muted); font-size: 12px; margin: 0; max-height: 280px; overflow: auto; }
    input[type=number] {
      width: 72px; background: #0a1018; color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 6px 8px;
    }
    #err { color: var(--danger); font-size: 12px; min-height: 1.2em; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>⚡ Polymarket Quantum Bot</h1>
      <div class="muted mono" id="sub">boot · ticks=${esc(boot.ticks)} · markets=${esc(boot.markets)}</div>
      <div id="err"></div>
    </div>
    <div class="actions">
      <span class="badge ${boot.dryRun ? 'warn' : 'on'}" id="mode">${boot.dryRun ? 'PAPER / DRY_RUN' : 'LIVE'}</span>
      <span class="badge on" id="kill">KILL OFF</span>
      <label class="badge">Order $
        <input id="orderSize" type="number" min="1" step="0.5" value="${esc(runtime.orderSizeUsd)}" />
      </label>
      <button class="ok" id="btnSize">Set Size</button>
      <button class="danger" id="btnKill">Kill Switch</button>
      <button class="ok" id="btnResume">Resume</button>
      <button id="btnReview">Force Review</button>
    </div>
  </header>
  <main>
    <div class="grid">
      <div class="card span-3"><div class="label">Total PnL</div><div class="metric" id="pnl">${esc(Number(boot.totalPnl).toFixed(2))}</div></div>
      <div class="card span-3"><div class="label">Daily PnL</div><div class="metric" id="dpnl">0.00</div></div>
      <div class="card span-3"><div class="label">Capital</div><div class="metric" id="cap">$${esc(boot.totalCapital)}</div></div>
      <div class="card span-3"><div class="label">Ticks</div><div class="metric" id="ticks">${esc(boot.ticks)}</div></div>

      <div class="card span-8">
        <div class="label">Strategies</div>
        <table>
          <thead><tr><th>ID</th><th>PnL</th><th>Daily</th><th>Trades</th><th>Mult</th><th>Status</th><th></th></tr></thead>
          <tbody id="strats"><tr><td colspan="7" class="muted">loading…</td></tr></tbody>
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
          <tbody id="trades"><tr><td colspan="6" class="muted">loading…</td></tr></tbody>
        </table>
      </div>
      <div class="card span-6">
        <div class="label">Positions</div>
        <table>
          <thead><tr><th>Strat</th><th>Token</th><th>Shares</th><th>Avg</th><th>Realized</th></tr></thead>
          <tbody id="pos"><tr><td colspan="5" class="muted">loading…</td></tr></tbody>
        </table>
      </div>

      <div class="card span-6">
        <div class="label">Top Markets (scan)</div>
        <table>
          <thead><tr><th>Question</th><th>Yes</th><th>No</th><th>Vol</th></tr></thead>
          <tbody id="mkts"><tr><td colspan="4" class="muted">loading…</td></tr></tbody>
        </table>
      </div>
      <div class="card span-6">
        <div class="label">Latest AI / Self Review</div>
        <pre id="review">No review yet</pre>
      </div>
    </div>
  </main>
  <script>
(function () {
  function $(id) { return document.getElementById(id); }
  function fmt(n) {
    if (n == null || Number.isNaN(Number(n))) return '—';
    n = Number(n);
    return (n >= 0 ? '+' : '') + n.toFixed(2);
  }
  function money(n) { return '$' + Number(n || 0).toFixed(2); }
  function setErr(msg) { var el = $('err'); if (el) el.textContent = msg || ''; }

  function row(cells) {
    return '<tr>' + cells.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
  }

  async function refresh() {
    try {
      var r = await fetch('/api/snapshot', { cache: 'no-store' });
      if (!r.ok) throw new Error('snapshot HTTP ' + r.status);
      var d = await r.json();
      setErr('');

      $('sub').textContent = 'last tick ' + (d.lastTickAt ? new Date(d.lastTickAt).toLocaleTimeString() : '—')
        + ' · order $' + ((d.orderSizing && d.orderSizing.orderSizeUsd) || '?')
        + (d.lastError ? ' | err: ' + d.lastError : '');
      $('mode').textContent = d.dryRun ? 'PAPER / DRY_RUN' : 'LIVE';
      $('mode').className = 'badge ' + (d.dryRun ? 'warn' : 'on');
      $('kill').textContent = d.killSwitch ? 'KILL ON' : 'KILL OFF';
      $('kill').className = 'badge ' + (d.killSwitch ? 'danger' : 'on');
      $('pnl').textContent = money(d.totalPnl);
      $('pnl').className = 'metric ' + (d.totalPnl >= 0 ? 'pos' : 'neg');
      $('dpnl').textContent = money(d.dailyPnl);
      $('dpnl').className = 'metric ' + (d.dailyPnl >= 0 ? 'pos' : 'neg');
      $('cap').textContent = money(d.totalCapital);
      $('ticks').textContent = String(d.ticks || 0);
      if (d.orderSizing && $('orderSize')) $('orderSize').value = d.orderSizing.orderSizeUsd;

      var strats = d.strategies || [];
      $('strats').innerHTML = strats.length ? strats.map(function (s) {
        var id = s.strategyId || s.id || '?';
        var pnl = Number(s.realizedPnl || 0) + Number(s.unrealizedPnl || 0);
        var btn = '<button data-toggle="' + id + '" data-paused="' + (!s.paused) + '">' + (s.paused ? 'Unpause' : 'Pause') + '</button>';
        return row([
          '<span class="mono">' + id + '</span>',
          fmt(pnl),
          fmt(s.dailyPnl),
          String(s.tradeCount || 0),
          Number(s.sizeMultiplier || 1).toFixed(2) + 'x',
          s.paused ? 'paused' : 'active',
          btn
        ]);
      }).join('') : row(['<span class="muted">No strategy state yet</span>']);

      var trades = d.trades || [];
      $('trades').innerHTML = trades.length ? trades.slice(0, 20).map(function (t) {
        return row([
          '<span class="mono">' + new Date(t.ts).toLocaleTimeString() + '</span>',
          t.strategyId || '',
          t.side || '',
          Number(t.price).toFixed(3),
          Number(t.size).toFixed(2),
          '<span class="muted">' + String(t.reason || '').slice(0, 80) + '</span>'
        ]);
      }).join('') : row(['<span class="muted">No trades</span>']);

      var pos = (d.positions || []).filter(function (p) { return Number(p.shares) > 0; });
      $('pos').innerHTML = pos.length ? pos.map(function (p) {
        return row([
          p.strategyId || '',
          '<span class="mono">' + String(p.tokenId).slice(0, 10) + '…</span>',
          Number(p.shares).toFixed(2),
          Number(p.avgPrice).toFixed(3),
          fmt(p.realizedPnl)
        ]);
      }).join('') : row(['<span class="muted">Flat</span>']);

      var mkts = d.markets || [];
      $('mkts').innerHTML = mkts.length ? mkts.slice(0, 12).map(function (m) {
        return row([
          String(m.question || '').slice(0, 70),
          Number(m.yes).toFixed(2),
          Number(m.no).toFixed(2),
          '<span class="muted">' + Number(m.volume || 0).toFixed(0) + '</span>'
        ]);
      }).join('') : row(['<span class="muted">Waiting for scan…</span>']);

      var alerts = d.alerts || [];
      $('alerts').innerHTML = alerts.length ? alerts.slice(0, 12).map(function (a) {
        return '<div>[' + new Date(a.ts).toLocaleTimeString() + '] <b>' + a.level + '</b> ' + a.message + '</div>';
      }).join('') : 'No alerts';

      $('review').textContent = d.review
        ? String(d.review.summary || JSON.stringify(d.review.suggestions, null, 2)).slice(0, 4000)
        : 'No review yet';
    } catch (e) {
      setErr('UI refresh failed: ' + (e && e.message ? e.message : e));
    }
  }

  async function setKill(on) {
    await fetch('/api/kill', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: on }) });
    refresh();
  }
  async function setSize() {
    var v = Number($('orderSize').value);
    if (!v || v <= 0) return setErr('Order size must be > 0');
    await fetch('/api/sizing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderSizeUsd: v }) });
    refresh();
  }
  async function runReview() {
    $('review').textContent = 'Running…';
    try {
      var r = await fetch('/api/review', { method: 'POST' });
      var d = await r.json();
      $('review').textContent = String(d.summary || JSON.stringify(d)).slice(0, 4000);
    } catch (e) {
      $('review').textContent = String(e);
    }
    refresh();
  }

  $('btnKill').onclick = function () { setKill(true); };
  $('btnResume').onclick = function () { setKill(false); };
  $('btnSize').onclick = setSize;
  $('btnReview').onclick = runReview;
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    var id = t.getAttribute('data-toggle');
    if (!id) return;
    var paused = t.getAttribute('data-paused') === 'true';
    fetch('/api/strategy/' + encodeURIComponent(id) + '/pause', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paused: paused })
    }).then(refresh);
  });

  refresh();
  setInterval(refresh, 4000);
})();
  </script>
</body>
</html>`;
}
