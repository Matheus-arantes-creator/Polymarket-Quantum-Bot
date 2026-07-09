# Polymarket Quantum Bot

Production-oriented **multi-strategy Polymarket trading platform** for small capital ($50–300 USDC), with paper trading by default, isolated strategy risk, Quarter-Kelly sizing, compounding, Telegram controls, a live dashboard, and a nightly self-optimizer.

> **Not financial advice.** Prediction markets are risky. Most retail bots lose money after fees, latency, and adverse selection. Start with `DRY_RUN=true` and tiny size.

## Architecture

```
Railway Service
├── Core Bot (Node 22 + TypeScript)
│   ├── Market Scanner (Gamma + CLOB books)
│   ├── Strategy Engine (BaseStrategy plugins)
│   ├── Order Executor (paper + live CLOB v2)
│   ├── Position Manager (inventory / merge hints)
│   └── State Manager (JSON @ /data)
├── AI / Quant Layer
│   ├── Signal Generator (12-feature ensemble + BTC/ETH BM nudge)
│   ├── EV + Quarter-Kelly
│   └── Self-Optimizer (nightly trade review)
├── Dashboard (:3000)
├── Telegram Notifier
└── Kill Switch + Paper/Live
```

### Strategies (isolated capital)

| ID | Strategy | Notes |
|----|----------|--------|
| `arb` | Dutch-book / mispricing | YES+NO asks under target after fee buffer |
| `dump_hedge` | Dump-and-hedge | Short crypto markets: buy dump, hedge other leg |
| `mm` | Market making | Two-sided quotes, inventory skew, maker-first |
| `convergence` | High-prob convergence | 65–95% band + ensemble edge + EV filter |
| `whale_copy` | Filtered whale copy | Winrate/consistency gates (off by default) |

## Quick start (local)

```bash
cd Polymarket-Quantum-Bot
cp .env.example .env
# edit .env — keep DRY_RUN=true

npm install
npm run dev
```

- Dashboard: http://localhost:3000  
- Health: http://localhost:3000/health  
- API snapshot: http://localhost:3000/api/snapshot  

```bash
npm run backtest   # opportunity scan + Monte Carlo noise
npm run review     # one-shot self-review
npm test
npm run build && npm start
```

### State storage

State is persisted as **JSON** under `DATA_DIR` (`quantum-state.json`) — no native SQLite build tools required on Windows or Railway. Mount a Railway volume at `/data` so state survives restarts.

### Windows note

`DATA_DIR=/data` auto-falls back to `./data` on Windows.

## Railway deploy

1. Push this repo to GitHub.
2. New Railway project → Deploy from GitHub.
3. Railway detects `Dockerfile` / `railway.toml`.
4. **Add Volume** → mount path **`/data`** (required for SQLite + logs).
5. Set variables from `.env.example` (at minimum):

```
DRY_RUN=true
DATA_DIR=/data
PORT=3000
TOTAL_CAPITAL_USD=100
LOG_LEVEL=info
```

6. Optional: `TELEGRAM_*`, `PRIVATE_KEY` / CLOB API keys only when going live.
7. Deploy → open the public URL → confirm `/health` and dashboard.
8. Watch paper fills for days before setting `DRY_RUN=false`.

### Railway tips

- Set restart policy on failure (already in `railway.toml`).
- Use a single service first; scale strategies via config, not replicas (file state is single-writer).
- `NODE_OPTIONS=--max-old-space-size=512` is set in the Dockerfile.
- Never put private keys in git. Use Railway Variables / secrets only.

## Going live (checklist)

1. Paper trade ≥ 1–2 weeks with realistic slippage settings.
2. Fund a **dedicated** hot wallet with only risk capital ($50–300).
3. Approve USDC.e + CTF allowances on Polygon (Polymarket docs).
4. Create CLOB API credentials; set `SIGNATURE_TYPE` / `PROXY_WALLET` correctly for your account type.
5. Keep `ENABLE_WHALE_COPY=false` until you validate whale list quality.
6. Set hard daily/weekly loss limits you can accept to lose.
7. Enable Telegram `/kill` as emergency brake.
8. Keep `SELF_OPTIMIZE_AUTO_APPLY=false` until you trust suggestions.
9. First live day: max position $5–10, one strategy only if needed.
10. Compound only after statistical edge shows in **resolved** PnL, not marks.

## Telegram commands

| Command | Action |
|---------|--------|
| `/status` | PnL + strategy state |
| `/kill` | Block all new orders |
| `/resume` | Clear kill switch |
| `/pause <id>` | Pause strategy |
| `/unpause <id>` | Resume strategy |
| `/review` | Force self-optimizer |

## Dashboard API

- `GET /health`
- `GET /api/snapshot`
- `POST /api/kill` `{ "on": true }`
- `POST /api/strategy/:id/pause` `{ "paused": true }`
- `POST /api/strategy/:id/config` partial config JSON
- `POST /api/review`

## Profitability notes (realistic)

**What can work for small capital**

- Occasional true mispricings (YES+NO < 1 after costs) — rare and competitive.
- Maker/liquidity provision when rebates + spread > adverse selection (hard).
- Selective high-confidence late markets with disciplined Kelly and tight risk.
- Compounding **only** after edge is real.

**What usually fails**

- Blind whale copy, unfiltered momentum, ignoring fees/gas/slippage.
- Oversizing relative to book depth.
- Treating mid prices as free alpha.

This codebase enforces:

- Positive EV filter after fee/gas estimates  
- Book depth checks  
- Daily/weekly circuit breakers  
- Quarter-Kelly sizing  
- Isolated capital per strategy  
- Paper mode with partial fills + slippage  

Calibrate `TAKER_FEE_BPS`, `MAKER_REBATE_BPS`, and `GAS_COST_USD_EST` to **current** Polymarket fee regime.

## SDK note

`@polymarket/clob-client` (v1) is archived. This project targets **`@polymarket/clob-client-v2`** (+ `viem`). Polymarket also recommends their unified **ts-sdk** for greenfield apps — the executor is isolated so you can swap the adapter later.

## Project layout

```
src/
  ai/           signal generator, self-optimizer
  config/       env (zod)
  core/         engine, scanner, executor, risk, state, telegram, positions
  dashboard/    Express SPA
  strategies/   base + 5 strategies
  scripts/      backtest, nightly-review
  types/
  utils/
data/           local SQLite (gitignored)
Dockerfile
railway.toml
.env.example
```

## License

MIT — use at your own risk. You are solely responsible for compliance with Polymarket ToS and local laws.
