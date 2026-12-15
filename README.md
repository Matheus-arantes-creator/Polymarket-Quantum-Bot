# Polymarket Quantum Bot

[Português](./README.pt-BR.md)

Odysseus Tradyn is built with Grok and reads X.

Grok is part of the engine. It reads posts and news on X about a market and writes a market brief, with a link on each source. It estimates a separate probability using web search and X search, and the market price is not in that prompt. After the bot has sized an order, Grok can write a short explanation of that order. Grok does not send the order by itself.

The next robots read X. The link to X is the path of the next robots: news, posts, and markets that count posts, like the Elon Musk post market.

Paper-first trading bot for the Polymarket CLOB (v2). It runs several strategies on a short loop, sizes orders with a risk check, and can ask Grok for a separate probability. Real orders stay off until you arm them.

This is not financial advice. The bot does not promise a profit. Most retail trading loses money. Leave `DRY_RUN=true` until you have checked the behavior yourself.

The markets and Grok replies in `npm run demo` are simulated. They only show how the loop and the calibration table work. They are not a real result.

## Architecture

The hot loop defaults to 50 ms (`TICK_MS`). A CLOB book update on the WebSocket can wake it sooner. Gamma refreshes on a slower cache (`GAMMA_REFRESH_MS`, 15 s). Full notes: [docs/architecture.md](./docs/architecture.md).

```mermaid
flowchart TD
  tick[Hot loop]
  gamma[Gamma market cache]
  books[CLOB books: WebSocket, REST if stale]
  strat[Strategies in parallel]
  risk[Risk: size, loss limits, depth, kill switch]
  geo[Geoblock: no new orders if blocked or the check fails]
  guard[Grok veto or ensemble, when that mode is on]
  exec[Executor: paper, or live CLOB]
  shadow[Grok shadow log after the order]
  cal[Calibration: Brier and log loss]

  tick --> gamma
  tick --> books
  gamma --> strat
  books --> strat
  strat --> risk
  risk --> geo
  geo --> guard
  guard --> exec
  exec --> shadow
  shadow --> cal
```

| Piece | Role |
| --- | --- |
| `arb` | Buy YES and NO when the asks, fees and a buffer sum below 1. This public tree ships this robot. |

The other robots run on the hosted motor. Their source is not in this repository.

## How Grok is used

Grok is off until `GROK_ENABLED=true`. The client calls the xAI Responses API (`POST https://api.x.ai/v1/responses`) with `GROK_MODEL` (default `grok-4.7`). Probability estimates use the server tools `web_search` and `x_search`. The prompt does not include the market price, so the model is not anchored to it. Calls share `GROK_MAX_CALLS_PER_HOUR` (default 30). A missing key, a timeout, an API error, or a full hourly cap does not open an order by itself. In veto and ensemble the order continues at the size the bot already chose.

| Mode | What it does |
| --- | --- |
| `shadow` | After the order decision. Writes `data/grok-shadow.jsonl` (timestamp, market, price, bot probability, Grok probability, confidence, sources). Does not change the order. |
| `veto` | Before the order is sent. Cancels it when Grok disagrees with the bet by more than `GROK_VETO_THRESHOLD` (default 0.15) and confidence is at least `GROK_MIN_CONFIDENCE` (default 0.6). The reason goes to `data/grok-guard.jsonl`. |
| `ensemble` | Blends the bot and Grok, weighted by confidence. `GROK_WEIGHT` defaults to 0.3 and is hard-capped at 0.5. Grok can only shrink or cancel the size. It cannot raise it and cannot invent an order. |

`npm run calibrate` reads those logs, loads resolved markets from the public Gamma API, and prints Brier score and log loss for the market price, the bot, Grok, and the ensemble. It also counts vetoed orders and a hypothetical settlement of those cancelled orders. Under 50 resolved markets it warns that the sample is too small to conclude anything. The report is not realized cash and does not describe the future.

When Grok is on, a short English note (at most 280 characters) can be written to `data/grok-explanations.jsonl` after an order is sent or vetoed. That note does not search. The shadow, veto, and ensemble estimates are the ones that use `web_search` and `x_search`.

Markets that resolve in 5, 15 or 60 minutes skip the Grok guard. The model is not inside that decision cycle.

## Construído com o Grok

`npm run grok:explicar -- <slug>` reads posts and news about one market through the xAI X search (`POST https://api.x.ai/v1/responses`, tool `x_search`) and prints a summary, facts that move the price, risks, and why an entry would or would not make sense, each with a source link. It uses your own `XAI_API_KEY`. It stays off when `GROK_ENABLED` is not true or the key is empty. It never sends an order. Docs: https://docs.grok.com/developers/tools/x-search

## Quick start

```bash
npm install
npm run demo
```

`npm run demo` runs two ticks of the hot loop in shadow mode, on paper, with markets, books, a geoblock answer, and Grok replies stored in `fixtures/`. It does not read `XAI_API_KEY` and it does not use the network. At the end it prints the calibration table. Those markets and Grok replies are simulated, only to show the machinery, and they are not a real result. Two of the four fixture calls are wrong on purpose, so the table is mixed. The sample is small. The warning in that table is the point: those scores are not a result you can trade on.

```bash
cp .env.example .env
npm test
npm run build
npm start
```

Desk: `http://localhost:3000`. Also `/healthz`, `/api/snapshot`, `/api/ready`, `/api/sizing`.

## Environment

Copy `.env.example`. Values below are the ones that change behavior. The file lists the rest.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DRY_RUN` | `true` | Paper fills. No live order. |
| `LIVE_ARMED` | `false` | Second latch for real orders. |
| `TRADING_MODE` | empty | `REAL` or `LIVE` sets `LIVE_ARMED` when it is empty. |
| `PRIVATE_KEY` | empty | Signer for live CLOB. `CLOB_PRIVATE_KEY` is accepted as an alias. |
| `ORDER_SIZE_USD` | `5` | Cap on the dollars per order. |
| `TICK_MS` | `50` | Hot loop interval. |
| `XAI_API_KEY` | empty | xAI key. Unused while Grok is off. |
| `GROK_ENABLED` | `false` | Master switch. `false` never calls the API. |
| `GROK_MODE` | `shadow` | `shadow`, `veto`, or `ensemble`. |
| `GROK_MODEL` | `grok-4.7` | Responses API model id. |
| `GROK_MAX_CALLS_PER_HOUR` | `30` | Shared cap for estimates and explanations. |
| `GROK_VETO_THRESHOLD` | `0.15` | Veto only when the gap is greater than this. |
| `GROK_MIN_CONFIDENCE` | `0.6` | Veto only at or above this confidence. |
| `GROK_WEIGHT` | `0.3` | Ensemble weight. The guard never lets it exceed 0.5. |
| `BLOCKED_COUNTRIES` | API restricted set | Close-only list. See security. |

Live orders require `DRY_RUN=false`, `LIVE_ARMED=true`, and a private key. See [deploy/GO-LIVE.md](./deploy/GO-LIVE.md) and [deploy/LIVE.md](./deploy/LIVE.md). Host notes: [deploy/DEPLOY-FREE.md](./deploy/DEPLOY-FREE.md). Run the server in Ireland (AWS eu-west-1, Fly `dub`) or the Netherlands (Oracle Amsterdam, Fly `ams`). The server has to stay outside the jurisdictions the Polymarket API restricts.

## Security

- Put keys only in the environment. `.env` is gitignored. CI runs gitleaks on the history.
- Use a dedicated wallet that holds only the bankroll you are willing to trade. Do not point `PRIVATE_KEY` at a personal wallet.
- Geoblock runs at startup and every 6 hours (`GET https://polymarket.com/api/geoblock`). If `blocked` is true, if the country or region is in `BLOCKED_COUNTRIES`, or if the check fails, the bot opens no new order. It can still sell to reduce a position it already holds. The log records the reason and the country code. It does not record the IP.
- The default list follows the official API restrictions (OFAC blocks, and close-only on both the frontend and the API), including BR, SK, and SI. IE, JP, MT, NL, and KR are close-only on the Polymarket frontend only. The API is not restricted there, so they are not in the default list. CA and UA are not blocked as whole countries. Only the listed regions are (`CA-ON`, `UA-43`, and the others in `.env.example`).
- If the live CLOB client fails to start, the process does not silently fall back to paper.

## License

MIT. Copyright 2026 Matheus Arantes. See [LICENSE](./LICENSE).
