# GO-LIVE — checklist final (REAL USDC)

## 0) O que você está rodando

- **HOT loop 50ms** + **kick no WebSocket CLOB** (reage a book, não só timer)
- Strategies: arb · dump_hedge · mm · convergence · whale_copy (off)
- Live path: `@polymarket/clob-client-v2` + viem + L2 API key
- Desk: https://YOUR_HOST/ — mesa com latência / tape / blockers
- Ready API: `GET /api/ready` → 200 só se LIVE armado e completo

## 1) Envs (nomes comuns de outros bots Polymarket, aliases OK)

```bash
# OBRIGATÓRIO para REAL
DRY_RUN=false
LIVE_ARMED=true
KILL_SWITCH=false

# Wallet (qualquer um dos nomes)
PRIVATE_KEY=...                 # ou CLOB_PRIVATE_KEY
FUNDER_ADDRESS=...              # ou POLYMARKET_FUNDER
PROXY_WALLET=...                # igual funder se conta web Polymarket
SIGNATURE_TYPE=1                # 1 = POLY_PROXY (conta web Polymarket)

# L2 CLOB (opcional — se vazio, deriva com createOrDeriveApiKey)
CLOB_API_KEY=...
CLOB_API_SECRET=...
CLOB_API_PASSPHRASE=...         # ou CLOB_PASS_PHRASE

# Builder (opcional)
BUILDER_CODE=...                # ou POLYMARKET_BUILDER_CODE

# Sizing / risco
ORDER_SIZE_USD=5
MAX_ORDER_USD=25
MIN_ORDER_USD=1
TOTAL_CAPITAL_USD=100
DEFAULT_DAILY_LOSS_LIMIT_USD=10
DEFAULT_MAX_POSITION_USD=15

# Performance
TICK_MS=50
GAMMA_REFRESH_MS=15000
BOOK_FRESH_MS=400
ORDER_PACING_MS=0
HOST=0.0.0.0
DATA_DIR=/tmp/data              # Render free; Railway volume: /data
```

## 2) Deploy

### Render (já usado)
1. Manual Deploy → latest `master`
2. Environment → colar envs acima
3. Keep-alive: cron 5 min → `https://polymarket-quantum-bot.onrender.com/healthz`
4. Abrir desk → deve mostrar blockers ou **LIVE READY**

Oregon, Ohio, Virginia, Frankfurt e Singapore são as regiões do Render. Todas caem em jurisdição restrita da API (EUA, Alemanha ou Singapura). Esse host não abre ordem nova.

### Ideal (latência e disponibilidade)
- VPS na Irlanda (AWS **eu-west-1**, Fly `dub`) ou na Holanda (Oracle Amsterdam `eu-amsterdam-1`, Fly `ams`).
- O servidor precisa ficar fora das jurisdições restritas da API. eu-west-2 é Londres. Fly `iad`, `lhr`, `fra` e `cdg` ficam de fora.
- Docker, a partir da raiz do repositório: `docker build -f deploy/Dockerfile -t quantum-bot . && docker run --env-file .env -p 3000:3000 quantum-bot`
- Ver `../docs/architecture.md` e `DEPLOY-FREE.md`

## 3) Validação antes de gastar USDC

```bash
curl -s https://HOST/healthz | jq .
curl -s https://HOST/api/ready | jq .
# canTradeLive:true, blockers:[]
curl -s https://HOST/api/snapshot | jq '.latency, .executor'
# bookSource deve tender a "ws" / "mixed" com wsConnected:true
```

No desk:
- Hot loop ~50ms
- tick em µs (duração do loop)
- Order RTT após primeiro live fill
- Tape marca **LIVE** (não PAPER)

## 4) Primeiro dia real (protocolo)

1. `ORDER_SIZE_USD=2`–`5`
2. Só **mm + arb** se quiser mais seguro (pause dump/whale no desk)
3. Daily loss 5–10% do capital
4. Kill switch testado
5. Não aumentar size até 24h sem bug

## 5) O que NÃO é milagre

- Render Oregon fica nos EUA. A API restringe essa jurisdição, então esse host não serve para ordem nova.
- Rede até CLOB = **ms**, não µs
- Latência até o CLOB, custo do host, disponibilidade e o tamanho da vantagem estimada. O host fica na Irlanda ou na Holanda.

## 6) Comandos locais

```bash
npm install
npm test
npm run build
npm start
```
