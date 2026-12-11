# Builds the API reference of the TypeScript source: TypeDoc writes one Markdown page per
# module, Sphinx makes an HTML site and a PDF of them (same look as the manual).
#   npm run docs:api        HTML site and PDF
#   npm run docs:api -- -Format pdf    (or html)
# Everything stays outside the (Box-synced) project folder:
#   %LOCALAPPDATA%\inkPrez-build\api-tools                  TypeDoc (scripts\api-docs\package.json)
#   %LOCALAPPDATA%\inkPrez-build\api-src                    doc\api + the generated reference\*.md
#   %LOCALAPPDATA%\inkPrez-build\api-html                   the site (open index.html)
#   %LOCALAPPDATA%\inkPrez-build\api-pdf\inkPrez-API.pdf    the PDF
# TypeDoc has its own TypeScript 6: it needs the compiler API, which TypeScript 7 (the app's)
# no longer has. Needs Node.js, Python 3.13+ and, for the PDF, XeLaTeX and latexmk, like
# build-docs.ps1 (whose Python environment it shares). Set INKPREZ_BUILD_ROOT to use a
# different folder.
param(
  [ValidateSet('all', 'html', 'pdf')]
  [string]$Format = 'all'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$buildRoot = if ($env:INKPREZ_BUILD_ROOT) { $env:INKPREZ_BUILD_ROOT } else { Join-Path $env:LOCALAPPDATA 'inkPrez-build' }
$py = Join-Path $buildRoot 'docs-venv\Scripts\python.exe'
$toolsSrc = Join-Path $PSScriptRoot 'api-docs'
$tools = Join-Path $buildRoot 'api-tools'
$stage = Join-Path $buildRoot 'api-src'

function Reset-Dir([string[]]$dirs) {
  foreach ($dir in $dirs) {
    if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
  }
}

if ($Format -ne 'html' -and -not (Get-Command latexmk -ErrorAction SilentlyContinue)) {
  throw 'The PDF needs a TeX distribution with XeLaTeX and latexmk on PATH (TeX Live or MiKTeX).'
}

# ---- TypeDoc (installed again when scripts\api-docs\package.json changes) -------------------
$pkg = Join-Path $toolsSrc 'package.json'
$installed = Join-Path $tools 'package.json'
$typedoc = Join-Path $tools 'node_modules\typedoc\bin\typedoc'
$current = (Test-Path $installed) -and (Test-Path $typedoc) -and ((Get-FileHash $pkg).Hash -eq (Get-FileHash $installed).Hash)
if (-not $current) {
  Write-Host "Installing TypeDoc in $tools"
  New-Item -ItemType Directory -Force $tools | Out-Null
  Copy-Item $pkg $tools -Force
  Push-Location $tools
  try {
    & npm install --no-fund --no-audit --no-package-lock
    if ($LASTEXITCODE -ne 0) { throw "npm could not install TypeDoc (exit code $LASTEXITCODE)." }
  } finally {
    Pop-Location
  }
}

# ---- Markdown pages -----------------------------------------------------------------------
Reset-Dir @($stage)
New-Item -ItemType Directory -Force $stage | Out-Null
Copy-Item (Join-Path $root 'doc\api\*') $stage -Recurse
& node $typedoc --options (Join-Path $toolsSrc 'typedoc.json') --out (Join-Path $stage 'reference') --treatWarningsAsErrors
if ($LASTEXITCODE -ne 0) { throw "TypeDoc reported warnings or errors (exit code $LASTEXITCODE)." }

# ---- Sphinx (the Python environment of build-docs.ps1) ------------------------------------
if (-not (Test-Path $py)) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-docs.ps1') -Format html
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $py)) { throw 'Could not set up the documentation environment (see build-docs.ps1).' }
}
$env:INKPREZ_ROOT = $root # doc\api\conf.py reads the manual's settings from here

if ($Format -ne 'pdf') {
  $out = Join-Path $buildRoot 'api-html'
  $doctrees = Join-Path $buildRoot 'api-doctrees'
  Reset-Dir @($out, $doctrees)
  & $py -m sphinx -W --keep-going -q -b html -d $doctrees $stage $out
  if ($LASTEXITCODE -ne 0) { throw "Sphinx reported warnings or errors (exit code $LASTEXITCODE)." }
  Write-Host "HTML API reference: $out\index.html"
}

if ($Format -ne 'html') {
  $latex = Join-Path $buildRoot 'api-latex'
  $doctrees = Join-Path $buildRoot 'api-doctrees-latex'
  $pdfDir = Join-Path $buildRoot 'api-pdf'
  Reset-Dir @($latex, $doctrees, $pdfDir)
  & $py -m sphinx -W --keep-going -q -b latex -d $doctrees $stage $latex
  if ($LASTEXITCODE -ne 0) { throw "Sphinx reported warnings or errors (exit code $LASTEXITCODE)." }
  Push-Location $latex
  try {
    & latexmk -pdfxe -interaction=nonstopmode -halt-on-error -file-line-error inkPrez-API.tex > latexmk-output.txt
    if ($LASTEXITCODE -ne 0) {
      Get-Content latexmk-output.txt -Tail 40 | Write-Host
      throw "LaTeX could not build the API PDF (exit code $LASTEXITCODE); see $latex\inkPrez-API.log"
    }
    $missing = Select-String -Path inkPrez-API.log -Pattern 'Missing character' -Encoding utf8
    if ($missing) {
      $missing | Select-Object -First 10 | ForEach-Object { Write-Host $_.Line }
      throw 'The API PDF uses characters its fonts do not have (see above).'
    }
  } finally {
    Pop-Location
  }
  New-Item -ItemType Directory -Force $pdfDir | Out-Null
  Copy-Item (Join-Path $latex 'inkPrez-API.pdf') $pdfDir
  Write-Host "PDF API reference: $pdfDir\inkPrez-API.pdf"
}
