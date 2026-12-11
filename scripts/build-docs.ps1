# Builds the HTML documentation in doc/ with Sphinx, the same way Read the Docs does
# (warnings are errors). Usage:  npm run docs
# The Python environment and the output stay outside the (Box-synced) project folder:
#   %LOCALAPPDATA%\InkBeam-build\docs-venv   Sphinx + MyST + Read the Docs theme
#   %LOCALAPPDATA%\InkBeam-build\docs-html   the built site (open index.html; rebuilt from scratch)
# Set INKBEAM_BUILD_ROOT to use a different folder. Needs Python 3.13 or newer on PATH
# (Sphinx 9.2, see doc\requirements.txt; .readthedocs.yaml uses the same Python).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$buildRoot = if ($env:INKBEAM_BUILD_ROOT) { $env:INKBEAM_BUILD_ROOT } else { Join-Path $env:LOCALAPPDATA 'InkBeam-build' }
$venv = Join-Path $buildRoot 'docs-venv'
$out = Join-Path $buildRoot 'docs-html'
$doctrees = Join-Path $buildRoot 'docs-doctrees'
$py = Join-Path $venv 'Scripts\python.exe'

if (-not (Test-Path $py)) {
  & python -c "import sys; sys.exit(0 if sys.version_info >= (3, 13) else 1)"
  if ($LASTEXITCODE -ne 0) { throw 'The documentation needs Python 3.13 or newer on PATH (Sphinx 9.2).' }
  Write-Host "Creating the documentation environment in $venv"
  & python -m venv $venv
  if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python environment.' }
}
& $py -m pip install --quiet --disable-pip-version-check -r (Join-Path $root 'doc\requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'pip could not install doc\requirements.txt.' }

# Always a clean build, like Read the Docs: Sphinx never deletes stale output files (moved or
# removed pages and images) and a reused environment can rename images (name1.png).
foreach ($dir in @($out, $doctrees)) {
  if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
}
& $py -m sphinx -W --keep-going -b html -d $doctrees (Join-Path $root 'doc') $out
if ($LASTEXITCODE -ne 0) { throw "Sphinx reported warnings or errors (exit code $LASTEXITCODE)." }
Write-Host "Documentation built: $out\index.html"
