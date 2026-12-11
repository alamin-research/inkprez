# Sphinx configuration of the inkPrez API reference (HTML and PDF). Built by
# scripts/build-api-docs.ps1 (npm run docs:api), which copies this folder to a staging
# folder outside the project and has TypeDoc write one Markdown page per source module into
# its reference/ folder. Look and PDF settings come from the manual's configuration.
import importlib.util
import os
import sys
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ in doc/ from loading the manual's conf.py

ROOT = Path(os.environ.get('INKPREZ_ROOT') or Path(__file__).resolve().parents[2])

_spec = importlib.util.spec_from_file_location('manual_conf', ROOT / 'doc' / 'conf.py')
_manual = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_manual)

project = 'inkPrez'
author = _manual.author
copyright = _manual.copyright
release = _manual.release
version = _manual.version

extensions = ['myst_parser']
source_suffix = {'.md': 'markdown'}
myst_enable_extensions = ['colon_fence', 'deflist', 'attrs_inline', 'substitution']
myst_substitutions = {'release': release}
# TypeDoc links to members, which are headings down to level 6.
myst_heading_anchors = 6
exclude_patterns = ['reference/modules.md', 'Thumbs.db', '.DS_Store']
templates_path = []

html_theme = 'sphinx_rtd_theme'
html_title = f'inkPrez {release} API reference'
html_short_title = 'inkPrez API'
html_logo = str(ROOT / 'public' / 'logo.svg')
html_favicon = str(ROOT / 'public' / 'logo.svg')
html_theme_options = {'navigation_depth': 2, 'collapse_navigation': True}
html_show_sourcelink = False

latex_engine = _manual.latex_engine
latex_documents = [('index', 'inkPrez-API.tex', 'inkPrez API Reference', author, 'manual')]
latex_toplevel_sectioning = 'part'
latex_logo = str(ROOT / 'src-tauri' / 'icons' / '128x128@2x.png')
latex_show_urls = 'no'
latex_show_pagerefs = False
latex_domain_indices = False
latex_use_xindy = False
latex_elements = dict(_manual.latex_elements)
# The contents list parts and modules (index.md: maxdepth 2); the PDF bookmarks also list
# the classes, interfaces and functions.
latex_elements['preamble'] = latex_elements.get('preamble', '') + r'\hypersetup{bookmarksdepth=2}'
