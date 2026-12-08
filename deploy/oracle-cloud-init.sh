#!/usr/bin/env bash
# Oracle Cloud Always Free (ARM Ampere A1) — always-on, no sleep
# Region: Oracle Amsterdam, eu-amsterdam-1 (Netherlands). Do not use us-ashburn-1.
# The server has to stay outside jurisdictions the Polymarket API restricts.
# Ireland alternative: AWS eu-west-1 or Fly "dub". Fly Netherlands is "ams".
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl git build-essential

# Node 22
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs

APP_DIR=/opt/polymarket-quantum-bot
mkdir -p "$APP_DIR" /data
if [ ! -d "$APP_DIR/.git" ]; then
  git clone https://github.com/Matheus-arantes-creator/Polymarket-Quantum-Bot.git "$APP_DIR" || true
fi
cd "$APP_DIR"
git pull --ff-only || true

cp -n .env.example .env || true
# force production paths
sed -i 's|^DATA_DIR=.*|DATA_DIR=/data|' .env || true
sed -i 's|^DRY_RUN=.*|DRY_RUN=true|' .env || true
grep -q '^ORDER_SIZE_USD=' .env || echo 'ORDER_SIZE_USD=5' >> .env

npm install
npm run build

cat >/etc/systemd/system/quantum-bot.service <<'UNIT'
[Unit]
Description=Polymarket Quantum Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=/opt/polymarket-quantum-bot
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=DATA_DIR=/data
EnvironmentFile=-/opt/polymarket-quantum-bot/.env
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=5
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now quantum-bot.service
systemctl status quantum-bot.service --no-pager || true
echo "OK — open firewall 3000/tcp in Oracle VCN Security List"
echo "Dashboard: http://<public-ip>:3000"
