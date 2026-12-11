# The annotation file

For a PDF `talk.pdf`, InkBeam stores annotations, typed notes and whiteboard pages in
**`talk.inkbeam.json`** in the same folder. It is plain UTF-8 JSON, laid out with one
block per slide and one line per annotation, so it is readable and works well with
version control (`git diff` shows which slides changed).

## Example

```json
{
  "format": "inkbeam-annotations",
  "version": 1,
  "generator": "InkBeam 0.2.0",
  "saved": "2026-12-10T19:06:41.512Z",
  "pdf": {
    "file": "talk.pdf",
    "pages": 12,
    "fingerprint": "6c1d8f7e2a0b4c39e5f1a7d2b8c0e4f6"
  },
  "view": {
    "notesMode": "auto"
  },
  "slides": [
    {
      "page": 1,
      "label": "1",
      "items": []
    },
    {
      "page": 5,
      "label": "3",
      "notes": "Point out the maximum.",
      "items": [
        {"type":"stroke","id":"i_m4x2k9","tool":"pen","color":"#e53935","width":2.4,"opacity":1,"pressure":false,"pts":[230.5,141.2,0.5,231.8,140.9,0.5,233.6,140.1,0.5]},
        {"type":"shape","id":"i_m4x2kb","shape":"arrow","color":"#1e88e5","width":2.4,"opacity":1,"fill":null,"x1":96,"y1":158.4,"x2":172.8,"y2":177.6},
        {"type":"text","id":"i_m4x2kd","color":"#e53935","size":13.83,"x":30.72,"y":129.6,"text":"maximum here"}
      ]
    },
    {
      "whiteboard": {"width": 364.19, "height": 204.86, "pattern": "grid"},
      "items": []
    }
  ]
}
```

## Header

| Field | Meaning |
| --- | --- |
| `format` | Always `"inkbeam-annotations"`. |
| `version` | Format version, currently `1`. InkBeam refuses files from a newer version. |
| `generator` | The InkBeam version that wrote the file (informational). |
| `saved` | Time of saving, ISO 8601 UTC (informational). |
| `pdf.file` | File name of the PDF (informational). |
| `pdf.pages` | Number of pages of the PDF when the annotations were saved. |
| `pdf.fingerprint` | The PDF's identifier; a different value means the PDF was recompiled. |
| `view.notesMode` | Beamer notes layout: `auto`, `none`, `right`, `left`, `bottom` or `top`. |

## Slides

`slides` lists the slides in presentation order. Each entry is either a PDF page or a
whiteboard:

| Field | Meaning |
| --- | --- |
| `page` | 1-based PDF page number. |
| `label` | The page label from the PDF (Beamer's frame number), informational. |
| `whiteboard` | Instead of `page`: an inserted blank page with `width`, `height` (points) and `pattern` (`plain`, `grid`, `ruled` or `dotted`). It follows the PDF page listed before it. |
| `notes` | Typed notes of the slide (omitted when empty). |
| `items` | The annotations, in drawing order (later items are drawn on top). |

## Coordinates and units

All positions and sizes are **PDF points** (1/72 inch) in the coordinate system of the
PDF page, with the origin at the **top-left** corner of the page and *y* pointing
**down** (unlike the PDF convention). For PDFs with Beamer notes on a second screen, the
coordinates still refer to the whole (double-width) page. Numbers are rounded to two
decimals.

## Items

Every item has a `type`, a unique `id`, a `color` (`#rrggbb`) and, for strokes and
shapes, a line `width` and an `opacity` (0-1).

### `stroke` - pen and highlighter

| Field | Meaning |
| --- | --- |
| `tool` | `pen` or `highlighter` (highlighters are drawn blended with the page). |
| `width` | Nominal stroke diameter. |
| `pressure` | `true` if the width follows the recorded pen pressure. |
| `pts` | Flat list of points: `x, y, pressure, x, y, pressure, ...`, pressure 0-1. |

### `shape` - line, arrow, rectangle, ellipse

| Field | Meaning |
| --- | --- |
| `shape` | `line`, `arrow`, `rect` or `ellipse`. |
| `x1`, `y1`, `x2`, `y2` | Start and end point (lines, arrows; the arrow head is at the end) or opposite corners of the bounding box (rectangles, ellipses). |
| `fill` | Fill colour of rectangles and ellipses, or `null`. |

### `text`

| Field | Meaning |
| --- | --- |
| `x`, `y` | Top-left corner of the text block. |
| `size` | Font size (DejaVu Sans); lines are 1.2 × size apart. |
| `text` | The text; `\n` separates lines. |

## How annotations are matched to the PDF

When a PDF is opened, the annotations are placed **by page number**. This keeps them in
place when the PDF is recompiled without changing the page sequence. If the page count
differs, InkBeam says so; annotations of pages that no longer exist are left out and the
previous file is kept as `talk.inkbeam.json.bak`. A file that cannot be read at all is
also kept as `.bak`, and InkBeam starts without annotations.

Invalid items (for example a stroke without points) are skipped, colours that are not
`#rrggbb` become black, and sizes are limited to sensible ranges. The file can therefore
be generated or edited by other tools, as long as it follows this format.
