# Sphinx configuration of the InkBeam documentation (built by Read the Docs, see
# ../.readthedocs.yaml, or locally with `npm run docs`).
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

project = 'InkBeam'
author = 'InkBeam contributors'
copyright = '2026, InkBeam contributors'
release = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
version = '.'.join(release.split('.')[:2])

extensions = ['myst_parser']
source_suffix = {'.md': 'markdown'}
myst_enable_extensions = ['colon_fence', 'deflist', 'attrs_inline', 'substitution']
myst_heading_anchors = 3
myst_substitutions = {'release': release}

exclude_patterns = ['_build', 'Thumbs.db', '.DS_Store', 'README.md']
templates_path = []

html_theme = 'sphinx_rtd_theme'
html_title = f'InkBeam {release} documentation'
html_short_title = 'InkBeam'
html_logo = '../public/logo.svg'
html_favicon = '../public/logo.svg'
html_static_path = ['_static']
html_css_files = ['custom.css']
html_theme_options = {
    'navigation_depth': 3,
    'collapse_navigation': False,
    'logo_only': False,
}
html_show_sourcelink = False
