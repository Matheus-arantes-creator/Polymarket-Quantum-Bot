#!/bin/sh
set -e
root="${1:-$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)}"
hits=$(grep -RInE --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=data --exclude=package-lock.json \
  -e 'PRIVATE_KEY=[[:alnum:]]' \
  -e 'APP_SECRET=.+' \
  -e 'PRIVY_APP_SECRET=.+' \
  -e 'BUILDER_SECRET=.+' \
  -e 'BUILDER_API_SECRET=.+' \
  -e '[0-9a-fA-F]{64}' \
  "$root" --include='*.ts' --include='*.js' --include='*.md' --include='*.php' --include='*.json' --include='*.yml' --include='*.example' || true)
if [ -n "$hits" ]; then
  printf '%s\n' "$hits"
  exit 1
fi
echo "varredura limpa em $root"
exit 0
