# Arquitetura

O processo sobe um engine, uma mesa HTTP e o estado em disco. O modo padrão é paper (`DRY_RUN=true`). Ordem real só sai com `DRY_RUN=false`, `LIVE_ARMED=true` e chave presente.

## Loop

O `TradingEngine` roda um loop quente. O intervalo padrão é `TICK_MS` (50 ms). Uma atualização de book no WebSocket do CLOB pode acordar o loop antes do timer.

Em cada tick:

1. O scanner entrega o universo de mercados já em cache.
2. As estratégias habilitadas avaliam em paralelo e devolvem sinais.
3. O risco filtra tamanho, perda diária, perda semanal, profundidade do book e kill switch.
4. O executor envia a ordem em paper ou no CLOB ao vivo.

A descoberta de mercados (Gamma) não roda a cada tick. O cache refresca a cada `GAMMA_REFRESH_MS` (15 s), ordenado por volume, só mercados ativos. Books vêm do WebSocket. Se um book passar de `BOOK_FRESH_MS` (400 ms), o scanner busca o book de novo por REST.

## Peças

| Peça | Função |
|------|--------|
| `MarketScanner` | Universo Gamma e books (WS, REST se o book estiver velho) |
| `book-ws` | Assinatura do market channel do CLOB e kick do loop |
| Estratégias | Sinais com edge e confiança |
| `RiskManager` | Tamanho, teto de posição, perda diária/semanal, profundidade, kill |
| `OrderExecutor` | Paper, ou live com `@polymarket/client` (createSecureClient, placeLimitOrder, placeMarketOrder, cancelOrder, cancelAll, sendOrderHeartbeat) |
| `PositionManager` | Posições abertas e PnL marcado |
| `StateManager` | Estado em `data/` (`quantum-state.json`) |
| Mesa | HTTP: `/healthz`, `/api/snapshot`, `/api/ready`, `/api/sizing` |
| Telegram | Avisos opcionais |
| `SignalGenerator` | Leitura de referência (BTC/ETH) usada pela convergence |
| `SelfOptimizer` | Revisão noturna. Não aplica mudança sozinho salvo `SELF_OPTIMIZE_AUTO_APPLY` |

## Executor

Paper quando `DRY_RUN=true` ou o live não está armado. Live usa `@polymarket/client`. Se o cliente não iniciar com o live armado, o processo não cai para paper em silêncio. O heartbeat real chama `sendOrderHeartbeat` (POST /v1/heartbeats).

Tipo de ordem: GTC, e post-only quando a estratégia pede maker. O Dutch Book agressivo usa FOK ou FAK.

## Estratégias

Esta árvore pública só monta o Dutch Book (`arb` no engine antigo, `arbitrage` na interface nova). Compra SIM e NÃO quando a soma dos asks, das taxas e de um buffer fica abaixo de 1. Os outros robôs não estão em `src/strategies`.

## Variáveis do loop

```
TICK_MS=50
GAMMA_REFRESH_MS=15000
BOOK_FRESH_MS=400
WS_MAX_ASSETS=60
ORDER_PACING_MS=0
MAX_SIGNALS_PER_TICK=8
HOT_BOOK_MARKETS=20
MARKET_LIMIT=50
```
