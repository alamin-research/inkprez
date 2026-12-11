# Testing

## Unit tests

```powershell
npm test
```

Runs every `tests/unit/*.test.ts` with Node, without a browser:

- `export.test.ts` - the PDF export (all options, Beamer notes cropping) and the
  annotation file (round trip, matching to a changed PDF, reporting lost annotations);
- `settings.test.ts` - the stored settings: pointer limits and steps, validation of
  stored pointer values and colours, the light default theme, save and load.

## End-to-end tests in Microsoft Edge

The UI tests drive the web UI in Microsoft Edge through `playwright-core` (no separate
browser download). Start the development server first:

```powershell
npm run dev                                          # terminal 1
node tests/e2e/browser-e2e.mjs tests/out/e2e         # terminal 2
node tests/e2e/pointers-e2e.mjs tests/out/pointers
```

`browser-e2e.mjs`
: Opens the demo decks, draws with every kind of tool, presents (audience pop-up),
  checks overlay grouping, frame navigation, typed text, undo/redo, notes, black screen,
  keys forwarded from the audience, whiteboards, the overview, export (the downloaded PDF
  is saved) and that annotations survive a reload; also the Beamer notes deck.

`pointers-e2e.mjs`
: Checks the light default theme, the title bar and window buttons (`?frame=1`), the
  theme switch and its persistence, the audience size report, laser colour and size,
  the magnifier (zoom buttons, lens size field with clamping, slider, {kbd}`Shift`+wheel,
  pixel checks of the lens on both screens), the blur pointer (sharp hole and blurred
  surroundings on both screens), that a frozen audience screen shows no pointer, the
  pointer settings dialog and reset, and that pointer settings survive a reload.

Both tests save screenshots in the given folder and list browser console errors at the
end.

## Testing the desktop app

```powershell
npm run app:build
node tests/e2e/app-e2e.mjs
```

`app-e2e.mjs` starts the built `InkBeam.exe` with WebView2's remote debugging port and
connects to it. It opens a PDF from the command line (path with spaces), checks the
undecorated main window and the window buttons, writes an annotation file, presents in
the real audience window, exports a PDF through the Rust file commands, checks automatic
reload after the PDF changes, and verifies that the app exits cleanly.

## Demo decks

`tests/decks/` contains two small Beamer decks with their LaTeX sources:
`demo-overlays.pdf` (overlays with `\pause`, `\only` and `<n->`, a TikZ figure, math and
links) and `demo-notes.pdf` (notes on a second screen). Recompile them with
`pdflatex` if you change the sources.
