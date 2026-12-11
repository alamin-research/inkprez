# Documentation

This documentation lives in the `doc/` folder. It is written in Markdown
([MyST](https://myst-parser.readthedocs.io)) and built with
[Sphinx](https://www.sphinx-doc.org) and the Read the Docs theme.

```text
doc/
  conf.py               Sphinx configuration (version read from package.json)
  requirements.txt      pinned Sphinx, MyST and theme versions
  index.md              start page and table of contents
  installation.md, quickstart.md, troubleshooting.md, changelog.md
  user-guide/           using InkBeam
  reference/            annotation file format, Beamer tips
  developer/            architecture, building, testing, releasing, this page
  screenshots/          screenshots, generated from the app (npm run docs:screenshots)
  _static/custom.css    small style additions
.readthedocs.yaml       Read the Docs build configuration (project root)
```

## Build locally

```powershell
npm run docs
```

`scripts/build-docs.ps1` creates a Python environment in
`%LOCALAPPDATA%\InkBeam-build\docs-venv` (once), installs `doc/requirements.txt` and
runs Sphinx with warnings treated as errors, like Read the Docs. The site is written to
`%LOCALAPPDATA%\InkBeam-build\docs-html`; open `index.html` there. Both folders are
outside the project so that synced project folders stay small.

Without the script:

```powershell
python -m pip install -r doc/requirements.txt
python -m sphinx -W -b html doc doc/_build/html
```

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
whiteboard and switches to the dark theme, saving one image per step.

## Publish on Read the Docs

1. Put the project in a Git repository hosted on GitHub, GitLab or Bitbucket.
2. Sign in at [readthedocs.org](https://readthedocs.org) (or Read the Docs for Business
   for private repositories) and **import** the repository.
3. Read the Docs finds `.readthedocs.yaml`, installs `doc/requirements.txt` and builds
   `doc/conf.py` with Python 3.13. Warnings fail the build, as locally.
4. Every push to the default branch rebuilds the documentation. Tags can be activated
   as versions (for example `v0.2.0`).

## Writing style

- Write for presenters first: what to do, which key or menu, what happens.
- Name menu commands as **Menu → Command**, keys with the `{kbd}` role.
- When behaviour changes, update the page and `changelog.md` in the same change.
