# Building from source

## Requirements (Windows)

- **Node.js 22.18 or newer** (developed with Node 26). TypeScript files are run natively
  by Node for the tests and scripts.
- **Rust** via [rustup](https://rustup.rs). `src-tauri/rust-toolchain.toml` pins the
  toolchain (Rust 1.100.1), which rustup installs automatically on the first build.
- **Visual Studio Build Tools** with the *Desktop development with C++* workload (the
  MSVC linker and Windows SDK).
- **WebView2** (part of Windows 11).
- For the documentation: **Python 3.13 or newer** (required by Sphinx 9), and for the
  PDF manual, which `npm run installer` puts into the installer, a TeX distribution with
  **XeLaTeX** and **latexmk** (TeX Live or MiKTeX).
- For the end-to-end tests: **Microsoft Edge** (used through `playwright-core`).

## Commands

```powershell
npm run deps         # install the npm packages (see "Cloud-synced folders" below)
npm run dev          # web UI in a browser: http://localhost:1420/
npm run app:dev      # the desktop app with hot reload
npm run typecheck    # TypeScript type check
npm run app:build    # release build: inkPrez.exe and the NSIS installer
npm run installer    # PDF manual + release build with the manual, into Installer/
npm run icons        # regenerate icons and installer images from public/logo.svg
npm run docs         # build this documentation, website and PDF (see Documentation)
npm run docs:html    # only the website; npm run docs:pdf only the PDF manual
npm test             # unit tests
```

`npm run app:build` writes:

- `src-tauri/target/release/inkPrez.exe` - the program (portable: it runs on its own if
  WebView2 is installed);
- `src-tauri/target/release/bundle/nsis/inkPrez_<version>_x64-setup.exe` - the installer.

The first release build compiles all Rust dependencies and takes a few minutes; later
builds are much faster. The Tauri CLI downloads NSIS on its first bundling run.

## Browser mode

`npm run dev` serves the UI at `http://localhost:1420/`. It runs with a browser
implementation of the platform layer, which is enough for most UI work:

| URL parameter | Effect |
| --- | --- |
| `?open=/tests/decks/demo-overlays.pdf` | Open a PDF served by Vite at start-up. |
| `&frame=1` | Show the app's own title bar with (emulated) window buttons. |
| `?view=audience` | Audience role (opened automatically by {kbd}`F5` as a pop-up). |

Annotation files are kept in `localStorage` and exported PDFs are downloaded. Allow
pop-ups for `localhost` to present.

## Cloud-synced folders (Box, OneDrive, Dropbox)

The project folder may live in a synced folder (it does on the author's machine, in
Box Drive). To keep tens of thousands of build files out of the sync,
`node_modules`, `dist` and `src-tauri/target` are **directory junctions** into
`%LOCALAPPDATA%\inkPrez-build` (created by `npm run link-build-dirs`; set
`INKPREZ_BUILD_ROOT` to use another folder). The documentation build also keeps its
Python environment and output there.

:::{warning}
Plain `npm install` replaces the `node_modules` junction with a real folder inside the
synced directory. Use **`npm run deps`** instead, and `npm run deps -- -D some-package`
to add a package.
:::

## Icons and installer images

`public/logo.svg` is the single source of the logo. `npm run icons` renders it and runs
`tauri icon` to produce `src-tauri/icons/` (the `.ico` for the program and installer and
the PNG sizes), and draws the installer wizard images `nsis-header.bmp` (150×57) and
`nsis-sidebar.bmp` (164×314). Run it after changing the logo.

## Configuration files

| File | Purpose |
| --- | --- |
| `package.json` | npm scripts, dependencies, the version number |
| `src-tauri/tauri.conf.json` | window, security policy, bundle and installer settings (version: from `package.json`) |
| `src-tauri/Cargo.toml` | Rust package, dependencies, release profile |
| `src-tauri/capabilities/default.json` | which Tauri APIs the two windows may use |
| `vite.config.ts`, `tsconfig.json` | front-end build and type checking |
| `.readthedocs.yaml`, `doc/conf.py` | documentation |
