# Builds the Windows installer and places it in the Installer folder for distribution,
# together with SHA256SUMS.txt.  Usage:  npm run installer
# Set INKBEAM_SKIP_BUILD=1 to package the installer of the last build without rebuilding.
# Installers of earlier versions in the Installer folder are kept.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$name = "InkBeam_${version}_x64-setup.exe"

if ($env:INKBEAM_SKIP_BUILD -ne '1') {
  & npm run app:build
  if ($LASTEXITCODE -ne 0) { throw "The app build failed (exit code $LASTEXITCODE)." }
}

$src = Join-Path $root "src-tauri\target\release\bundle\nsis\$name"
if (-not (Test-Path $src)) { throw "Installer not found: $src (run without INKBEAM_SKIP_BUILD to build it)." }

$dest = Join-Path $root 'Installer'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item $src (Join-Path $dest $name) -Force

# One checksum line per installer in the folder (sha256sum format).
$lines = Get-ChildItem $dest -Filter 'InkBeam_*-setup.exe' | Sort-Object Name | ForEach-Object {
  '{0}  {1}' -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant(), $_.Name
}
# LF line endings: `sha256sum -c` (Linux, macOS, Git Bash) misreads CRLF file names.
[IO.File]::WriteAllText((Join-Path $dest 'SHA256SUMS.txt'), (($lines -join "`n") + "`n"), [Text.Encoding]::ASCII)

$size = [math]::Round((Get-Item (Join-Path $dest $name)).Length / 1MB, 2)
Write-Host "Installer ready: Installer\$name ($size MB)"
Write-Host "Checksums:       Installer\SHA256SUMS.txt"
