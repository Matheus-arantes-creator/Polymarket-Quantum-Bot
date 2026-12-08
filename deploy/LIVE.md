# Quantum Bot — operação LIVE (real USDC)

## Como o bot funciona (ao vivo)

1. **HOT loop** a cada `TICK_MS` (default **50ms**) com books via **WebSocket CLOB**; Gamma só a cada `GAMMA_REFRESH_MS` (15s)
2. **Gamma API** → top mercados ativos por volume (`/markets?active=true&closed=false&order=volume`)
3. **CLOB books** → top N tokens (`/book?token_id=…`)
4. Cada strategy gera **signals** com edge + confidence
5. **Risk** aplica: kill switch, daily/weekly loss, max position, `ORDER_SIZE_USD`, depth mínima
6. **Executor**
   - PAPER se `DRY_RUN=true` ou não armado
   - LIVE: `@polymarket/clob-client-v2` + viem signer + L2 API key (`createOrDeriveApiKey`)
7. Ordens: GTC/post-only (MM) ou FOK/FAK market (arb/dump)
8. Dashboard mostra latência real: Gamma / Books / Tick / Order RTT

## Mercados

- Universo: mercados **ativos** Polymarket ordenados por **volume** (Gamma)
- Dump-hedge foca keywords crypto/short-horizon no título
- Arb: YES+NO ask sum < target (ex. 0.98)
- MM: top liquidez/volume
- Convergence: prob modelo 65–95% com edge
- Whale copy: off por default

## Latência (expectativa)

| Etapa | Render Oregon (EUA, jurisdição restrita) | US East (EUA, jurisdição restrita) |
|-------|------------------------|----------------------|
| Gamma scan | 200–800ms | 80–300ms |
| Hydrate books | 300–1500ms | 100–500ms |
| Tick total | 1–4s | 0.5–2s |
| Post order CLOB | 150–600ms | 50–250ms |
| Intervalo tick | 8000ms | 3000–8000ms |

Render free **dorme**, cold start de 30 a 60s. As duas colunas acima são exemplos de jurisdição restrita, não um destino. Para disponibilidade contínua, use always-on na Irlanda (AWS eu-west-1, Fly `dub`) ou na Holanda (Oracle Amsterdam, Fly `ams`). O servidor precisa ficar fora das jurisdições restritas da API.

## Armar LIVE

No Render → Environment (ou Railway service):

```
DRY_RUN=false
LIVE_ARMED=true
KILL_SWITCH=false
PRIVATE_KEY=<chave da wallet, ou o nome comum CLOB_PRIVATE_KEY>
# aliases aceitos automaticamente:
# CLOB_PRIVATE_KEY, POLYMARKET_FUNDER, POLYMARKET_SIGNATURE_TYPE,
# CLOB_PASS_PHRASE, CLOB_API_KEY, CLOB_API_SECRET, BUILDER_CODE

FUNDER_ADDRESS=<POLYMARKET_FUNDER>
PROXY_WALLET=<POLYMARKET_FUNDER>
SIGNATURE_TYPE=1
BUILDER_CODE=<POLYMARKET_BUILDER_CODE se tiver>
ORDER_SIZE_USD=5
MAX_ORDER_USD=25
TOTAL_CAPITAL_USD=100
DEFAULT_DAILY_LOSS_LIMIT_USD=10
```

O bot aceita nomes comuns de variáveis (`CLOB_PRIVATE_KEY`, `POLYMARKET_FUNDER`, etc.) via `env-aliases.ts`. `TRADING_MODE=REAL` arma o caminho live.

## Segurança

- Nunca commitar keys
- LIVE exige **três** flags: `DRY_RUN=false` + `LIVE_ARMED=true` + key
- Kill switch no dashboard / Telegram
- Se CLOB init falhar com LIVE armado, **não** faz paper silencioso — bloqueia ordem

## Checklist pré-live

1. USDC.e + allowances no funder (Polymarket profile)
2. Signature type 1 = proxy (conta web Polymarket)
3. `ORDER_SIZE_USD` pequeno ($2–5) no primeiro dia
4. Keep-alive no Render: ping `/healthz` 5 min
5. Telegram opcional para fills LIVE
