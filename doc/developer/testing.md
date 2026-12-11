# Testing

## Unit tests

```powershell
npm test
```

Runs every `tests/unit/*.test.ts` with Node, without a browser:

- `export.test.ts` - the PDF export (all options, Beamer notes cropping) and the
  annotation file (round trip, matching to a changed PDF, reporting lost annotations);
- `settings.test.ts` - the stored settings: pointer limits and steps, validation of
  stored pointer values and colours, the light default theme, save and load;
- `video.test.ts` - video links with pdfpc options, and the media parser on every page
  of the video demo deck (`\movie`, `\hyperlinkmovie`, overlays, media9, links, Screen
  annotation, unsupported and missing files), including the embedded clip's bytes and
  that exported PDFs keep their videos.

## End-to-end tests in Microsoft Edge

The UI tests drive the web UI in Microsoft Edge through `playwright-core` (no separate
browser download). Start the development server first:

```powershell
npm run dev                                          # terminal 1
node tests/e2e/browser-e2e.mjs tests/out/e2e         # terminal 2
node tests/e2e/pointers-e2e.mjs tests/out/pointers
node tests/e2e/video-e2e.mjs tests/out/video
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

`video-e2e.mjs`
: Plays every page of the video demo deck: click, control bar, {kbd}`Alt+P` /
  {kbd}`Alt+Q`, the audience window in step and with the sound, seeking, black screen and
  freeze, ink on top of a playing video on both screens, the magnifier over a video,
  autostart, loop, `\hyperlinkmovie` buttons, a video across overlays, embedded videos,
  link options and the pop-up player, and the messages for an unsupported format and a
  missing file. It also checks the presentation timer: stopping the presentation (with
  {kbd}`F5` or by closing the audience window) stops it and sets it back to zero, and a
  rehearsal with {kbd}`F9` does not count. Edge is started with
  `--autoplay-policy=no-user-gesture-required`, because a browser pop-up, unlike the
  desktop app's audience window, may not play sound on its own.

The tests save screenshots in the given folder and list browser console errors at the
end.

## Testing the desktop app

```powershell
npm run app:build
node tests/e2e/app-e2e.mjs
```

`app-e2e.mjs` starts the built `inkPrez.exe` with WebView2's remote debugging port and
connects to it. It opens a PDF from the command line (path with spaces), checks the
undecorated main window and the window buttons, writes an annotation file, presents in
the real audience window, exports a PDF through the Rust file commands, checks automatic
reload after the PDF changes, plays a linked video (asset protocol) and an embedded one in
both windows with the sound in the audience window, and verifies that the app exits
cleanly.

## Demo decks

`tests/decks/` contains small Beamer decks with their LaTeX sources:
`demo-overlays.pdf` (overlays with `\pause`, `\only` and `<n->`, a TikZ figure, math and
links), `demo-notes.pdf` (notes on a second screen) and `demo-video.pdf` (one page per way
of putting a video into a PDF, with `clip.mp4`, `clip.avi` and `clip-poster.png`).
Recompile them with `pdflatex` if you change the sources.
