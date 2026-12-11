# Architecture

InkBeam is a [Tauri 2](https://tauri.app) application: a small Rust executable hosts the
user interface, which is written in TypeScript and runs in Microsoft Edge WebView2.

| Part | Technology |
| --- | --- |
| Shell, file access, windows | Rust, Tauri 2, `tauri-plugin-dialog` |
| User interface | TypeScript (no UI framework), Vite |
| PDF rendering | [pdf.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist`) |
| Freehand strokes | [perfect-freehand](https://github.com/steveruizok/perfect-freehand) |
| PDF export | [pdf-lib](https://pdf-lib.js.org) with `@pdf-lib/fontkit` |
| Text font | DejaVu Sans (screen and export) |
| Installer | NSIS via the Tauri bundler |

## Source layout

```text
src/main.ts         start-up: picks the window role (presenter / audience) and platform
src/core/           platform-independent model and logic
  types.ts          slides, items (stroke, shape, text), pointer state
  deck.ts           the slide deck with undo/redo and gestures
  frames.ts         overlay -> frame grouping, notes regions, carried annotations
  sidecar.ts        annotation file: serialize and parse (format v1)
  sync.ts           messages between presenter and audience windows
  video.ts          video descriptions, playback states, video links (pdfpc options)
  freehand.ts, paths.ts, geometry.ts, text.ts, util.ts
src/pdf/pdfdoc.ts   pdf.js wrapper: render scheduler with priorities, bitmap LRU cache,
                    links, annotations, text extraction
src/pdf/media*.ts   videos of a page: media-parse.ts reads the PDF objects (pdf-lib),
                    media.ts finds and caches them per page and extracts embedded files
src/ink/            canvas drawing (canvas-render.ts), tools (tools.ts), pointers
                    (pointer-fx.ts: laser trail, magnifier, blur)
src/ui/             slide view, video layer, toolbar, menubar (title bar), window
                    controls, dialogs, overview, settings, theme, slider fields, icons
src/app/            PresenterApp and AudienceApp, presenter-video.ts (video control and
                    sync), application dialogs
src/export/         pdf-export.ts: writes annotations into a copy of the PDF
src/platform/       Platform interface with Tauri and browser implementations
src/styles.css      all styles; colours are CSS variables per theme
src-tauri/          Rust shell (main.rs), configuration, capabilities, icons
tests/              unit tests, end-to-end tests, demo decks
doc/                this documentation
```

## Windows and roles

The same web app runs in two windows. `main.ts` decides the role from the window label
(`main` = presenter, `audience`) or, in a browser, from `?view=audience`:

- **PresenterApp** owns everything: the PDF, the deck, the tools, saving, export.
- **AudienceApp** is a thin viewer. It renders what the presenter sends and reports its
  slide width (for pointer sizes) and the keys and wheel events it receives.

The presenter sends `SyncMessage`s (`src/core/sync.ts`): `doc` (the PDF bytes, once per
document version), `view` (slide, region, items, black/white screen, slides to prefetch),
`live` (the stroke being drawn), `pointer` (laser/magnifier/blur state), `video`
(playback states) and `close`. The audience sends `hello`, `key`, `wheel`, `metrics` and
`videoEvent` (a video it could not play, or not with sound). In the desktop app the messages
are Tauri events between the two windows; the PDF bytes go through the Rust commands
`put_shared_doc` / `get_shared_doc` as raw binary instead of JSON. In browser mode a
`BroadcastChannel` connects a pop-up window.

## The deck

A `Deck` is the list of slides (PDF pages and whiteboards), each with its items and typed
notes. All changes go through the deck, which records undo steps (gestures group the many
small changes of one eraser drag or move into one step) and notifies the presenter. The
presenter re-renders, mirrors the change to the audience and schedules saving.

Frames are computed from the PDF page labels or, for notes on a second screen, from the
notes text (`computeFrames`, `computeNotesKeys`). `visibleItems` adds the items of earlier
overlays of the same frame when *Keep Annotations Across Overlays* is on.

## Rendering

A `SlideView` has these layers, from bottom to top: a **base** canvas (the PDF bitmap
plus committed annotations), the **media** layer (`<video>` elements), the **media ink**
canvas (the annotations again, clipped to the playing videos, so ink stays on top of
them), a **live** canvas (stroke in progress, selection, eraser cursor, pointers), the
**media controls** (control bars, presenter only) and a DOM overlay (the text editor). Page coordinates are PDF points with a top-left
origin; each view maps them to device pixels.

`PdfDoc` renders pages through a scheduler that prefers the visible view (priorities) and
caches bitmaps (LRU) so that the next slides, prefetched in the background, appear
instantly. The magnifier asks the view for a one-off high-resolution rendering (capped at
16 megapixels, not cached); the blur pointer uses a blurred copy of the base layer that is
cached until the slide or the blur radius changes.

## Pointers

Pointer settings are stored in audience pixels. `PresenterApp.pointerStyle` converts them
to page units with the slide width reported by the audience window
(`region.w / audienceSlidePx`, 1920 px assumed until then). The resulting
`PointerState` (mode, position, colour, size, zoom, blur) is drawn by `drawPointer` in
both windows, so both show the pointer at the same place and relative size.

## Videos

`MediaIndex` (`src/pdf/media.ts`) finds the videos of a page in two steps. pdf.js lists the
page's annotations. Only when one of them is a Movie, Screen or RichMedia annotation, or a
link to a media file, are the details read with pdf-lib (`media-parse.ts`): the file or
embedded stream, the size and position, the options (autostart, loop, start and end
times, mute) and buttons that control a video (`\hyperlinkmovie`, rendition actions).
Each video gets an id made of its source and its rectangle, so a video at the same place
on the next overlay is recognised as the same one and keeps playing.

`VideoLayer` (`src/ui/video-layer.ts`) keeps one `<video>` element per video in the
slide view. Embedded videos are played from a blob URL. Linked files are resolved by the
platform: the desktop app adds the file to the asset protocol scope (Rust command
`allow_media`) and plays it through `asset:` URLs; browser mode uses a URL relative to the
PDF.

The presenter's elements lead (`PresenterVideos`, `src/app/presenter-video.ts`). Every
play, pause, seek and end is sent to the audience window as a list of playback states
(`video` message, plus a heartbeat every 2 s while a video plays). The audience window
plays its own elements to match and corrects drift above 0.3 s. While presenting, the
presenter's elements are muted and the audience window plays the sound. When the audience
is blanked or frozen it is told to pause, and it is synchronised again afterwards.

## Saving and export

`serializeDeck` writes the annotation file ({doc}`../reference/annotation-file`); the
Rust command `write_text_file` writes it atomically (temporary file + rename). Saving is
debounced (1.2 s) and serialized through a promise chain. The presenter polls the PDF's
modification time (every 0.9 s) and reloads when it has changed and is stable.

`exportAnnotatedPdf` copies the original PDF with pdf-lib, removes or reorders pages for
handouts and whiteboards, appends the annotations as vector drawing operators to each
page's content stream, embeds a DejaVu Sans subset for text, adds notes as text
annotations, crops notes halves and rewrites the page labels. The PDF's own annotations,
including links and videos, are kept.

## Platform layer

`Platform` (`src/platform/platform.ts`) hides the host: file dialogs and file access,
window title and background, full screen, the custom title bar's window operations
(`windowFrame`), displays, the audience window and messaging. `TauriPlatform` implements
it with Tauri APIs and the Rust commands; `BrowserPlatform` with browser APIs for
development and UI tests (`?open=` URL parameter, annotation files in `localStorage`,
downloads, pop-up audience window, `?frame=1` for an emulated title bar).

## Rust shell

`src-tauri/src/main.rs` provides the commands `read_file`, `write_file` (raw binary body),
`read_text_file`, `write_text_file`, `file_stat`, `startup_file` (PDF passed on the
command line), `reveal_in_folder`, `open_external` (web links, PDFs and media files only),
`allow_media` (lets the webviews play one video file), `manual_path` (the installed PDF
manual) and the shared document buffer. A navigation guard keeps the webviews on the app's
own pages, and the content security policy in `tauri.conf.json` allows no remote content.
The asset protocol starts with an empty scope; `allow_media` adds single, existing media
files to it. The capability file grants the windows only the window operations they
use. Closing the
presenter window closes the application.

The main window is undecorated (`"decorations": false`): the menu bar is the title bar.
Its empty parts carry `data-tauri-drag-region="deep"`, so Tauri moves the window when they
are dragged and maximizes it on double-click; the edges stay resizable.
