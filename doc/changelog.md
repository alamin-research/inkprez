# Changelog

## Unreleased

- **More video controls:** the control bar of a video in the presenter window has a
  speed list (0.5× to 2×), a mute button, a volume slider and a **full slide** button
  that enlarges the video to fill the slide (the whole screen on the projector);
  {kbd}`Esc` puts it back. The audience window follows all of them.
- **API reference:** a reference of the source code, generated with TypeDoc
  (`npm run docs:api`), as a website and a PDF. The installer includes the PDF as
  *inkPrez API Reference.pdf*, with a Start menu entry.

## 0.5.1 - 2026-12-11

- **New name:** the application, executable, installer, manual, settings namespace and
  annotation format now use **inkPrez**. Existing annotation sidecars are migrated to
  `.inkprez.json` automatically when opened.
- **Choose the audience screen from the toolbar:** a screen list next to the **Present**
  button picks the display for the audience view, useful with several projectors or
  monitors. It lists the connected displays (the presenter's own cannot be chosen) and
  *In a window*, and updates when a display is plugged in.
- **Fixes:** *In a window* under **View → Audience Display** was ignored when a second
  display was connected; moving the audience view to another display during a talk no
  longer restarts the timer.

## 0.4.0 - 2026-12-11

- **Go to a slide by typing its number**, as in PowerPoint: {kbd}`5` jumps to slide 5. The
  jump is immediate when no longer number fits the deck, otherwise it follows a short
  pause or {kbd}`Enter`.
- **Esc ends the presentation** once there is nothing else to cancel (a typed slide
  number, a drawing tool, a black or white screen, a frozen audience screen).
- **Pen cursor:** the pen tool shows a small pen instead of a crosshair, leaning right for
  right-handed writers. **Tools → Writing Hand → Left-handed** makes it lean left.
- **Thinner sizes:** the pen has a fifth, thinner size and the laser pointer a 10 px dot.
  Both are now the defaults; existing installs switch to them once, after which your
  own choice is kept.

## 0.3.0 - 2026-12-10

### Videos

- **Videos in the PDF play on the slide**, in the presenter window and, while presenting,
  in step in the audience window, which plays the sound. Supported: Beamer's `\movie`
  (package `multimedia`) with `autostart`, `loop`, `start`, `duration` and
  `\hyperlinkmovie` buttons; `\includemedia` (package `media9`) with the video embedded
  in the PDF; links to video files (`\href{run:clip.mp4?autostart&loop}{...}`, `file:`)
  with the pdfpc options `autostart`, `loop`, `mute`, `start` and `stop`; and screen
  annotations with renditions as written by LibreOffice Impress, embedded or linked.
- Click the video to play or pause it. A control bar (presenter window only) has
  play/pause, the time, a seek bar and stop. {kbd}`Alt+P` plays or pauses,
  {kbd}`Alt+Q` stops, and so do the media keys and **View → Play Video / Stop Video**.
- A video started from a small text link plays in a large pop-up player.
- Autostart videos start when their slide is shown during a presentation. A video that
  stays in place over the overlays of a frame keeps playing.
- Black and white screens pause the videos; freezing stops the audience's video at the
  current picture.
- Annotations stay on top of playing videos on both screens; the laser pointer,
  magnifier and blur pointer work over videos.
- Clear messages for missing video files and unsupported formats, with **Open in video
  player** in the desktop app.
- **Save PDF with Annotations** keeps the videos of the original PDF.

### Fixes

- **Timer:** stopping the presentation ({kbd}`F5`, **Stop**, or closing the audience
  window) now stops the timer and sets it back to zero, and a message shows how long the
  talk took. Each presentation is timed from zero, also after a rehearsal with
  {kbd}`F9`.

### Documentation

- **PDF manual**, built with LaTeX (XeLaTeX): `npm run docs:pdf`. Read the Docs offers it
  as a download.
- The installer installs the manual next to the program: **Help → inkPrez Manual (PDF)**
  and a Start menu entry open it. `npm run installer` also places it in the `Installer`
  folder as `inkPrez_<version>_Manual.pdf`.
- New page {doc}`user-guide/videos`.

### Development

- New tests: `video.test.ts` (media parser, link options, export), `video-e2e.mjs`
  (videos and the timer in the browser) and a video step in the desktop app test.
- New demo deck `tests/decks/demo-video.pdf` with one page per way of putting a video
  into a PDF.
- The desktop app plays linked video files through Tauri's asset protocol. Files are
  added to its scope one at a time (Rust command `allow_media`).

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
  **`Installer`** folder; the installer wizard got inkPrez artwork.

### Fixes

- When a recompiled PDF has fewer pages and annotations have to be dropped, the previous
  annotations are now kept in `<name>.inkprez.json.bak` (this already happened when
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
- Automatic saving to `<name>.inkprez.json`; automatic reload when the PDF is
  recompiled.
- **Save PDF with Annotations** with vector ink, embedded text font, handout mode,
  whiteboards, notes as comments and cropping of the notes half.
- Windows installer (NSIS, per-user).
