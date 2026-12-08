# Changelog

## 0.1.0 - 2026-12-08

First public cut. Paper trading is the default. Nothing here is a promise of profit.

- MIT license. Local tool folders and Grok logs stay out of git.
- Trading mode uses `TRADING_MODE`. Older internal env names are gone from the tree.
- Deploy files live in `deploy/`. `docs/architecture.md` describes the loop and the strategies.
- CI runs tests, typecheck, and gitleaks on push and pull request.
- Optional Grok client for the xAI Responses API. Modes: shadow (log only), veto (can cancel), ensemble (can only shrink a size the bot already chose). API failure, timeout, and the hourly cap leave the order as the bot calculated it.
- Calibration command scores market price, the bot, Grok, and the ensemble with Brier score and log loss. Small samples print a warning.
- Geoblock check on startup and every 6 hours. A blocked jurisdiction or a failed check stops new orders. Closing an existing position stays allowed. The IP from the API is not logged.
- `npm run demo` runs two paper ticks offline. Markets and Grok replies are simulated fixtures, including calls that are wrong on purpose. They show the loop. They are not a real result.
