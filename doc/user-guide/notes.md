# Notes

inkPrez supports two kinds of speaker notes: notes written in the LaTeX source with
Beamer's `\note`, and notes typed in inkPrez itself.

## Beamer notes on a second screen

Beamer can put each slide and its notes side by side on one PDF page that is twice as
wide:

```latex
\usepackage{pgfpages}
\setbeameroption{show notes on second screen=right}
...
\begin{frame}{Motivation}
  ...
  \note{Spend about two minutes here. Mention the survey numbers.}
\end{frame}
```

inkPrez detects such PDFs automatically (their pages are much wider than tall). The
**audience sees only the slide half**; the presenter window shows the notes half in the
**Notes** panel, and the current and next slide panels show the slide half only.
Annotations are made on the slide half.

```{figure} ../screenshots/notes-deck.png
:alt: Presenter window with a Beamer notes page in the notes panel
:width: 100%

A PDF made with "show notes on second screen=right": slide on the left, notes in the
panel on the right.
```

If the notes are placed differently, choose the layout under **View → Beamer Notes**:

| Setting | Use for |
| --- | --- |
| Automatic | Detect "notes on the right" from the page shape (default). |
| No notes | Show the whole page to the audience. |
| Notes on the right / left half | `show notes on second screen=right` / `=left` |
| Notes on the bottom / top half | `show notes on second screen=bottom` / `=top` |

The choice is stored in the annotation file of the PDF, so it is used again next time.

With notes on a second screen, Beamer's page labels do not tell overlays apart reliably.
inkPrez therefore groups overlays into frames by comparing the notes text of consecutive
pages instead (see {doc}`../reference/beamer-tips`).

## Typed notes

Every slide has a **notes box** in the Notes panel. Click it and type; {kbd}`Esc` leaves
the box. The text belongs to the current slide (or overlay, or whiteboard) and is saved
in the annotation file together with the ink.

While you type in the notes box, the slide shortcuts are paused, so letters and arrow
keys edit the text. Only the function keys ({kbd}`F5`, {kbd}`F9`, ...) and {kbd}`Ctrl+S`
keep working. **Edit → Type Notes for This Slide** jumps into the box.

Typed notes can be added to the exported PDF as **comments** (sticky notes) on their
slides; see {doc}`saving-and-export`. Typed notes are only shown in the presenter
window, never to the audience.
