# Changelog

## 0.2.0 - 2026-12-10

### Presentation pointers

- **Laser pointer colour and size:** with the laser selected, the toolbar palette and size
  buttons set the laser colour and dot size; any size from 6 to 160 px is possible.
- **Magnifier** ({kbd}`M`): a round lens that enlarges the slide under the pointer on both
  screens, with zoom 1.25-6× and an adjustable lens diameter. The slide is re-rendered at
  high resolution for the lens.
- **Blur pointer** ({kbd}`S`): blurs the slide except for a soft-edged circle around the
  pointer. The size of the sharp area is set with a slider or by typing the number of
  pixels, the blur strength likewise.
- **Tools → Pointer Settings…** with all pointer settings, live preview and reset.
- Pointer sizes are pixels on the audience screen; the audience window reports its size.
- {kbd}`Ctrl` + wheel changes the pointer size, {kbd}`Shift` + wheel the zoom or blur.

### Interface

- **No separate Windows title bar:** the menu bar is the title bar, with the document name,
  a theme switch and the minimize, maximize/restore and close buttons at the right.
- **Light theme** (new default) and **dark theme**, switchable in the title bar or under
  **View → Theme**.

### Distribution and documentation

- This documentation (Sphinx, Read the Docs), with screenshots generated from the app.
- `npm run installer` places the Windows installer and `SHA256SUMS.txt` in the
  **`Installer`** folder; the installer wizard got InkBeam artwork.

### Fixes

- When a recompiled PDF has fewer pages and annotations have to be dropped, the previous
  annotations are now kept in `<name>.inkbeam.json.bak` (this already happened when
  opening a PDF, not when it was reloaded automatically).
- Freezing the audience screen no longer leaves the pointer (laser dot, magnifier lens or
  blur) on the frozen picture.

### Development

- New tests: pointers, theme and title bar in the browser (`pointers-e2e.mjs`), stored
  settings (`settings.test.ts`); the desktop app test also covers the frameless window,
  pointers in the real audience window and the annotation backup on reload, and runs
  with its own WebView2 profile so it leaves your settings and recent files alone.

## 0.1.0 - 2026-12-10

First release.

- Presenter view (current slide, next slide, notes, timer, clock) and a full screen
  audience view on a second display, with display selection.
- Beamer support: overlays grouped into frames, frame navigation, annotations carried
  across overlays, notes on a second screen (automatic detection and manual layouts),
  PDF links.
- Annotation tools: pen with pressure, highlighter, eraser (whole or partial), text,
  line, arrow, rectangle, ellipse; select, move, copy and paste; undo/redo; whiteboard
  slides; typed notes per slide.
- Laser pointer, black/white screen, freeze, slide overview.
- Automatic saving to `<name>.inkbeam.json`; automatic reload when the PDF is
  recompiled.
- **Save PDF with Annotations** with vector ink, embedded text font, handout mode,
  whiteboards, notes as comments and cropping of the notes half.
- Windows installer (NSIS, per-user).
