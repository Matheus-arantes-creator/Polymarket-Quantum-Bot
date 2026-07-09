# Stack para lucrar no Polymarket (2026) — sem fantasia

## A verdade sobre “microssegundos”

| Camada | Realista | Fantasia |
|--------|----------|----------|
| Lógica in-process (signal → order assinado) | **20–300 µs** (Rust/C++) ou **0.1–2 ms** (Node bem feito) | “tudo em µs end-to-end” |
| WebSocket book update | **~1–20 ms** do edge | 0 |
| RTT POST order → CLOB (VPS EU) | **~20–50 ms** p50, **37–100+ ms** p99 | single-digit ms global |
| RTT desde **Render Oregon** | **centenas de ms** + cold start | inviável pra HFT |
| Settlement Polygon | **segundos** (bloco) | não é o hot path |

Fontes de mercado (2026): bots sérios medem **~20–50 ms** RTT em EU; Dublin/Ireland ~13–23 ms book warm; matching engine + CDN impõem floor. **Ninguém** bate single-digit ms de RTT “global”.

Conclusão: **µs no hot path interno sim; µs até o CLOB não.** O que te arrebenta é **poll de 8s** e **hospedar longe**.

---

## Stack “perfeita” (o que o mercado usa pra lucrar)

### 1) Dados (obrigatório)
- **CLOB WebSocket market**: `wss://ws-subscriptions-clob.polymarket.com/ws/market` — books/deltas (não REST poll)
- **CLOB WebSocket user** (auth): fills/cancels
- **CLOB REST**: POST/DELETE order, tick size cache, fees
- **Gamma**: só discovery de mercados (lento ok: 10–30s)
- **Binance/Bybit WS**: referência BTC/ETH para dump/short markets

### 2) Execução
- **Maker-first** (limit GTC / post-only) → rebates + evita fee de taker
- **Pre-cache** tickSize / negRisk / fee rate (primeiro order do client lento se não cachear)
- **Pre-sign / pipeline**: decidir em memória → assinar → POST sem I/O extra
- Cliente oficial: **TS** `@polymarket/clob-client-v2` (este repo) ou **Rust** `rs-clob-client` / polymarket-hft para topo

### 3) Estratégia que ainda paga
1. **Mispricing YES+NO < 1** (maker nas duas pernas quando possível)
2. **MM com inventário + spread** (rebates)
3. **Dump-hedge** em 5m/15m crypto (precisa WS + VPS EU)
4. **Convergence late** (menos latência-sensível)
5. Whale copy: só com filtro forte (muitos copiam lixo)

### 4) Infra (onde o edge mora)
| Prioridade | Onde | Por quê |
|------------|------|---------|
| **#1** | **AWS eu-west-1 (Ireland)** ou **eu-west-2 (London)** | CLOB/core perto (AWS UK/EU) |
| #2 | Hetzner bare metal DE/FI + rota boa | barato + single-core forte |
| #3 | Fly `lhr`/`ams` always-on | melhor que free US |
| **Evitar** | Render Oregon free, Railway sleep, home PC BR | latência + jitter matam MM/arb |

Specs mínimas sérias: 2–4 vCPU high clock, 4–8 GB RAM, **sem noisy neighbor**, TCP_NODELAY, process always-on.

### 5) Runtime
| Fase | Stack |
|------|--------|
| Agora (este bot) | **Node 22 + TS + clob-client-v2 + WS books + HOT 50ms** |
| Próximo nível | Hot path **Rust** (Tokio + rs-clob-client), dashboard TS |
| Hardcore | C++/Rust + pre-sign + batch orders + colo EU |

### 6) Risk (sem isso “lucro” vira zero)
- `ORDER_SIZE_USD` pequeno no começo
- Daily loss hard kill
- Max inventory MM
- Kill switch
- Não taker-spam em fee regime 2026

---

## O que este repo já faz (pós-HOT)

- Loop **50 ms** (não 8 s)
- **WebSocket CLOB** para books
- Gamma em cache **15 s**
- REST book só se WS stale
- Strategies em paralelo
- Maker preferido + live path clob-v2
- Métricas: tick µs, gamma/book ms, WS age, order RTT

## O que ainda limita lucro no Render

1. **Região Oregon** (longe do CLOB EU)
2. **Free tier sleep**
3. Node não é Rust no hot path
4. Sem user-channel WS de fills ainda

**Próximo passo de infra (recomendado):** VPS/EC2 **eu-west-1**, `TICK_MS=25`, `DRY_RUN=false`, `LIVE_ARMED=true`, keep-alive, maker-only primeiro dia.

---

## Env de performance

```bash
TICK_MS=50
GAMMA_REFRESH_MS=15000
BOOK_FRESH_MS=400
WS_MAX_ASSETS=60
ORDER_PACING_MS=0
MAX_SIGNALS_PER_TICK=8
HOT_BOOK_MARKETS=20
MARKET_LIMIT=50
```

## Checklist honestidade

- [ ] Host EU always-on  
- [ ] WS market conectado (dashboard: `bookSource=ws`)  
- [ ] Maker-first, size pequeno  
- [ ] Latência orderMs no desk < 100ms p50 (do teu host)  
- [ ] Daily loss limit  
- [ ] Não esperar “µs no CLOB” — esperar **ms baixos e consistentes**
