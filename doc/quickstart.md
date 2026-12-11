# Quick start

This page takes you from a compiled Beamer PDF to an annotated PDF in five steps.

## 1. Open the slides

Start inkPrez and click **Open PDF…**, press {kbd}`Ctrl+O`, or drag the PDF onto the
window. Recently used files are listed on the start screen and under
**File → Open Recent**.

```{figure} screenshots/welcome.png
:alt: inkPrez start screen with the Open PDF button
:width: 90%

The start screen.
```

## 2. Start presenting

Connect the projector and press {kbd}`F5` (or click **Present** at the right of the
toolbar). The audience window opens full screen on the second display. Your screen shows
the presenter view:

- the **current slide** (large, left) - this is where you write;
- the **next slide** and your **notes** (right);
- the **timer**, clock and slide counter (status bar).

Move through the slides with {kbd}`→` / {kbd}`←`, {kbd}`Space`, {kbd}`PgDn` /
{kbd}`PgUp`, the mouse wheel or a presentation clicker. {kbd}`↓` / {kbd}`↑` skip whole
Beamer frames instead of single overlays. Type a slide number to jump to that
slide, or press {kbd}`G` for an overview of all slides.

:::{tip}
With only one display, the audience view opens as a window. Drag it to the projector
and double-click it to make it full screen. With several displays, the screen list next
to the **Present** button (or **View → Audience Display**) chooses the screen.
:::

## 3. Write on the slides

Pick a tool in the toolbar or with a single key: {kbd}`P` pen, {kbd}`H` highlighter,
{kbd}`E` eraser, {kbd}`T` text, {kbd}`L` line, {kbd}`A` arrow, {kbd}`R` rectangle,
{kbd}`O` ellipse. Choose a colour and a size next to the tools. The audience sees every
stroke while you draw it.

{kbd}`Ctrl+Z` undoes, {kbd}`Ctrl+M` inserts a blank whiteboard page after the current
slide, and {kbd}`Esc` returns to the pointer, which follows links in the PDF.

## 4. Point at things

- {kbd}`K` **laser pointer** - a glowing dot with a short trail;
- {kbd}`M` **magnifier** - enlarges the area under the pointer;
- {kbd}`S` **blur pointer** - blurs everything except a circle around the pointer.

Colour, size, zoom and blur are set in the toolbar, with {kbd}`Ctrl`/{kbd}`Shift` and the
mouse wheel, or in **Tools → Pointer Settings…** (see {doc}`user-guide/pointers`).

```{figure} screenshots/pointer-blur.png
:alt: Audience view with the blur pointer, only a circle around the pointer is sharp
:width: 70%

The blur pointer as the audience sees it.
```

## 5. Save and export

There is nothing to save by hand: the annotations are written to
`<name>.inkprez.json` next to the PDF a moment after every change ({kbd}`Ctrl+S` saves
immediately). Open the PDF again later and the annotations are back.

To hand out the annotated slides, choose **File → Save PDF with Annotations…**
({kbd}`Ctrl+Shift+S`). Pick the options (for example one page per frame) and a file name;
the original PDF is not modified. See {doc}`user-guide/saving-and-export`.

Press {kbd}`F5` again to stop presenting. {kbd}`F1` lists every keyboard shortcut.
