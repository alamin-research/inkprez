# Sphinx configuration of the InkBeam documentation: HTML (Read the Docs) and the PDF manual
# (LaTeX). Built by Read the Docs (../.readthedocs.yaml) or locally with `npm run docs`.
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

# _include: text included by several pages (the introduction).
exclude_patterns = ['_build', '_include', 'Thumbs.db', '.DS_Store', 'README.md']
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

# ---- PDF manual (LaTeX, XeLaTeX) -----------------------------------------------------------
# npm run docs:pdf builds it; the Windows installer ships it as "InkBeam Manual.pdf".
# The book starts at manual.md: one part per group of pages, one chapter per page, and the
# introduction (the website's start page) as the first chapter.
latex_engine = 'xelatex'
latex_documents = [('manual', 'InkBeam-Manual.tex', 'InkBeam Manual', author, 'manual')]
latex_toplevel_sectioning = 'part'
latex_logo = '../src-tauri/icons/128x128@2x.png'
latex_show_urls = 'footnote'
latex_show_pagerefs = False
latex_domain_indices = False
latex_use_xindy = False
latex_elements = {
    'papersize': 'a4paper',
    'pointsize': '11pt',
    'releasename': 'Version',
    'figure_align': 'H',
    'extraclassoptions': 'openany,oneside',  # read on screen: no blank pages
    'geometry': r'\usepackage[headheight=14pt]{geometry}',  # room for the 11pt running head
    'printindex': '',  # nothing is indexed
    # Sphinx 9.2 asks for array.sty's release "v2.6" whenever array-2024-06-01.sty exists.
    # TeX Live 2025 has that file (in its latex-dev tree) but its array.sty, v2.6n, does not
    # know the name, and LaTeX stops. Before array 2.7 (June 2026 LaTeX format) the current
    # array is the release Sphinx wants: load it first, which turns the request into a no-op.
    'passoptionstopackages': r'\IfFormatAtLeastTF{2026-06-01}{}{\RequirePackage{array}}',
    # GNU FreeFont (Sphinx's default for XeLaTeX) has the arrows, check marks and other
    # symbols the text uses. Its italic and bold serif faces lack the status bar's dot and
    # warning sign: those two always come from the upright face.
    'fontpkg': r'''
\setmainfont{FreeSerif}[Extension=.otf, UprightFont=*, ItalicFont=*Italic, BoldFont=*Bold, BoldItalicFont=*BoldItalic]
\setsansfont{FreeSans}[Extension=.otf, UprightFont=*, ItalicFont=*Oblique, BoldFont=*Bold, BoldItalicFont=*BoldOblique]
\setmonofont{FreeMono}[Extension=.otf, UprightFont=*, ItalicFont=*Oblique, BoldFont=*Bold, BoldItalicFont=*BoldOblique, Scale=0.95]
\newfontfamily\InkBeamSymbols{FreeSerif}[Extension=.otf, UprightFont=*, ItalicFont=*, BoldFont=*, BoldItalicFont=*]
\usepackage{newunicodechar}
\newunicodechar{●}{{\InkBeamSymbols\symbol{9679}}}
\newunicodechar{⚠}{{\InkBeamSymbols\symbol{9888}}}
''',
    'sphinxsetup': ', '.join([
        'TitleColor={RGB}{35,70,214}',
        'InnerLinkColor={RGB}{35,70,214}',
        'OuterLinkColor={RGB}{35,70,214}',
        'VerbatimColor={RGB}{244,245,248}',
        'VerbatimBorderColor={RGB}{214,218,226}',
        'hmargin={2.2cm,2.2cm}',
        'vmargin={2.4cm,2.6cm}',
    ]),
}


# Pages of the PDF manual only. In other builds they would be a second table of contents,
# and the website's navigation (previous / next, breadcrumbs) would follow it.
LATEX_ONLY_PAGES = ['manual.md', 'introduction.md']


def _drop_latex_only_pages(app):
    if app.builder.format != 'latex':
        app.config.exclude_patterns.extend(LATEX_ONLY_PAGES)


def setup(app):
    app.connect('builder-inited', _drop_latex_only_pages)
