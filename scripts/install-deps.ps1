# Box-safe replacement for `npm install` (see link-build-dirs.ps1 for the reason).
# Runs npm inside the local build root, then copies package.json / package-lock.json back.
#
#   npm run deps                          # install everything from package.json
#   npm run deps -- -D some-package       # add a dependency (all args go to `npm install`)
#
# The build root defaults to %LOCALAPPDATA%\inkPrez-build; set INKPREZ_BUILD_ROOT to change it.
# No param() block on purpose: every argument (including ones like -D) is passed to npm as is.

$ErrorActionPreference = 'Stop'
$BuildRoot = if ($env:INKPREZ_BUILD_ROOT) { $env:INKPREZ_BUILD_ROOT } else { Join-Path $env:LOCALAPPDATA 'inkPrez-build' }
$NpmArgs = @($args)
$project = Split-Path -Parent $PSScriptRoot
& (Join-Path $PSScriptRoot 'link-build-dirs.ps1') -BuildRoot $BuildRoot

$npmDir = Join-Path $BuildRoot 'npm'
New-Item -ItemType Directory -Force -Path $npmDir | Out-Null
foreach ($f in @('package.json', 'package-lock.json')) {
  $src = Join-Path $project $f
  if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination $npmDir -Force }
}

Push-Location $npmDir
try {
  & npm install --no-fund --no-audit @NpmArgs
  if ($LASTEXITCODE -ne 0) { throw "npm install failed ($LASTEXITCODE)" }
} finally {
  Pop-Location
}

foreach ($f in @('package.json', 'package-lock.json')) {
  Copy-Item -LiteralPath (Join-Path $npmDir $f) -Destination $project -Force
}
Write-Host 'Dependencies installed in' (Join-Path $npmDir 'node_modules')
