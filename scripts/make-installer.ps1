# Builds the Windows installer, with the PDF manual inside, and places it in the Installer
# folder for distribution, together with the manual and SHA256SUMS.txt.  Usage:
#   npm run installer
# Steps: the PDF manual (scripts\build-docs.ps1 -Format pdf, needs XeLaTeX), then the app
# and its NSIS installer with the manual installed next to InkBeam.exe as
# "InkBeam Manual.pdf" (Help > InkBeam Manual, Start menu shortcut). Set
# INKBEAM_SKIP_BUILD=1 to package the installer and manual of the last build without
# rebuilding. Installers and manuals of earlier versions in the Installer folder are kept.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$name = "InkBeam_${version}_x64-setup.exe"
$manualName = "InkBeam_${version}_Manual.pdf"
$buildRoot = if ($env:INKBEAM_BUILD_ROOT) { $env:INKBEAM_BUILD_ROOT } else { Join-Path $env:LOCALAPPDATA 'InkBeam-build' }
$manual = Join-Path $buildRoot 'docs-pdf\InkBeam-Manual.pdf'
$nsisScript = Join-Path $root 'src-tauri\target\release\nsis\x64\installer.nsi'

if ($env:INKBEAM_SKIP_BUILD -ne '1') {
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-docs.ps1') -Format pdf
  if ($LASTEXITCODE -ne 0) { throw "The PDF manual could not be built (exit code $LASTEXITCODE)." }

  # The manual is a bundle resource only for this build, so that npm run app:build works
  # without a TeX installation. Tauri merges this file into tauri.conf.json.
  $config = Join-Path $buildRoot 'installer-config.json'
  $json = @{ bundle = @{ resources = @{ ($manual -replace '\\', '/') = 'InkBeam Manual.pdf' } } } | ConvertTo-Json -Depth 5
  [IO.File]::WriteAllText($config, $json, (New-Object Text.UTF8Encoding $false)) # no BOM
  # npm run app:build, called directly: PowerShell may drop the `--` before npm's arguments.
  & node (Join-Path $root 'node_modules\@tauri-apps\cli\tauri.js') build --config $config
  if ($LASTEXITCODE -ne 0) { throw "The app build failed (exit code $LASTEXITCODE)." }
}

$src = Join-Path $root "src-tauri\target\release\bundle\nsis\$name"
if (-not (Test-Path $src)) { throw "Installer not found: $src (run without INKBEAM_SKIP_BUILD to build it)." }
if (-not (Test-Path $manual)) { throw "PDF manual not found: $manual (run npm run docs:pdf)." }
# The installer script Tauri generated for this build lists the files it installs.
if (-not (Select-String -Path $nsisScript -SimpleMatch 'InkBeam Manual.pdf' -Quiet)) {
  throw "The installer does not contain the PDF manual (no 'InkBeam Manual.pdf' in $nsisScript)."
}

$dest = Join-Path $root 'Installer'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item $src (Join-Path $dest $name) -Force
Copy-Item $manual (Join-Path $dest $manualName) -Force

# One checksum line per installer and manual in the folder (sha256sum format).
$files = @(Get-ChildItem $dest -Filter 'InkBeam_*-setup.exe') + @(Get-ChildItem $dest -Filter 'InkBeam_*_Manual.pdf')
$lines = $files | Sort-Object Name | ForEach-Object {
  '{0}  {1}' -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant(), $_.Name
}
# LF line endings: `sha256sum -c` (Linux, macOS, Git Bash) misreads CRLF file names.
[IO.File]::WriteAllText((Join-Path $dest 'SHA256SUMS.txt'), (($lines -join "`n") + "`n"), [Text.Encoding]::ASCII)

$size = [math]::Round((Get-Item (Join-Path $dest $name)).Length / 1MB, 2)
Write-Host "Installer ready: Installer\$name ($size MB, includes the PDF manual)"
Write-Host "Manual:          Installer\$manualName"
Write-Host "Checksums:       Installer\SHA256SUMS.txt"
