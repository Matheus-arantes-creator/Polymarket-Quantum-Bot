# Deploy free / trial (always-on for trading)

Railway trial **expired**. Free PaaS that **sleeps** (Koyeb free, Render free) is useless for a 24/7 trading loop.

## Ranked for this bot

| Option | Cost | Always-on | Latency | Notes |
|--------|------|-----------|---------|-------|
| **Oracle Cloud Always Free ARM** | $0 forever | Yes | Amsterdam (`eu-amsterdam-1`) | Best free always-on. Netherlands. Needs Oracle signup + SSH. |
| **Fly.io Hobby** | ~$5/mo | Yes | Ireland (`dub`) | Card required for new accounts. Netherlands alternative is `ams`. |
| **Hetzner Cloud** | ~€4/mo | Yes | No Ireland or Netherlands | Sites are Germany, the US, Finland, or Singapore. Germany, the US, and Singapore are restricted. |
| **Koyeb free** | $0 | **No** (sleep 1h) | No Ireland or Netherlands | `was`, `fra`, `par`, and `sin` are restricted. Not for this bot. |
| **Railway** | paid | Yes | Good | Trial ended on your account. |

## A) Oracle Always Free (recommended free)

1. https://cloud.oracle.com → Always Free → **VM.Standard.A1.Flex** (ARM), region **Netherlands (Amsterdam, eu-amsterdam-1)**. The server has to stay outside jurisdictions the Polymarket API restricts. Do not pick Ashburn, London, Frankfurt, or Paris.
2. Ubuntu 22.04, open **ingress TCP 3000** (and 22 for SSH).
3. SSH in and run:

```bash
curl -fsSL https://raw.githubusercontent.com/Matheus-arantes-creator/Polymarket-Quantum-Bot/main/deploy/oracle-cloud-init.sh | sudo bash
```

4. Edit secrets:

```bash
sudo nano /opt/polymarket-quantum-bot/.env
# ORDER_SIZE_USD=5
# DRY_RUN=true until ready
sudo systemctl restart quantum-bot
```

5. Open `http://PUBLIC_IP:3000/health`

## B) Fly.io (best latency UX, small paid)

```bash
# Windows PowerShell
iwr https://fly.io/install.ps1 -useb | iex
fly auth login
cd Polymarket-Quantum-Bot
fly launch . --config deploy/fly.toml --copy-config --yes
fly volumes create quantum_data --region dub --size 1
fly secrets set ORDER_SIZE_USD=5 DRY_RUN=true
fly deploy . --config deploy/fly.toml
fly status
```

`primary_region = "dub"` is Ireland (AWS eu-west-1). Netherlands alternative: `ams`. The server has to stay outside jurisdictions the Polymarket API restricts.

## C) Change order size live

```bash
curl -X POST https://YOUR_HOST/api/sizing \
  -H 'content-type: application/json' \
  -d '{"orderSizeUsd":10}'
```

Or set env `ORDER_SIZE_USD` and restart.
