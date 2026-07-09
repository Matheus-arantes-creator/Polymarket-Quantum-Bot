import type { TradingEngine } from '../core/engine.js';
import { env } from '../config/env.js';
import { runtime } from '../config/runtime.js';
import { liveReadiness } from '../config/env.js';

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Live trading-desk SPA (no placeholders — bootstrapped from real engine snapshot). */
export function deskHtml(engine: TradingEngine): string {
  let snap: ReturnType<TradingEngine['snapshot']> | null = null;
  try {
    snap = engine.snapshot();
  } catch {
    snap = null;
  }
  const ready = liveReadiness();
  const ex = engine.executor.getStatus();
  const modeLive = Boolean(snap && !snap.dryRun && ready.canTradeLive);
  const boot = {
    dryRun: snap?.dryRun ?? env.DRY_RUN,
    ticks: snap?.ticks ?? 0,
    totalPnl: snap?.totalPnl ?? 0,
    dailyPnl: snap?.dailyPnl ?? 0,
    totalCapital: snap?.totalCapital ?? env.TOTAL_CAPITAL_USD,
    markets: snap?.markets?.length ?? 0,
    orderSize: runtime.orderSizeUsd,
    tickMs: (snap as { latency?: { tickMs?: number } } | null)?.latency?.tickMs ?? 0,
    gammaMs: (snap as { latency?: { gammaMs?: number } } | null)?.latency?.gammaMs ?? 0,
    bookMs: (snap as { latency?: { bookMs?: number } } | null)?.latency?.bookMs ?? 0,
    orderMs: ex.lastOrderLatencyMs,
    blockers: ready.blockers,
    wallet: ex.wallet,
    canLive: ready.canTradeLive,
  };

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Quantum Desk · Polymarket</title>
<style>
:root{
  --bg:#070b10; --panel:#0d141c; --panel2:#111a24; --line:#1c2a3a;
  --text:#e8f0f7; --muted:#7f96ad; --green:#2dff9a; --red:#ff4d6d;
  --amber:#ffc857; --blue:#4db7ff; --cyan:#3de7ff;
  --glow:0 0 24px rgba(45,255,154,.12);
}
*{box-sizing:border-box}
body{margin:0;font-family:ui-sans-serif,system-ui,Segoe UI,Roboto,sans-serif;background:
  radial-gradient(900px 400px at 10% -10%,#122033 0%,transparent 55%),
  radial-gradient(700px 300px at 90% 0%,#1a1020 0%,transparent 50%),
  var(--bg);color:var(--text);min-height:100vh}
.top{
  display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;justify-content:space-between;
  padding:12px 16px;border-bottom:1px solid var(--line);
  background:rgba(7,11,16,.9);backdrop-filter:blur(10px);position:sticky;top:0;z-index:20
}
.brand{display:flex;flex-direction:column;gap:2px}
.brand h1{margin:0;font-size:1.05rem;letter-spacing:.04em}
.sub{font-family:ui-monospace,Consolas,monospace;font-size:11px;color:var(--muted)}
.pulse{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--green);box-shadow:0 0 10px var(--green);margin-right:6px;animation:p 1.2s infinite}
.pulse.dead{background:var(--red);box-shadow:0 0 10px var(--red);animation:none}
@keyframes p{0%,100%{opacity:1}50%{opacity:.35}}
.badges{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.b{font-size:11px;padding:4px 9px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}
.b.live{color:var(--green);border-color:rgba(45,255,154,.4);box-shadow:var(--glow)}
.b.paper{color:var(--amber);border-color:rgba(255,200,87,.35)}
.b.kill{color:var(--red);border-color:rgba(255,77,109,.4)}
.actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
button,input[type=number]{
  background:#0a121a;color:var(--text);border:1px solid var(--line);border-radius:10px;
  padding:8px 11px;font-size:12px
}
button{cursor:pointer}
button:hover{border-color:#2a3d52}
button.ok{color:var(--green);border-color:rgba(45,255,154,.35)}
button.danger{color:var(--red);border-color:rgba(255,77,109,.4)}
input[type=number]{width:70px}
main{padding:14px 16px 36px;max-width:1480px;margin:0 auto}
.lat{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-bottom:12px
}
.lat .c{background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:12px;padding:10px 12px}
.lat .k{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
.lat .v{font-family:ui-monospace,Consolas,monospace;font-size:1.15rem;margin-top:4px;color:var(--cyan)}
.grid{display:grid;grid-template-columns:repeat(12,1fr);gap:10px}
.card{
  grid-column:span 12;background:linear-gradient(165deg,rgba(20,30,42,.95),var(--panel));
  border:1px solid var(--line);border-radius:14px;padding:12px 14px
}
@media(min-width:900px){
  .s3{grid-column:span 3}.s4{grid-column:span 4}.s6{grid-column:span 6}.s8{grid-column:span 8}
}
.lbl{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted);margin-bottom:6px}
.metric{font-size:1.55rem;font-weight:700}
.pos{color:var(--green)}.neg{color:var(--red)}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{text-align:left;padding:7px 5px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.06em}
.mono{font-family:ui-monospace,Consolas,monospace;font-size:11px}
.muted{color:var(--muted)}
#err{color:var(--red);font-size:12px;min-height:1em}
.tape td{font-family:ui-monospace,Consolas,monospace;font-size:11px}
.blockers{color:var(--amber);font-size:11px;margin-top:4px}
pre{margin:0;white-space:pre-wrap;color:var(--muted);font-size:11px;max-height:260px;overflow:auto}
.footer{margin-top:14px;font-size:11px;color:var(--muted)}
</style>
</head>
<body>
<div class="top">
  <div class="brand">
    <h1><span class="pulse" id="pulse"></span>QUANTUM DESK · POLYMARKET CLOB</h1>
    <div class="sub" id="sub">boot · ticks=${esc(boot.ticks)} · markets=${esc(boot.markets)}</div>
    <div id="err"></div>
    <div class="blockers" id="blockers">${boot.canLive ? 'LIVE READY' : 'BLOCKERS: ' + esc(boot.blockers.join(' · ') || 'none')}</div>
  </div>
  <div class="badges">
    <span class="b ${boot.dryRun ? 'paper' : 'live'}" id="mode">${boot.dryRun ? 'PAPER' : 'LIVE USDC'}</span>
    <span class="b" id="kill">KILL OFF</span>
    <span class="b" id="wallet">${boot.wallet ? esc(String(boot.wallet).slice(0, 8) + '…') : 'no wallet'}</span>
    <span class="b" id="sz">$${esc(boot.orderSize)}/ord</span>
  </div>
  <div class="actions">
    <label class="b">Order $ <input id="orderSize" type="number" min="1" step="0.5" value="${esc(boot.orderSize)}" /></label>
    <button class="ok" id="btnSize">Set Size</button>
    <button class="danger" id="btnKill">Kill</button>
    <button class="ok" id="btnResume">Resume</button>
    <button id="btnReview">Review</button>
  </div>
</div>
<main>
  <div class="card" style="margin-bottom:10px;grid-column:span 12"><div class="lbl">Audit strip (KPIs ao vivo · /api/audit · /api/ready)</div><div class="mono" id="audit" style="font-size:11px;color:var(--cyan);word-break:break-all">loading…</div></div>
  <div class="lat">
    <div class="c"><div class="k">Tick</div><div class="v" id="lTick">${esc(boot.tickMs)}ms</div></div>
    <div class="c"><div class="k">Gamma</div><div class="v" id="lGamma">${esc(boot.gammaMs)}ms</div></div>
    <div class="c"><div class="k">Books</div><div class="v" id="lBook">${esc(boot.bookMs)}ms</div></div>
    <div class="c"><div class="k">Order RTT</div><div class="v" id="lOrd">${esc(boot.orderMs)}ms</div></div>
    <div class="c"><div class="k">Hot loop</div><div class="v" id="lInt">${esc(env.TICK_MS)}ms</div></div>
    <div class="c"><div class="k">Signals/Exec</div><div class="v" id="lSig">—</div></div>
  </div>
  <div class="grid">
    <div class="card s3"><div class="lbl">Total PnL</div><div class="metric" id="pnl">${esc(Number(boot.totalPnl).toFixed(2))}</div></div>
    <div class="card s3"><div class="lbl">Daily PnL</div><div class="metric" id="dpnl">${esc(Number(boot.dailyPnl).toFixed(2))}</div></div>
    <div class="card s3"><div class="lbl">Capital</div><div class="metric" id="cap">$${esc(boot.totalCapital)}</div></div>
    <div class="card s3"><div class="lbl">Ticks</div><div class="metric" id="ticks">${esc(boot.ticks)}</div></div>

    <div class="card s8">
      <div class="lbl">Strategies · isolated capital</div>
      <table><thead><tr><th>ID</th><th>PnL</th><th>Daily</th><th>Trades</th><th>Mult</th><th>Status</th><th></th></tr></thead>
      <tbody id="strats"><tr><td class="muted" colspan="7">loading…</td></tr></tbody></table>
    </div>
    <div class="card s4">
      <div class="lbl">Alerts</div>
      <div id="alerts" class="mono muted">—</div>
    </div>

    <div class="card s6">
      <div class="lbl">Trade tape</div>
      <table class="tape"><thead><tr><th>Time</th><th>Strat</th><th>Side</th><th>Px</th><th>Sz</th><th>Mode</th><th>Reason</th></tr></thead>
      <tbody id="trades"><tr><td class="muted" colspan="7">loading…</td></tr></tbody></table>
    </div>
    <div class="card s6">
      <div class="lbl">Open positions</div>
      <table><thead><tr><th>Strat</th><th>Token</th><th>Shares</th><th>Avg</th><th>Realized</th></tr></thead>
      <tbody id="pos"><tr><td class="muted" colspan="5">loading…</td></tr></tbody></table>
    </div>

    <div class="card s6">
      <div class="lbl">Universe · Gamma top volume (active)</div>
      <table><thead><tr><th>Market</th><th>Yes</th><th>No</th><th>Vol</th></tr></thead>
      <tbody id="mkts"><tr><td class="muted" colspan="4">loading…</td></tr></tbody></table>
    </div>
    <div class="card s6">
      <div class="lbl">Self-review / AI</div>
      <pre id="review">No review yet</pre>
    </div>
  </div>
  <div class="footer">
    CLOB <span class="mono">${esc(env.CLOB_HOST)}</span> · Gamma <span class="mono">${esc(env.GAMMA_HOST)}</span>
    · sigType=${esc(env.SIGNATURE_TYPE)} · LIVE needs DRY_RUN=false + LIVE_ARMED=true + PRIVATE_KEY (+ funder se proxy)
  </div>
</main>
<script>
(function(){
  function $(id){return document.getElementById(id)}
  function fmt(n){if(n==null||Number.isNaN(Number(n)))return '—';n=Number(n);return (n>=0?'+':'')+n.toFixed(2)}
  function money(n){return '$'+Number(n||0).toFixed(2)}
  function setErr(m){var e=$('err');if(e)e.textContent=m||''}
  function row(cells){return '<tr>'+cells.map(function(c){return '<td>'+c+'</td>'}).join('')+'</tr>'}

  async function refresh(){
    try{
      var r=await fetch('/api/snapshot',{cache:'no-store'});
      if(!r.ok) throw new Error('snapshot '+r.status);
      var d=await r.json();
      setErr('');
      var lat=d.latency||{};
      var ex=d.executor||{};
      var ready=ex.readiness||{};
      var age=d.lastTickAt? (Date.now()-d.lastTickAt):999999;
      $('pulse').className='pulse'+(age>30000?' dead':'');
      $('sub').textContent='last tick '+(d.lastTickAt?new Date(d.lastTickAt).toLocaleTimeString():'—')
        +' · order $'+((d.orderSizing&&d.orderSizing.orderSizeUsd)||'?')
        +(d.lastError?' | '+d.lastError:'');
      $('mode').textContent=d.dryRun?'PAPER':'LIVE USDC';
      $('mode').className='b '+(d.dryRun?'paper':'live');
      $('kill').textContent=d.killSwitch?'KILL ON':'KILL OFF';
      $('kill').className='b'+(d.killSwitch?' kill':'');
      $('wallet').textContent=ex.wallet? String(ex.wallet).slice(0,8)+'…' : 'no wallet';
      $('sz').textContent='$'+(d.orderSizing&&d.orderSizing.orderSizeUsd!=null?d.orderSizing.orderSizeUsd:'?')+'/ord';
      $('blockers').textContent=ready.canTradeLive?'LIVE READY — ordens reais ativas se DRY_RUN=false'
        :('BLOCKERS: '+((ready.blockers||[]).join(' · ')||'—'));
      function fmtMs(x){ var n=Number(x||0); if(!isFinite(n)) return '—'; return n<1 ? (n*1000).toFixed(0)+'µs' : n.toFixed(1)+'ms'; }
      function fmtTick(lat){
        var us=Number(lat.tickUs||0), ms=Number(lat.tickMs||0);
        if(us>0 && us<1000) return us+'µs';
        if(us>=1000) return (us/1000).toFixed(1)+'ms';
        return fmtMs(ms);
      }
      $('lTick').textContent=fmtTick(lat);
      $('lGamma').textContent=fmtMs(lat.gammaMs);
      $('lBook').textContent=fmtMs(lat.bookMs);
      $('lOrd').textContent=fmtMs(lat.orderMs||ex.lastOrderLatencyMs);
      $('lInt').textContent=fmtMs(lat.tickIntervalMs||50);
      var src=lat.bookSource||'?';
      var ws=lat.wsConnected?'ON':'OFF';
      $('lSig').textContent=String(d.lastSignals||0)+'/'+String(d.lastExecuted||0);
      var audit=$('audit');
      if(audit){
        audit.textContent=[
          'mode='+(d.dryRun?'PAPER':'LIVE'),
          'books='+src,
          'ws='+ws,
          'wsMsg='+(lat.wsMessages||0),
          'wsKick='+(lat.wsKicks||0),
          'wsAge='+fmtMs(lat.wsAgeMs),
          'tick#='+(d.ticks||0),
          'sig/exec='+(d.lastSignals||0)+'/'+(d.lastExecuted||0),
          'order$='+((d.orderSizing&&d.orderSizing.orderSizeUsd)||'?'),
          'canLive='+!!(ready.canTradeLive)
        ].join(' · ');
      }
      $('pnl').textContent=money(d.totalPnl);
      $('pnl').className='metric '+(d.totalPnl>=0?'pos':'neg');
      $('dpnl').textContent=money(d.dailyPnl);
      $('dpnl').className='metric '+(d.dailyPnl>=0?'pos':'neg');
      $('cap').textContent=money(d.totalCapital);
      $('ticks').textContent=String(d.ticks||0);
      if(d.orderSizing&&$('orderSize')) $('orderSize').value=d.orderSizing.orderSizeUsd;

      var strats=d.strategies||[];
      $('strats').innerHTML=strats.length?strats.map(function(s){
        var id=s.strategyId||s.id||'?';
        var pnl=Number(s.realizedPnl||0)+Number(s.unrealizedPnl||0);
        var btn='<button data-toggle="'+id+'" data-paused="'+(!s.paused)+'">'+(s.paused?'Unpause':'Pause')+'</button>';
        return row(['<span class="mono">'+id+'</span>',fmt(pnl),fmt(s.dailyPnl),String(s.tradeCount||0),
          Number(s.sizeMultiplier||1).toFixed(2)+'x',s.paused?'paused':'active',btn]);
      }).join(''):row(['<span class="muted">sem state</span>']);

      var trades=d.trades||[];
      $('trades').innerHTML=trades.length?trades.slice(0,25).map(function(t){
        return row([
          new Date(t.ts).toLocaleTimeString(), t.strategyId||'', t.side||'',
          Number(t.price).toFixed(3), Number(t.size).toFixed(2),
          t.dryRun?'PAPER':'LIVE',
          '<span class="muted">'+String(t.reason||'').slice(0,70)+'</span>'
        ]);
      }).join(''):row(['<span class="muted">sem trades</span>']);

      var pos=(d.positions||[]).filter(function(p){return Number(p.shares)>0});
      $('pos').innerHTML=pos.length?pos.map(function(p){
        return row([p.strategyId||'','<span class="mono">'+String(p.tokenId).slice(0,10)+'…</span>',
          Number(p.shares).toFixed(2),Number(p.avgPrice).toFixed(3),fmt(p.realizedPnl)]);
      }).join(''):row(['<span class="muted">flat</span>']);

      var mkts=d.markets||[];
      $('mkts').innerHTML=mkts.length?mkts.slice(0,14).map(function(m){
        return row([String(m.question||'').slice(0,72),Number(m.yes).toFixed(2),Number(m.no).toFixed(2),
          '<span class="muted">'+Number(m.volume||0).toFixed(0)+'</span>']);
      }).join(''):row(['<span class="muted">aguardando Gamma…</span>']);

      var alerts=d.alerts||[];
      $('alerts').innerHTML=alerts.length?alerts.slice(0,14).map(function(a){
        return '<div>['+new Date(a.ts).toLocaleTimeString()+'] <b>'+a.level+'</b> '+a.message+'</div>';
      }).join(''):'No alerts';

      $('review').textContent=d.review?String(d.review.summary||JSON.stringify(d.review.suggestions,null,2)).slice(0,4000):'No review yet';
    }catch(e){setErr('refresh: '+(e&&e.message?e.message:e))}
  }

  async function setKill(on){
    await fetch('/api/kill',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({on:on})});
    refresh();
  }
  async function setSize(){
    var v=Number($('orderSize').value);
    if(!v||v<=0)return setErr('Order size > 0');
    await fetch('/api/sizing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({orderSizeUsd:v})});
    refresh();
  }
  async function runReview(){
    $('review').textContent='Running…';
    try{var r=await fetch('/api/review',{method:'POST'});var d=await r.json();$('review').textContent=String(d.summary||JSON.stringify(d)).slice(0,4000)}
    catch(e){$('review').textContent=String(e)}
    refresh();
  }
  $('btnKill').onclick=function(){setKill(true)};
  $('btnResume').onclick=function(){setKill(false)};
  $('btnSize').onclick=setSize;
  $('btnReview').onclick=runReview;
  document.addEventListener('click',function(ev){
    var t=ev.target;if(!t||!t.getAttribute)return;
    var id=t.getAttribute('data-toggle');if(!id)return;
    var paused=t.getAttribute('data-paused')==='true';
    fetch('/api/strategy/'+encodeURIComponent(id)+'/pause',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({paused:paused})}).then(refresh);
  });
  refresh();setInterval(refresh,3000);
})();
</script>
</body>
</html>`;
}
