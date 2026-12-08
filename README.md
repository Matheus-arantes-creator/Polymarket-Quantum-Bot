# Polymarket Quantum Bot

Bot **multi-estratégia** para Polymarket (CLOB v2), focado em capital pequeno, **paper por default**, caminho **LIVE real** armável, mesa de trading e loop **HOT (50ms) + WebSocket de books**.

> Não é conselho financeiro. A maioria dos bots retail perde dinheiro. Use `DRY_RUN=true` até validar.

## Entrega pronta

| Doc | Conteúdo |
|-----|----------|
| **[deploy/GO-LIVE.md](./deploy/GO-LIVE.md)** | Checklist REAL USDC + nomes comuns de variáveis |
| **[docs/architecture.md](./docs/architecture.md)** | Arquitetura e estratégias |
| **[deploy/LIVE.md](./deploy/LIVE.md)** | Como o bot opera ao vivo |
| **[deploy/DEPLOY-FREE.md](./deploy/DEPLOY-FREE.md)** | Hosts free/trial |

## Arquitetura

```
HOT loop 50ms  ←── kick no CLOB market WebSocket (book update)
     │
     ├─ Gamma cache (15s) — discovery por volume
     ├─ Books WS + REST fallback se stale
     ├─ Strategies // (arb, dump_hedge, mm, convergence, whale_copy)
     ├─ Risk (size, daily/weekly loss, depth, kill)
     └─ Executor paper | LIVE (viem + clob-client-v2)
```

### Strategies

| ID | O que faz |
|----|-----------|
| `arb` | YES+NO asks sob target (dutch-book) |
| `dump_hedge` | Dump em mercado curto → compra + hedge |
| `mm` | Duas pontas, skew, **maker-first** |
| `convergence` | Banda alta prob + ensemble + EV |
| `whale_copy` | Cópia filtrada (off default) |

## Quick start

```bash
cp .env.example .env   # DRY_RUN=true
npm install
npm test
npm run build
npm start
# http://localhost:3000  — Quantum Desk
# /healthz  /api/snapshot  /api/ready  /api/sizing
```

## LIVE (resumo)

```bash
DRY_RUN=false
LIVE_ARMED=true
PRIVATE_KEY=...          # ou CLOB_PRIVATE_KEY
FUNDER_ADDRESS=...       # ou POLYMARKET_FUNDER
SIGNATURE_TYPE=1
ORDER_SIZE_USD=5
```

Nomes comuns de outros bots Polymarket (`CLOB_PRIVATE_KEY`, `POLYMARKET_FUNDER`, …) são mapeados em `src/config/env-aliases.ts`. Modo real: `TRADING_MODE=REAL`.

## Performance defaults

```
TICK_MS=50
GAMMA_REFRESH_MS=15000
BOOK_FRESH_MS=400
ORDER_PACING_MS=0
```

Latência real do CLOB: **dezenas de ms** em VPS na Europa. O desenho do loop está em [docs/architecture.md](./docs/architecture.md).

## Deploy

- **Dockerfile** multi-stage Node 22 em `deploy/Dockerfile` (contexto de build: raiz do repo)
- **Render**: `deploy/render.yaml` (free; precisa keep-alive)
- **Fly**: `deploy/fly.toml` region `iad` (ou mude para `lhr`/`ams` para CLOB EU)
- **Railway**: `deploy/railway.toml` (trial pode bloquear)
- **Koyeb**: `deploy/koyeb.yaml`

## Segurança

- Secrets só em env — nunca no git
- LIVE exige `DRY_RUN=false` + `LIVE_ARMED=true` + key
- Se CLOB init falhar em LIVE, **não** faz paper silencioso
- Kill switch no desk / Telegram

## License

MIT
