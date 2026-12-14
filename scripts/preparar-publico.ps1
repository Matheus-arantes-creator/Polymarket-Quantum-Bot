$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$exists = git branch --list public
if ($exists) {
  Write-Output 'A branch public ja existe. O script para sem apagar trabalho e sem push.'
  exit 1
}
$prev = git branch --show-current
git checkout --orphan public
git add -A
& "$PSScriptRoot\varrer-segredos.ps1" $root
if ($LASTEXITCODE -ne 0) {
  git checkout -f $prev
  git branch -D public
  exit 1
}
git commit -m "arvore publica sem historico"
git checkout $prev
Write-Output 'Varredura limpa. Commit local na branch public. Push NAO foi executado.'
exit 0
