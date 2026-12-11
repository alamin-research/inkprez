# Tips for Beamer slides

inkPrez works with any PDF, but it understands a few things about Beamer output. These
tips help you get the most out of it.

## Overlays and page labels

inkPrez recognises the overlays of a frame (`\pause`, `\only<2>`, `\uncover<3->`,
`\item<+->`, ...) by their **page labels**: Beamer labels every page with its frame
number, so the overlays of one frame share a label. This is Beamer's default; keep it.

- Do not override the page labels (for example with `\hypersetup{pdfpagelabels=false}`).
- `\againframe` works: only *consecutive* pages with the same label are grouped.
- A frame marked `[noframenumbering]` keeps the number of the frame before it, so inkPrez
  treats it as one more overlay of that frame. This only affects {kbd}`↓`/{kbd}`↑` and
  whether ink carries over; switch off **View → Keep Annotations Across Overlays** if it
  matters.
- When labels are missing, every page is its own frame: everything works, but
  {kbd}`↓`/{kbd}`↑` move by single pages and annotations are not carried across overlays.

## Notes on a second screen

```latex
\usepackage{pgfpages}
\setbeameroption{show notes on second screen=right}
```

produces pages twice as wide, with the slide on the left and the notes on the right.
inkPrez detects this automatically and shows the notes only to you. For `left`,
`bottom` or `top`, set the layout under **View → Beamer Notes** (it is remembered for
the PDF). See {doc}`../user-guide/notes`.

With this option, Beamer gives the overlays of a frame different page labels. inkPrez
then groups pages whose notes text is the same, so give frames with overlays a `\note`
(any text) if you want them grouped.

## Links and navigation

- `\hyperlink{target}{text}`, `\beamergotobutton`, `\beamerskipbutton` and
  `\beamerreturnbutton` jump to their target slide with the pointer tool ({kbd}`Esc`).
- `\href{https://...}{text}` and `\url` open in the web browser.
- Beamer's navigation symbols work too. **View → Back** returns to where you came from.

## Videos

`\movie` (package `multimedia`), `\includemedia` (package `media9`) and links such as
`\href{run:clip.mp4?autostart}{...}` all play in inkPrez. Use MP4 (H.264) videos and keep
linked files next to the PDF. {doc}`../user-guide/videos` has examples and all options.

## Aspect ratio and fonts

Any page size works (4:3, 16:9 with `\documentclass[aspectratio=169]{beamer}`, ...).
The audience slide is fitted to the projector with black bars where needed. Slides are
rendered by pdf.js at the screen's full resolution; embedded fonts (the default with
pdfLaTeX, XeLaTeX and LuaLaTeX) are displayed exactly.

## Recompiling while inkPrez is open

You can keep the PDF open in inkPrez while editing the slides: inkPrez reloads it after
every compilation (also with `latexmk -pvc`) and keeps the annotations by page number.
Unlike Adobe Reader, inkPrez does not lock the PDF, so LaTeX can always write it.

If you plan to annotate before the talk, finish the slide order first, or add new frames
at the end, so the annotations stay on the right pages.

## Handouts

Beamer's `handout` class option removes overlays at compile time. For an annotated
handout, keep compiling normally and use **File → Save PDF with Annotations…** with
**Handout: one page per frame**: it keeps the last overlay of each frame together with
the ink drawn on all of its overlays.

## Whiteboards versus empty frames

A whiteboard inserted in inkPrez ({kbd}`Ctrl+M`) is stored in the annotation file, not in
the PDF, so recompiling does not affect it. If you always need a blank page at the same
place, an empty frame (`\begin{frame}\end{frame}`) in the source works as well.
