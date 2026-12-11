# Builds the Windows installer, with the PDF manual and the PDF API reference inside, and
# places it in the Installer folder for distribution, together with both PDFs and
# SHA256SUMS.txt.  Usage:
#   npm run installer
# Steps: the PDF manual (scripts\build-docs.ps1 -Format pdf, needs XeLaTeX), the API
# reference (scripts\build-api-docs.ps1 -Format pdf, TypeDoc + XeLaTeX), then the app and
# its NSIS installer with both installed next to inkPrez.exe as "inkPrez Manual.pdf"
# (Help > inkPrez Manual, Start menu shortcut) and "inkPrez API Reference.pdf" (Start menu
# shortcut). Set INKPREZ_SKIP_BUILD=1 to package the installer and PDFs of the last build
# without rebuilding. Files of earlier versions in the Installer folder are kept.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$name = "inkPrez_${version}_x64-setup.exe"
$manualName = "inkPrez_${version}_Manual.pdf"
$apiName = "inkPrez_${version}_API-Reference.pdf"
$buildRoot = if ($env:INKPREZ_BUILD_ROOT) { $env:INKPREZ_BUILD_ROOT } else { Join-Path $env:LOCALAPPDATA 'inkPrez-build' }
$manual = Join-Path $buildRoot 'docs-pdf\inkPrez-Manual.pdf'
$api = Join-Path $buildRoot 'api-pdf\inkPrez-API.pdf'
$nsisScript = Join-Path $root 'src-tauri\target\release\nsis\x64\installer.nsi'

if ($env:INKPREZ_SKIP_BUILD -ne '1') {
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-docs.ps1') -Format pdf
  if ($LASTEXITCODE -ne 0) { throw "The PDF manual could not be built (exit code $LASTEXITCODE)." }
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-api-docs.ps1') -Format pdf
  if ($LASTEXITCODE -ne 0) { throw "The PDF API reference could not be built (exit code $LASTEXITCODE)." }

  # The PDFs are bundle resources only for this build, so that npm run app:build works
  # without a TeX installation. Tauri merges this file into tauri.conf.json.
  $config = Join-Path $buildRoot 'installer-config.json'
  $resources = @{
    ($manual -replace '\\', '/') = 'inkPrez Manual.pdf'
    ($api -replace '\\', '/') = 'inkPrez API Reference.pdf'
  }
  $json = @{ bundle = @{ resources = $resources } } | ConvertTo-Json -Depth 5
  [IO.File]::WriteAllText($config, $json, (New-Object Text.UTF8Encoding $false)) # no BOM
  # npm run app:build, called directly: PowerShell may drop the `--` before npm's arguments.
  & node (Join-Path $root 'node_modules\@tauri-apps\cli\tauri.js') build --config $config
  if ($LASTEXITCODE -ne 0) { throw "The app build failed (exit code $LASTEXITCODE)." }
}

$src = Join-Path $root "src-tauri\target\release\bundle\nsis\$name"
if (-not (Test-Path $src)) { throw "Installer not found: $src (run without INKPREZ_SKIP_BUILD to build it)." }
if (-not (Test-Path $manual)) { throw "PDF manual not found: $manual (run npm run docs:pdf)." }
if (-not (Test-Path $api)) { throw "PDF API reference not found: $api (run npm run docs:api)." }
# The installer script Tauri generated for this build lists the files it installs.
foreach ($pdf in @('inkPrez Manual.pdf', 'inkPrez API Reference.pdf')) {
  if (-not (Select-String -Path $nsisScript -SimpleMatch $pdf -Quiet)) {
    throw "The installer does not contain '$pdf' (not in $nsisScript)."
  }
}

$dest = Join-Path $root 'Installer'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item $src (Join-Path $dest $name) -Force
Copy-Item $manual (Join-Path $dest $manualName) -Force
Copy-Item $api (Join-Path $dest $apiName) -Force

# One checksum line per installer and PDF in the folder (sha256sum format).
$files = @(Get-ChildItem $dest -Filter 'inkPrez_*-setup.exe') + @(Get-ChildItem $dest -Filter 'inkPrez_*_Manual.pdf') + @(Get-ChildItem $dest -Filter 'inkPrez_*_API-Reference.pdf')
$lines = $files | Sort-Object Name | ForEach-Object {
  '{0}  {1}' -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant(), $_.Name
}
# LF line endings: `sha256sum -c` (Linux, macOS, Git Bash) misreads CRLF file names.
[IO.File]::WriteAllText((Join-Path $dest 'SHA256SUMS.txt'), (($lines -join "`n") + "`n"), [Text.Encoding]::ASCII)

$size = [math]::Round((Get-Item (Join-Path $dest $name)).Length / 1MB, 2)
Write-Host "Installer ready: Installer\$name ($size MB, includes the PDF manual and API reference)"
Write-Host "Manual:          Installer\$manualName"
Write-Host "API reference:   Installer\$apiName"
Write-Host "Checksums:       Installer\SHA256SUMS.txt"
