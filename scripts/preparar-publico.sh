#!/bin/sh
set -e
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"
if git branch --list public | grep -q public; then
  echo 'A branch public ja existe. O script para sem apagar trabalho e sem push.'
  exit 1
fi
prev=$(git branch --show-current)
git checkout --orphan public
git add -A
sh "$root/scripts/varrer-segredos.sh" "$root"
git commit -m "arvore publica sem historico"
git checkout "$prev"
echo 'Varredura limpa. Commit local na branch public. Push NAO foi executado.'
exit 0
