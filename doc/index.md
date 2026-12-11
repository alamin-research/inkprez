# InkBeam

InkBeam is a Windows presenter for PDF slides made with LaTeX Beamer. Like PowerPoint or
pympress, it shows a **presenter view** (current slide, next slide, notes, timer) on your
screen and an **audience view** on the projector. Like Xournal++, it lets you **write on
the slides** while you talk: pen, highlighter, shapes, text and blank whiteboard pages.

The annotations are kept slide by slide in a separate file next to the PDF, so the
original slides never change. When the talk is over, **File → Save PDF with
Annotations…** writes everything into a new PDF.

```{figure} screenshots/presenter.png
:alt: The InkBeam presenter window with an annotated slide, the next slide and notes
:width: 100%

The presenter window. The audience sees only the slide, including the ink as it is drawn.
```

## Highlights

- **Two screens:** the audience window goes full screen on the projector; the presenter
  window shows the next slide, notes, a timer and a clock.
- **Built for Beamer:** overlays (`\pause`, `\only`, `<2->`) are grouped into frames,
  notes made with `pgfpages` ("show notes on second screen") are detected, and PDF links
  work.
- **Live annotation:** pressure-sensitive pen, highlighter, eraser, text, lines, arrows,
  rectangles and ellipses, with undo/redo, select & move and whiteboard slides.
- **Presentation pointers:** a laser pointer with adjustable colour and size, a
  **magnifier** and a **blur pointer** that keeps only the area around the pointer sharp.
- **Safe by design:** annotations are saved automatically to `<name>.inkbeam.json` and
  follow the PDF when you recompile it. Export creates a new PDF with vector ink.
- **Light and dark themes**, a compact title bar with the menus and window buttons on one
  line, and a complete set of keyboard shortcuts for presentation clickers.

```{toctree}
:maxdepth: 2
:caption: Getting started

installation
quickstart
```

```{toctree}
:maxdepth: 2
:caption: User guide

user-guide/interface
user-guide/presenting
user-guide/annotating
user-guide/pointers
user-guide/notes
user-guide/saving-and-export
user-guide/settings
user-guide/keyboard-shortcuts
```

```{toctree}
:maxdepth: 2
:caption: Reference

reference/annotation-file
reference/beamer-tips
troubleshooting
changelog
```

```{toctree}
:maxdepth: 2
:caption: Development

developer/architecture
developer/building
developer/testing
developer/releasing
developer/documentation
```
