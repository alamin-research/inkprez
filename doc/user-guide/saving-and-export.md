# Saving and exporting

InkBeam never changes your PDF. Annotations live in a separate **annotation file**, and
a new PDF with the annotations burnt in is written only when you ask for it.

## Automatic saving

For `talk.pdf`, the annotations are kept in **`talk.inkbeam.json`** in the same folder.
The file is written about a second after every change: ink, typed notes, whiteboards
and the Beamer notes layout. It is written safely (to a temporary file that then
replaces the old one), so a crash cannot leave half a file behind. No file is created
until there is something to save.

The status bar shows the state: *✓ Annotations saved*, *● Unsaved changes*, *Saving…* or
*⚠ Not saved*. {kbd}`Ctrl+S` (**File → Save Annotations**) saves at once. Closing InkBeam
or opening another PDF saves first; if saving fails, InkBeam asks before closing.

When you open the PDF again, its annotation file is loaded automatically.

### Save and load elsewhere

- **File → Save Annotations As…** writes the annotations to another file, for example
  when the PDF's folder is read-only. Later changes are saved to that file.
- **File → Load Annotations…** loads an annotation file (also by dropping a `.json` file
  on the window), for example annotations a colleague made on the same slides. It
  replaces the current annotations after asking.

### When the PDF changes

Recompiling the slides changes the PDF. InkBeam reloads it (see
{doc}`presenting`) and keeps the annotations **by page number**: the ink of page 7 stays
on page 7. A message tells you when the PDF has a different number of pages than when the
annotations were made. If some annotated pages no longer exist, their annotations are
left out, and the previous annotation file is kept as `talk.inkbeam.json.bak`. The same
happens with an annotation file that cannot be read.

:::{tip}
Insert new frames **after** the slides you have already annotated, or annotate after
the slides are final, to keep the annotations on the right slides.
:::

## Save PDF with Annotations

**File → Save PDF with Annotations…** ({kbd}`Ctrl+Shift+S`) creates a new PDF that
contains your slides with all annotations. It asks for a few options first:

```{figure} ../screenshots/export-dialog.png
:alt: Export options dialog
:width: 60%

The export options.
```

Repeat annotations on later overlays
: Ink drawn on one overlay of a frame also appears on that frame's later overlays, just
  like during the talk. Off: each page shows only its own ink.

Handout: one page per frame
: Keeps only the **last overlay** of every frame, carrying the annotations of all its
  overlays. This gives a compact handout without the build-up pages.

Include whiteboard slides
: Adds the inserted whiteboard pages at their position in the slide sequence.

Typed notes as PDF comments
: Adds each slide's typed notes as a comment (sticky note) at the top left of the page.
  In handout mode the notes of all overlays of a frame are combined.

Remove the beamer notes half
: For PDFs with notes on a second screen: crops every page to the slide half.

Options that do not apply to the document (for example handouts for a PDF without
overlays) are greyed out. InkBeam remembers your choices.

Then choose the file name. The suggestion is `talk_annotated.pdf` (or
`talk_handout.pdf` for handouts) next to the original. Saving over the original PDF is
possible after a warning, but not recommended: the ink would become part of the slides
and appear twice when the PDF is opened again together with its annotation file.

After saving, the message offers to **Open** the new PDF or **Show in folder**.

### What the exported PDF contains

- The original pages, with links, bookmarks (outline), metadata and fonts preserved.
- Annotations drawn as **vector graphics** in the page content, so they print sharply
  and are visible in every PDF viewer. Highlighter strokes keep their transparency.
- Text annotations in an embedded subset of DejaVu Sans, so they display without the
  font installed.
- Page labels adjusted to the new page sequence (Beamer frame numbers stay correct in
  handouts and with whiteboards).
