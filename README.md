# InkBeam

A presenter for LaTeX Beamer PDFs with a presenter view and an audience view on separate
displays (like PowerPoint or pympress), plus pen, highlighter, shape and text annotations
during the talk (like Xournal++). Annotations are saved slide by slide to a separate file
next to the PDF. **File → Save PDF with Annotations…** writes them into a new PDF.

Built with Tauri 2 (Rust), TypeScript, pdf.js (rendering) and pdf-lib (export).

- **Installer:** `Installer/InkBeam_<version>_x64-setup.exe` (per-user, no administrator
  rights), with the PDF manual inside and next to it (`InkBeam_<version>_Manual.pdf`).
  See `Installer/README.txt`.
- **Documentation:** the user and developer guide is in `doc/` (Sphinx/MyST for Read the
  Docs, and a PDF manual made with LaTeX). Build it locally with `npm run docs`.

## Using it

1. **Open a PDF.** Use File → Open, drag the PDF onto the window, or start
   `InkBeam.exe slides.pdf` ("Open with" in Explorer works too).
2. **Present.** Press **F5**. The audience window goes full screen on the second display.
   With a single display it opens as a normal window: move it to the projector and
   double-click it to make it full screen. The screen list next to the Present button (or View → Audience Display)
   chooses the screen.
3. **Annotate.** Draw on the large slide in the presenter window. The audience sees each
   stroke as you draw it.
4. **Save.** Annotations save automatically to `<name>.inkbeam.json` beside the PDF.
   Ctrl+S saves immediately.
5. **Export.** File → Save PDF with Annotations… (Ctrl+Shift+S) writes a new PDF, for
   example `slides_annotated.pdf`. The original PDF is never modified.

### Presenter window

- Current slide (the drawing surface), the next slide, notes and a timer and clock.
  Drag the splitters to resize the panels.
- **Overlays:** beamer `\pause`, `\only` and `\uncover` produce several PDF pages for one
  frame. InkBeam groups them by page label. ↓/↑ jump a whole frame, and ink drawn on one
  overlay stays visible on the later overlays of the same frame (View → Keep Annotations
  Across Overlays).
- **Beamer notes:** PDFs built with `\setbeameroption{show notes on second screen=right}`
  are detected automatically. The audience sees only the slide half and the presenter
  sees the notes half. Other layouts are under View → Beamer Notes.
- **Typed notes:** each slide has a notes box. Its text is saved in the annotation file and
  can be exported as PDF comments.
- **Whiteboard slides:** Ctrl+M inserts a blank page (plain, grid, ruled or dotted) after
  the current slide.
- **Links:** with the pointer tool (Esc), clicking `\hyperlink`/`\href` links follows them.
  View → Back returns to where you were.
- **Videos:** videos in the PDF play on the slide, in step on both screens, with the sound
  from the audience window: `\movie` (multimedia), `\includemedia` (media9, embedded),
  `\href{run:clip.mp4?autostart&loop}{…}` links with pdfpc options, and LibreOffice
  exports. Click the video, use its control bar, or Alt+P / Alt+Q. MP4 (H.264) and WebM
  play.
- **Auto-reload:** when LaTeX recompiles the PDF, InkBeam reloads it and keeps the
  annotations by page number.
- **Pointers:** a laser pointer (colour and size), a magnifier (zoom and lens size) and a
  blur pointer (everything blurred except a sharp circle; the area is set with a slider or
  typed in pixels). They show on both screens. Sizes are in audience-screen pixels.
  Tools → Pointer Settings… holds all pointer settings.
- **Window and theme:** the menu bar is the title bar (minimize, maximize and close at its
  right end). A light theme is the default; the sun/moon button or View → Theme switches
  to dark. The audience screen is always black around the slide.

### Keyboard

| Keys | Action |
| --- | --- |
| F5 | Start / stop presentation |
| → PgDn Space Enter / ← PgUp Backspace | Next / previous slide (overlay) |
| ↓ / ↑ | Next / previous frame |
| `12` Enter, Home, End | Go to slide 12, first, last |
| G | Slide overview |
| B or `.`, W or `,` | Black / white audience screen |
| F | Freeze the audience screen (draw privately, unfreeze to reveal) |
| F9, Shift+F9 | Start/pause, reset timer (stopping the presentation also resets it) |
| Alt+P, Alt+Q | Play/pause, stop the video on the slide (media keys work too) |
| Esc | Pointer tool (follow links) |
| P H E T | Pen, highlighter, eraser, text |
| L A R O | Line, arrow, rectangle, ellipse (Shift: snap / square) |
| V | Select & move |
| K M S | Laser pointer, magnifier, blur pointer |
| `[` `]`, Ctrl+1…8 | Smaller / larger, palette colours |
| Ctrl+wheel, Shift+wheel | Pointer size; magnifier zoom or blur strength (with a pointer) |
| Right-drag, stylus eraser end | Erase |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+C X V D, Del | Copy, cut, paste, duplicate, delete selection |
| Ctrl+O, Ctrl+R, Ctrl+S, Ctrl+Shift+S | Open, reload, save annotations, save PDF with annotations |

Keys pressed while the audience window has focus (for example from a presentation
clicker) are passed to the presenter.

### Export options

- **Repeat annotations on later overlays:** the same behaviour as during the talk.
- **Handout:** keeps one page per frame (its last overlay) with the ink from all of the
  frame's overlays.
- **Include whiteboard slides**, **typed notes as PDF comments**, and **remove the beamer
  notes half** (crops "notes on second screen" pages to the slide).

Annotations are written as vector graphics. Text uses an embedded DejaVu Sans subset.
Links, outlines and page labels of the original PDF are kept.

### The annotation file

`<name>.inkbeam.json` is plain JSON, with one block per slide (`page` is 1-based) and one
line per stroke, shape or text. Coordinates are PDF points from the top-left of the page.
If the PDF changes (recompiled, pages added), annotations are matched by page number. If
some cannot be placed, InkBeam keeps a `.bak` copy of the file.

## Building

Requirements (Windows): Node.js 22.18 or newer (developed on 26), Rust via rustup, Visual Studio
Build Tools with the C++ workload, and WebView2 (included with Windows 11).
`src-tauri/rust-toolchain.toml` pins Rust 1.100.1, which rustup installs automatically.
Tauri 2.13 needs Rust 1.92 or newer.

```powershell
npm run deps        # install npm packages (Box-safe, see below)
npm run icons       # regenerate icons and installer images from public/logo.svg
npm run app:build   # -> src-tauri/target/release/InkBeam.exe and an NSIS installer
                    #    in src-tauri/target/release/bundle/nsis/
npm run installer   # PDF manual, then app:build with the manual inside; copies the installer,
                    #    the manual and SHA256SUMS.txt into Installer/ (needs XeLaTeX)
                    #    ($env:INKBEAM_SKIP_BUILD='1' packages the last build)
npm run app:dev     # run the desktop app with hot reload
npm run dev         # run in a browser at http://localhost:1420/?open=/tests/decks/demo-overlays.pdf
                    #    (add &frame=1 for the app's own title bar)
npm run docs        # build doc/ with Sphinx (Python 3.13+): website and PDF manual (XeLaTeX)
                    #    into %LOCALAPPDATA%\InkBeam-build\docs-html and \docs-pdf
npm run docs:html   # only the website (docs:pdf: only the PDF manual)
npm run docs:screenshots   # retake the documentation screenshots (needs npm run dev)
```

The version number is in `package.json`, `src-tauri/tauri.conf.json` and
`src-tauri/Cargo.toml`; keep them equal (see `doc/developer/releasing.md`).

### Box Drive / cloud-synced folders

This project lives in a Box Drive folder. To keep tens of thousands of build files out of
sync, `node_modules`, `dist` and `src-tauri/target` are directory junctions into
`%LOCALAPPDATA%\InkBeam-build` (created by `npm run link-build-dirs`).

Plain `npm install` replaces the `node_modules` junction with a real folder. Use
`npm run deps` instead, and `npm run deps -- -D some-package` to add a package. Set
`INKBEAM_BUILD_ROOT` to use a different local folder.

## Tests

```powershell
npm test                                    # unit tests: export, annotation file, settings, videos
npm run dev                                 # then, in a second terminal:
node tests/e2e/browser-e2e.mjs <outDir>     # UI test in Microsoft Edge (playwright-core)
node tests/e2e/pointers-e2e.mjs <outDir>    # pointers, theme and title bar in Edge
node tests/e2e/video-e2e.mjs <outDir>       # videos and the presentation timer in Edge
node tests/e2e/app-e2e.mjs                  # tests the built InkBeam.exe via WebView2 DevTools
```

`tests/decks/` contains small Beamer decks (overlays, TikZ and links; notes on a second
screen; one page per way of embedding a video) with their LaTeX sources.

## Project layout

```text
src/core/       deck model, undo, frames/overlays, annotation file, geometry, freehand paths
src/pdf/        pdf.js wrapper: render scheduler and cache, links, text; videos in the PDF
src/ink/        canvas drawing, the annotation tools, pointers (laser, magnifier, blur)
src/export/     pdf-lib export (vector ink, text, comments, page labels)
src/ui/         slide view, toolbar, title bar/menus, dialogs, overview, theme
src/app/        presenter and audience window controllers
src/platform/   Tauri and browser back-ends (files, windows, displays, messaging)
src-tauri/      Rust shell: file commands, PDF hand-off to the audience window, video files,
                bundling (windows/installer-hooks.nsh: Start menu entry for the manual)
scripts/        icons, installer packaging, docs build and screenshots, Box junctions
doc/            documentation (Read the Docs: .readthedocs.yaml)
Installer/      the Windows installer for distribution, with checksums
tests/          unit and end-to-end tests, demo Beamer decks
```
