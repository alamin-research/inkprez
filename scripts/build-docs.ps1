# Builds the documentation in doc/ with Sphinx, the same way Read the Docs does (warnings
# are errors):
#   npm run docs        HTML site and PDF manual
#   npm run docs:html   HTML site only
#   npm run docs:pdf    PDF manual only (LaTeX)
# The Python environment and the output stay outside the (Box-synced) project folder:
#   %LOCALAPPDATA%\InkBeam-build\docs-venv                     Sphinx + MyST + Read the Docs theme
#   %LOCALAPPDATA%\InkBeam-build\docs-html                     the site (open index.html)
#   %LOCALAPPDATA%\InkBeam-build\docs-pdf\InkBeam-Manual.pdf   the PDF manual
# Every build starts from scratch. Set INKBEAM_BUILD_ROOT to use a different folder.
# Needs Python 3.13 or newer on PATH (Sphinx 9.2, see doc\requirements.txt), and for the PDF
# a TeX distribution with XeLaTeX, latexmk and the GNU FreeFont fonts (TeX Live or MiKTeX).
param(
  [ValidateSet('all', 'html', 'pdf')]
  [string]$Format = 'all'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$buildRoot = if ($env:INKBEAM_BUILD_ROOT) { $env:INKBEAM_BUILD_ROOT } else { Join-Path $env:LOCALAPPDATA 'InkBeam-build' }
$venv = Join-Path $buildRoot 'docs-venv'
$py = Join-Path $venv 'Scripts\python.exe'
$doc = Join-Path $root 'doc'

if ($Format -ne 'html' -and -not (Get-Command latexmk -ErrorAction SilentlyContinue)) {
  throw 'The PDF manual needs a TeX distribution with XeLaTeX and latexmk on PATH (TeX Live or MiKTeX).'
}
if (-not (Test-Path $py)) {
  & python -c "import sys; sys.exit(0 if sys.version_info >= (3, 13) else 1)"
  if ($LASTEXITCODE -ne 0) { throw 'The documentation needs Python 3.13 or newer on PATH (Sphinx 9.2).' }
  Write-Host "Creating the documentation environment in $venv"
  & python -m venv $venv
  if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python environment.' }
}
& $py -m pip install --quiet --disable-pip-version-check -r (Join-Path $doc 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'pip could not install doc\requirements.txt.' }

# Sphinx never deletes stale output files (moved or removed pages and images) and a reused
# environment can rename images (name1.png): always build from scratch, like Read the Docs.
function Reset-Dir([string[]]$dirs) {
  foreach ($dir in $dirs) {
    if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
  }
}

if ($Format -ne 'pdf') {
  $out = Join-Path $buildRoot 'docs-html'
  $doctrees = Join-Path $buildRoot 'docs-doctrees'
  Reset-Dir @($out, $doctrees)
  & $py -m sphinx -W --keep-going -b html -d $doctrees $doc $out
  if ($LASTEXITCODE -ne 0) { throw "Sphinx reported warnings or errors (exit code $LASTEXITCODE)." }
  Write-Host "HTML documentation: $out\index.html"
}

if ($Format -ne 'html') {
  $latex = Join-Path $buildRoot 'docs-latex'
  $doctrees = Join-Path $buildRoot 'docs-doctrees-latex'
  $pdfDir = Join-Path $buildRoot 'docs-pdf'
  Reset-Dir @($latex, $doctrees, $pdfDir)
  & $py -m sphinx -W --keep-going -b latex -d $doctrees $doc $latex
  if ($LASTEXITCODE -ne 0) { throw "Sphinx reported warnings or errors (exit code $LASTEXITCODE)." }
  Push-Location $latex
  try {
    # Sphinx writes a latexmkrc that runs XeLaTeX (doc\conf.py: latex_engine).
    & latexmk -pdfxe -interaction=nonstopmode -halt-on-error -file-line-error InkBeam-Manual.tex > latexmk-output.txt
    if ($LASTEXITCODE -ne 0) {
      Get-Content latexmk-output.txt -Tail 40 | Write-Host
      throw "LaTeX could not build the PDF manual (exit code $LASTEXITCODE); see $latex\InkBeam-Manual.log"
    }
    # A glyph missing from the fonts is only a log message in XeLaTeX: treat it as an error.
    $missing = Select-String -Path InkBeam-Manual.log -Pattern 'Missing character' -Encoding utf8
    if ($missing) {
      $missing | Select-Object -First 10 | ForEach-Object { Write-Host $_.Line }
      throw 'The PDF manual uses characters its fonts do not have (see above).'
    }
  } finally {
    Pop-Location
  }
  New-Item -ItemType Directory -Force $pdfDir | Out-Null
  Copy-Item (Join-Path $latex 'InkBeam-Manual.pdf') $pdfDir
  Write-Host "PDF manual: $pdfDir\InkBeam-Manual.pdf"
}
