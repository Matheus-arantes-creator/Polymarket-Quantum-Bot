# Deploy free / trial (always-on for trading)

Railway trial **expired**. Free PaaS that **sleeps** (Koyeb free, Render free) is useless for a 24/7 trading loop.

## Ranked for this bot

| Option | Cost | Always-on | Latency | Notes |
|--------|------|-----------|---------|-------|
| **Oracle Cloud Always Free ARM** | $0 forever | Yes | Excellent (Ashburn) | Best free always-on. Needs Oracle signup + SSH. |
| **Fly.io Hobby** | ~$5/mo | Yes | Excellent (`iad`) | Card required for new accounts. Best DX. |
| **Hetzner Cloud** | ~€4/mo | Yes | EU good / US ok | Simple VPS, no free forever. |
| **Koyeb free** | $0 | **No** (sleep 1h) | WAS/FRA | Not for trading bots. |
| **Railway** | paid | Yes | Good | Trial ended on your account. |

## A) Oracle Always Free (recommended free)

1. https://cloud.oracle.com → Always Free → **VM.Standard.A1.Flex** (ARM), region **US East (Ashburn)**.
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
fly volumes create quantum_data --region iad --size 1
fly secrets set ORDER_SIZE_USD=5 DRY_RUN=true
fly deploy . --config deploy/fly.toml
fly status
```

`primary_region = "iad"` (Ashburn) targets US East.

## C) Change order size live

```bash
curl -X POST https://YOUR_HOST/api/sizing \
  -H 'content-type: application/json' \
  -d '{"orderSizeUsd":10}'
```

Or set env `ORDER_SIZE_USD` and restart.
