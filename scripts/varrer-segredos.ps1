$ErrorActionPreference = 'Stop'
$root = if ($args[0]) { $args[0] } else { Split-Path -Parent $PSScriptRoot }
$hits = @()
$ext = @('.ts','.js','.md','.php','.json','.ps1','.sh','.example','.yml','.yaml')
$files = New-Object System.Collections.Generic.List[string]
function Walk([string]$dir) {
  foreach ($item in [System.IO.Directory]::EnumerateFileSystemEntries($dir)) {
    $name = [System.IO.Path]::GetFileName($item)
    if ($name -in @('node_modules','dist','data','.git')) { continue }
    if ($name -eq 'package-lock.json') { continue }
    if ([System.IO.Directory]::Exists($item)) { Walk $item; continue }
    if ($ext -contains [System.IO.Path]::GetExtension($item)) { $files.Add($item) }
  }
}
Walk $root
foreach ($path in $files) {
  $i = 0
  foreach ($line in [System.IO.File]::ReadAllLines($path)) {
    $i++
    if ($line -match 'PRIVATE_KEY\s*=\s*[''"]?0x[0-9a-fA-F]{8,}') { $hits += "${path}:$i PRIVATE_KEY" }
    if ($line -match '(APP_SECRET|PRIVY_APP_SECRET|BUILDER_SECRET|BUILDER_API_SECRET)\s*=\s*[A-Za-z0-9+/=]{8,}') { $hits += "${path}:$i segredo" }
    if ($line -match '[0-9a-fA-F]{64}') { $hits += "${path}:$i hex64" }
  }
}
if ($hits.Count -gt 0) {
  $hits | ForEach-Object { Write-Output $_ }
  exit 1
}
Write-Output "varredura limpa em $root"
exit 0
