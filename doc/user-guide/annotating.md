# Annotating

All annotation tools work on the **current slide** in the presenter window. The audience
sees each stroke while it is drawn. Annotations belong to the slide (or overlay) they
were drawn on and are saved automatically (see {doc}`saving-and-export`).

## Tools

| Tool | Key | Use |
| --- | --- | --- |
| Pointer | {kbd}`Esc` | No drawing; click links in the PDF. |
| Select & move | {kbd}`V` | Select annotations and move, copy, recolour or delete them. |
| Pen | {kbd}`P` | Freehand ink with smooth, pressure-sensitive strokes. |
| Highlighter | {kbd}`H` | Wide, transparent strokes that do not hide the text below. |
| Eraser | {kbd}`E` | Removes ink under the eraser. |
| Text | {kbd}`T` | Click to type text on the slide. |
| Line | {kbd}`L` | Straight line. |
| Arrow | {kbd}`A` | Line with an arrow head at the end. |
| Rectangle | {kbd}`R` | Rectangle (optionally filled). |
| Ellipse | {kbd}`O` | Ellipse (optionally filled). |

The laser pointer, magnifier and blur pointer are described in {doc}`pointers`.

### Pen and highlighter

Draw with the left mouse button, a pen or a finger. With a pen tablet, strokes get
thinner and thicker with the pressure (switch this off with **Tools → Pen Pressure
Sensitivity**). Hold {kbd}`Shift` while drawing to get a straight line from the starting
point. Highlighter strokes are 40 % transparent and blend with the slide, so text under
them stays readable.

### Shapes

Drag from one corner (or end) to the other. With {kbd}`Shift`, lines and arrows snap to
multiples of 15°, rectangles become squares and ellipses circles. The **fill** button in
the toolbar options (and **Tools → Fill Rectangles and Ellipses**) fills new rectangles
and ellipses with a light tint of the line colour.

### Text

Click where the text should start and type. {kbd}`Enter` starts a new line;
{kbd}`Esc`, {kbd}`Ctrl+Enter` or a click elsewhere finishes. Click an existing text with
the text tool to edit it; deleting all of its characters removes it. Text uses the
DejaVu Sans font, which covers accented letters, Greek and many mathematical symbols,
and it is embedded in exported PDFs.

### Eraser

- **Strokes** mode (default) removes every stroke, shape or text the eraser touches.
- **Partial** mode removes only the part of pen and highlighter strokes under the eraser,
  splitting them if needed. Shapes and text are still removed as a whole.

Choose the mode in the toolbar options or under **Tools → Eraser Mode**. You can also
erase without switching tools: drag with the **right mouse button** or use the
**eraser end of a stylus**.

## Colours and sizes

Click a palette colour or **Custom colour…** (the palette icon) to choose any colour.
{kbd}`Ctrl+1` ... {kbd}`Ctrl+8` select the palette colours. Every kind of tool keeps its own
colour and size: pen, highlighter, shapes and text.

The size buttons offer three to five sizes; {kbd}`[` and {kbd}`]` step down and up. The pen
has five and starts at the thinnest. Sizes are relative to the slide, so a stroke looks the
same on every screen and in the exported PDF, whatever the window size.

With the pen, the cursor is a small pen whose tip marks where the ink goes. It leans to the
right for right-handed writers; for left-handed writers choose **Tools → Writing Hand →
Left-handed** and it leans to the left.

## Selecting, moving and editing

With **Select & move** ({kbd}`V`):

- click an annotation to select it, {kbd}`Shift`+click to add or remove one, or drag a
  frame around several; {kbd}`Ctrl+A` selects everything on the slide;
- drag the selection to move it;
- click a colour to **recolour** the selection;
- {kbd}`Del` deletes, {kbd}`Ctrl+C` copies, {kbd}`Ctrl+X` cuts, {kbd}`Ctrl+V` pastes (also
  on another slide), {kbd}`Ctrl+D` duplicates;
- {kbd}`Esc` clears the selection.

## Undo and redo

{kbd}`Ctrl+Z` undoes and {kbd}`Ctrl+Y` (or {kbd}`Ctrl+Shift+Z`) redoes, across all
slides: if the change was on another slide, inkPrez shows that slide. The **Edit** menu
names the step that will be undone. Undo covers drawing, erasing, moving, deleting,
clearing and inserting or deleting whiteboards.

**Edit → Clear Slide Annotations** (or the bin icon in the toolbar) removes the ink on
the current slide; **Edit → Clear All Annotations…** removes all ink in the document.
Both can be undone.

## Whiteboard slides

{kbd}`Ctrl+M` (or the **+** page icon) inserts a blank page after the current slide (if
the pointer or a presentation pointer was selected, inkPrez switches to the pen). It has the size of your slides and a **plain, grid, ruled or dotted**
background (**Edit → Whiteboard Background**; the choice also becomes the default for
new whiteboards). Whiteboards are saved in the annotation file and can be included in the
exported PDF. **Edit → Delete Whiteboard Slide** removes the current whiteboard.

```{figure} ../screenshots/whiteboard.png
:alt: A whiteboard slide with a grid background and some drawing
:width: 100%

A whiteboard slide inserted after slide 5.
```

## Annotations and overlays

Ink is stored on the overlay where it was drawn. While **View → Keep Annotations Across
Overlays** is on (the default), it is also shown on the later overlays of the same frame,
so explaining a build-up step by step keeps all your marks. Going back to an earlier
overlay hides the ink of the later ones. Export uses the same rule (see
{doc}`saving-and-export`).

## Pens, tablets and touch screens

inkPrez uses Windows pointer input, so mice, pens (Wacom, Surface Pen, ...) and touch
all work. When a pen touches the screen while a finger or palm is already drawing, the
pen wins and the touch stroke is dropped (palm rejection). The eraser end of a pen erases.
