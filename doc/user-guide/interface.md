# The presenter window

```{figure} ../screenshots/presenter.png
:alt: Presenter window: title bar, toolbar, current slide, next slide, notes, status bar
:width: 100%

From top to bottom: title bar with menus, toolbar, the slides, status bar.
```

## Title bar and menus

```{image} ../screenshots/titlebar.png
:alt: Title bar with logo, File Edit View Tools Help menus, document name, theme button and window buttons
:width: 100%
:class: screenshot
```

InkBeam draws its own title bar, so the menus, the name of the open PDF and the window
buttons share one compact line:

- **File, Edit, View, Tools, Help** - the menus. {kbd}`Alt` plus the first letter opens a
  menu ({kbd}`Alt+F`, {kbd}`Alt+V`, ...); the arrow keys move through it.
- **Document name** in the middle. A dot (●) in front of it means there are changes that
  are not saved yet (they are saved automatically after a moment).
- **Theme button** (moon / sun) switches between the light and the dark theme.
- **Minimize, Maximize / Restore, Close** at the right end, like any Windows window.

Drag the empty part of the bar (or the name) to move the window, double-click it to
maximize or restore. Drag the window edges to resize it. Windows snapping (dragging to a
screen edge, {kbd}`Win+←` / {kbd}`Win+→`) works as usual.

## Toolbar

```{image} ../screenshots/toolbar.png
:alt: The toolbar
:width: 100%
:class: screenshot
```

From left to right:

1. **Tools:** pointer, select & move, pen, highlighter, eraser, text, line, arrow,
   rectangle, ellipse, then the presentation pointers: laser, magnifier and blur.
   See {doc}`annotating` and {doc}`pointers`.
2. **Colours:** eight palette colours and a custom colour picker.
3. **Sizes** of the current tool.
4. **Options** of the current tool (fill for rectangles/ellipses, eraser mode, zoom,
   lens size, blur area...). Hidden when the tool has none.
5. **Undo, redo, clear slide, insert whiteboard.**
6. **Presentation:** slide overview, black screen, white screen, freeze audience, and the
   **Present / Stop** button.

Videos on the slide get their own control bar in the presenter window; see {doc}`videos`.

Hover over any button to see what it does and its keyboard shortcut.

## Slides

- The **current slide** fills the left part. It is the drawing surface for all tools.
- **Next** (top right) shows the next slide with your annotations. Its caption says
  whether it is the next *overlay* of the same frame, the *next frame* or a
  *whiteboard*. Clicking it advances.
- **Notes** (bottom right) shows the Beamer notes page (for PDFs with notes on a second
  screen) and a box for typed notes. See {doc}`notes`.

Drag the splitters between the panels to change their sizes; InkBeam remembers them.

## Status bar

```{image} ../screenshots/statusbar.png
:alt: Status bar with slide counter, frame information, timer, clock, save state and audience state
:width: 100%
:class: screenshot
```

- **‹ 5 / 12 ›** - previous / next buttons and the slide counter. Click the counter for
  the slide overview.
- **Frame 3/7 · overlay 1/3** - the Beamer frame and the overlay within it.
- **Go to 12…** appears while you type a slide number.
- **Time** - elapsed presentation time with start/pause and reset buttons. It starts
  with the presentation and goes back to zero when the presentation ends. With a talk
  duration set, the time turns orange at 85 % and red when the time is up.
- **Clock** - the current time.
- **Save state** - *✓ Annotations saved*, *● Unsaved changes*, *Saving…* or
  *⚠ Not saved* (hover to see the annotation file path).
- **Audience** - whether the audience view is open, on which display, and whether it is
  frozen or blanked. Click it to start or stop presenting.

## Start screen

Without an open PDF, InkBeam shows the start screen with **Open PDF…** and the most
recent files. You can also drop a PDF anywhere on the window.
