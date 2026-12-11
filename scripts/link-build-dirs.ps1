# Keeps heavy, generated folders (node_modules, dist, src-tauri\target) out of cloud-synced
# folders such as Box Drive / OneDrive. Each folder lives under a local build root and is
# linked into the project with a directory junction. Safe to run repeatedly.
#
#   powershell -ExecutionPolicy Bypass -File scripts\link-build-dirs.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\link-build-dirs.ps1 -BuildRoot D:\builds\inkprez
#
# Not needed when the project lives in a normal (non-synced) folder.
# NOTE: plain `npm install` replaces a junctioned node_modules with a real folder, so install
# packages with scripts\install-deps.ps1 (npm run deps) instead.
param(
  [string]$BuildRoot = (Join-Path $env:LOCALAPPDATA 'inkPrez-build')
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot

$links = [ordered]@{
  'node_modules'     = (Join-Path $BuildRoot 'npm\node_modules')
  'dist'             = (Join-Path $BuildRoot 'dist')
  'src-tauri\target' = (Join-Path $BuildRoot 'src-tauri_target')
}

foreach ($rel in $links.Keys) {
  $link = Join-Path $project $rel
  $target = $links[$rel]
  New-Item -ItemType Directory -Force -Path $target | Out-Null
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $link) | Out-Null

  if (Test-Path -LiteralPath $link) {
    $item = Get-Item -LiteralPath $link -Force
    if ($item.LinkType -eq 'Junction') {
      Write-Host "ok      $rel -> $($item.Target)"
    } else {
      Write-Warning "$rel already exists as a real folder; leaving it untouched (move or delete it, then re-run)."
    }
    continue
  }
  New-Item -ItemType Junction -Path $link -Target $target | Out-Null
  Write-Host "linked  $rel -> $target"
}
