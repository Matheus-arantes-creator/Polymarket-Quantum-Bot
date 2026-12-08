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
| `OrderExecutor` | Paper, ou live com `@polymarket/clob-client-v2` e viem |
| `PositionManager` | Posições abertas e PnL marcado |
| `StateManager` | Estado em `data/` (`quantum-state.json`) |
| Mesa | HTTP: `/healthz`, `/api/snapshot`, `/api/ready`, `/api/sizing` |
| Telegram | Avisos opcionais |
| `SignalGenerator` | Leitura de referência (BTC/ETH) usada pela convergence |
| `SelfOptimizer` | Revisão noturna. Não aplica mudança sozinho salvo `SELF_OPTIMIZE_AUTO_APPLY` |

## Executor

Paper quando `DRY_RUN=true` ou o live não está armado. Live usa o cliente CLOB v2, signer viem e chave L2 (`createOrDeriveApiKey`). Se o cliente CLOB não iniciar com o live armado, o processo não cai para paper em silêncio.

Tipo de ordem: GTC, e post-only quando a estratégia pede maker. Arb e dump-hedge usam FOK ou FAK.

## Estratégias

Os pesos de capital padrão ficam em `src/strategies/index.ts`. Whale copy nasce desligada.

| ID | Nome no código | O que faz | Default |
|----|----------------|-----------|---------|
| `arb` | Mispricing / Dutch-Book Arbitrage | Compra YES e NO quando a soma dos asks, com folga de fee, fica abaixo de `ARB_TARGET_SUM` (0,98). O tamanho (`ORDER_SIZE_USD`) se divide entre as duas pernas. | ligada, maker não preferido |
| `dump_hedge` | Dump-and-Hedge | Guarda o mid numa janela (`DUMP_WINDOW_MS`, 3 min). Se o preço cai além de `DUMP_THRESHOLD_PCT` (8%) em mercado curto de crypto, compra a perna e cobre a outra quando a soma ainda cabe em `DUMP_HEDGE_TARGET_SUM` (0,985). | ligada |
| `mm` | Market Making / Liquidity Provision | Cota compra e venda em torno do mid, com spread `MM_SPREAD_BPS` (80). Inclina o preço quando o inventário passa de metade de `MM_MAX_INVENTORY_USD`. Só entra em mercado com liquidez ou volume mínimo. | ligada, maker preferido |
| `convergence` | Filtered High-Prob Convergence | Entra na banda `CONVERGENCE_MIN_PROB`–`CONVERGENCE_MAX_PROB` (0,65–0,95), com edge mínimo e prazo até `CONVERGENCE_HOURS_TO_RESOLVE_MAX` (72 h). Usa o retorno de referência do BTC como empurrão no modelo e filtra por valor esperado. | ligada, maker preferido |
| `whale_copy` | Whale Copy-Trade (Filtered) | Copia trades de endereços em `WHALE_ADDRESSES` só se passarem `WHALE_MIN_WINRATE` (0,55) e `WHALE_MIN_TRADES` (20). O tamanho é uma fração (`WHALE_COPY_SIZE_PCT`). | desligada |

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
