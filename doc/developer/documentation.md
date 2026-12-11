# Documentation

This documentation lives in the `doc/` folder. It is written in Markdown
([MyST](https://myst-parser.readthedocs.io)) and built with
[Sphinx](https://www.sphinx-doc.org): as a website with the Read the Docs theme, and as a
PDF manual with LaTeX. The installer includes the PDF manual.

```text
doc/
  conf.py               Sphinx configuration (version read from package.json)
  requirements.txt      pinned Sphinx, MyST and theme versions
  index.md              start page and table of contents of the website
  manual.md             table of contents of the PDF manual (one part per heading)
  introduction.md       first chapter of the PDF manual
  _include/intro.md     the introduction, shared by index.md and introduction.md
  installation.md, quickstart.md, troubleshooting.md, changelog.md
  user-guide/           using inkPrez
  reference/            annotation file format, Beamer tips
  developer/            architecture, building, testing, releasing, this page
  api/                  configuration and start page of the API reference (npm run docs:api)
  screenshots/          screenshots, generated from the app (npm run docs:screenshots)
  _static/custom.css    small style additions
.readthedocs.yaml       Read the Docs build configuration (project root)
```

## Build locally

```powershell
npm run docs          # the website and the PDF manual
npm run docs:html     # the website only
npm run docs:pdf      # the PDF manual only
```

`scripts/build-docs.ps1` creates a Python environment in
`%LOCALAPPDATA%\inkPrez-build\docs-venv` (once), installs `doc/requirements.txt` and
runs Sphinx with warnings treated as errors, like Read the Docs. Every build starts from
scratch. The results are written outside the project, so that synced project folders
stay small:

- the website: `%LOCALAPPDATA%\inkPrez-build\docs-html\index.html`;
- the PDF manual: `%LOCALAPPDATA%\inkPrez-build\docs-pdf\inkPrez-Manual.pdf`.

Without the script:

```powershell
python -m pip install -r doc/requirements.txt
python -m sphinx -W -b html doc doc/_build/html
python -m sphinx -W -b latex doc doc/_build/latex
cd doc/_build/latex; latexmk -pdfxe inkPrez-Manual.tex
```

## The PDF manual

The PDF needs a TeX distribution with **XeLaTeX** and **latexmk** on `PATH`: TeX Live
(the full scheme has everything) or MiKTeX (installs missing packages on first use). The
text is set in GNU FreeFont (FreeSerif, FreeSans, FreeMono), Sphinx's default for
XeLaTeX, which has the arrows, check marks and other symbols the pages use. The build
fails when a character is missing from the fonts, because XeLaTeX would otherwise just
leave it out.

The manual starts at `manual.md`: each heading there becomes a part of the book (Getting
started, User guide, Reference, Development) and each page a chapter. The website starts
at `index.md`. When you add a page, add it to the toctrees of both files. `conf.py` keeps
`manual.md` and `introduction.md` out of the website, so its navigation is not affected.

`doc/conf.py` also works around a clash between Sphinx 9.2 and TeX Live 2025 (the
`array` package release that Sphinx asks for), and gives the running head the height it
needs.

## The API reference

The API reference describes the TypeScript source in `src/`, one chapter per module. It
is generated from the code and its `/** ... */` comments, so it stays in step with the
code: document exported classes, interfaces, functions and their members with such
comments, and they appear in the reference.

```powershell
npm run docs:api                    # HTML site and PDF
npm run docs:api -- -Format pdf     # PDF only (or html)
```

`scripts/build-api-docs.ps1` works in three steps, all in `%LOCALAPPDATA%\inkPrez-build`:

1. [TypeDoc](https://typedoc.org) with
   [typedoc-plugin-markdown](https://typedoc-plugin-markdown.org) writes one Markdown page
   per module (`scripts/api-docs/typedoc.json`; private members are left out). TypeDoc
   needs the TypeScript compiler API, which TypeScript 7 (the app's compiler) no longer
   has, so TypeDoc and a TypeScript 6 are installed apart from the app, in `api-tools`,
   from the pinned versions in `scripts/api-docs/package.json`. TypeDoc warnings, such as
   a broken `{@link}`, fail the build.
2. The pages are copied with `doc/api/` (Sphinx configuration, start page, overview) into
   `api-src`.
3. Sphinx builds the site (`api-html\index.html`) and, with XeLaTeX, the PDF
   (`api-pdf\inkPrez-API.pdf`), with the same look and checks as the manual.
   `doc/api/conf.py` takes its LaTeX settings from `doc/conf.py`; in the PDF each heading
   of `doc/api/index.md` becomes a part and each module a chapter.

`npm run installer` builds the PDF and ships it as `inkPrez API Reference.pdf`. The API
reference is not part of the Read the Docs site: building it needs Node.js.

## Screenshots

The screenshots in `doc/screenshots/` are taken from the real interface (browser
mode, light theme, with the app's title bar) by a script, so they can be refreshed after
UI changes:

```powershell
npm run dev                    # terminal 1
npm run docs:screenshots       # terminal 2
```

`scripts/docs-screenshots.mjs` opens the demo decks in Microsoft Edge, annotates a slide,
presents, uses the three pointers, opens the dialogs and the overview, inserts a
whiteboard, switches to the dark theme and plays a video, saving one image per step.

## Publish on Read the Docs

1. Put the project in a Git repository hosted on GitHub, GitLab or Bitbucket.
2. Sign in at [readthedocs.org](https://readthedocs.org) (or Read the Docs for Business
   for private repositories) and **import** the repository.
3. Read the Docs finds `.readthedocs.yaml`, installs `doc/requirements.txt` and builds
   `doc/conf.py` with Python 3.13. Warnings fail the build, as locally. It also builds
   the PDF manual (`formats: [pdf]`) and offers it as a download.
4. Every push to the default branch rebuilds the documentation. Tags can be activated
   as versions (for example `v0.2.0`).

## Writing style

- Write for presenters first: what to do, which key or menu, what happens.
- Name menu commands as **Menu → Command**, keys with the `{kbd}` role.
- When behaviour changes, update the page and `changelog.md` in the same change.
