# InkBeam

A presenter for LaTeX Beamer PDFs with a presenter view and an audience view on separate
displays (like PowerPoint or pympress), plus pen, highlighter, shape and text annotations
during the talk (like Xournal++). Annotations are saved slide by slide to a separate file
next to the PDF. **File → Save PDF with Annotations…** writes them into a new PDF.

Built with Tauri 2 (Rust), TypeScript, pdf.js (rendering) and pdf-lib (export).

## Using it

1. **Open a PDF.** Use File → Open, drag the PDF onto the window, or start
   `InkBeam.exe slides.pdf` ("Open with" in Explorer works too).
2. **Present.** Press **F5**. The audience window goes full screen on the second display.
   With a single display it opens as a normal window: move it to the projector and
   double-click it to make it full screen. View → Audience Display chooses the screen.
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
- **Auto-reload:** when LaTeX recompiles the PDF, InkBeam reloads it and keeps the
  annotations by page number.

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
| F9, Shift+F9 | Start/pause, reset timer |
| Esc | Pointer tool (follow links) |
| P H E T | Pen, highlighter, eraser, text |
| L A R O | Line, arrow, rectangle, ellipse (Shift: snap / square) |
| V, K | Select & move, laser pointer |
| `[` `]`, Ctrl+1…8 | Smaller / larger, palette colours |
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
npm run icons       # regenerate icons from public/logo.svg (only after changing the logo)
npm run app:build   # -> src-tauri/target/release/InkBeam.exe and an NSIS installer
                    #    in src-tauri/target/release/bundle/nsis/
npm run app:dev     # run the desktop app with hot reload
npm run dev         # run in a browser at http://localhost:1420/?open=/tests/decks/demo-overlays.pdf
```

### Box Drive / cloud-synced folders

This project lives in a Box Drive folder. To keep tens of thousands of build files out of
sync, `node_modules`, `dist` and `src-tauri/target` are directory junctions into
`%LOCALAPPDATA%\InkBeam-build` (created by `npm run link-build-dirs`).

Plain `npm install` replaces the `node_modules` junction with a real folder. Use
`npm run deps` instead, and `npm run deps -- -D some-package` to add a package. Set
`INKBEAM_BUILD_ROOT` to use a different local folder.

## Tests

```powershell
npm test                                    # export / annotation-file unit tests (Node)
npm run dev                                 # then, in a second terminal:
node tests/e2e/browser-e2e.mjs <outDir>     # UI test in Microsoft Edge (playwright-core)
node tests/e2e/app-e2e.mjs                  # tests the built InkBeam.exe via WebView2 DevTools
```

`tests/decks/` contains two small Beamer decks (overlays, TikZ and links; notes on a
second screen) with their LaTeX sources.

## Project layout

```
src/core/       deck model, undo, frames/overlays, annotation file, geometry, freehand paths
src/pdf/        pdf.js wrapper: render scheduler and cache, links, text
src/ink/        canvas drawing and the annotation tools
src/export/     pdf-lib export (vector ink, text, comments, page labels)
src/ui/         slide view, toolbar, menus, dialogs, overview
src/app/        presenter and audience window controllers
src/platform/   Tauri and browser back-ends (files, windows, displays, messaging)
src-tauri/      Rust shell: file commands, PDF hand-off to the audience window, bundling
```
