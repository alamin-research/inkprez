# Presenting

## Start and stop

Press {kbd}`F5`, click **Present** in the toolbar, or choose **View → Start
Presentation**. InkBeam opens the **audience window** and starts the timer. Press
{kbd}`F5` again (or **Stop**) to close it. Closing the audience window directly also ends
the presentation. When the presentation ends, the timer stops and goes back to zero, and
a message tells you how long the talk took.

```{figure} ../screenshots/audience.png
:alt: The audience window shows only the slide with its annotations
:width: 70%

The audience window: the slide and the annotations, nothing else.
```

### Choosing the display

With two or more displays, the audience window goes **full screen on a display other
than the one showing the presenter window**. With several projectors or monitors, pick
the one for the audience in the **screen list next to the Present button** (or under
**View → Audience Display**). It lists the connected displays by number and resolution;
the presenter's own display is shown but cannot be chosen. *In a window* keeps the
audience view in a normal window. The choice is remembered; if that display is not
connected next time, the first other display is used. Changing the display while
presenting moves the audience window at once, and the timer keeps running.

With a single display, the audience view opens in a window. Move it where you need it
and **double-click** it (or press {kbd}`F11` in it) to toggle full screen. This is also
a convenient way to rehearse.

The mouse cursor disappears from the audience window after two seconds without
movement.

## Moving through the slides

| Action | Keys |
| --- | --- |
| Next slide / overlay | {kbd}`→` {kbd}`PgDn` {kbd}`Space` {kbd}`Enter` {kbd}`N`, mouse wheel down |
| Previous slide / overlay | {kbd}`←` {kbd}`PgUp` {kbd}`Backspace`, mouse wheel up |
| Next / previous frame | {kbd}`↓` / {kbd}`↑` |
| First / last slide | {kbd}`Home` / {kbd}`End` |
| Go to slide 12 | type {kbd}`1` {kbd}`2` then {kbd}`Enter` |
| Slide overview | {kbd}`G` |

Presentation clickers send {kbd}`PgDn` / {kbd}`PgUp` (sometimes {kbd}`B` or {kbd}`.`
for a black screen), so they work without any setup. Keys pressed while the audience
window has the focus are passed on to the presenter window.

### Frames and overlays

Beamer turns one frame with `\pause`, `\only<2>` or `\item<3->` into several PDF pages,
one per *overlay*. InkBeam groups these pages into frames using the PDF page labels
that Beamer writes (all overlays of a frame share the frame number as label). The status
bar shows *Frame 4/7 · overlay 2/3*, and the **Next** panel tells you whether the next
page is another overlay of the same frame or the next frame.

- {kbd}`→` steps through every overlay; {kbd}`↓` jumps straight to the next frame,
  {kbd}`↑` to the start of the previous frame.
- Ink drawn on one overlay stays visible on the **later overlays of the same frame**,
  so a build-up does not wipe your annotations. Switch this off with **View → Keep
  Annotations Across Overlays**.

### Slide overview

Press {kbd}`G` (or click the slide counter) to see all slides as thumbnails, with your
annotations. Use the arrow keys and {kbd}`Enter`, or click a slide. {kbd}`Esc` or
{kbd}`G` closes the overview. Overlays after the first one of a frame have an italic
caption, so frames are easy to tell apart.

```{figure} ../screenshots/overview.png
:alt: Slide overview with thumbnails of all slides
:width: 100%

The slide overview.
```

### Links

With the **pointer** tool ({kbd}`Esc`), clicking a link in the PDF follows it:
`\hyperlink` and `\beamergotobutton` jump to the target slide, `\href` / `\url` open in
your web browser, and Beamer's navigation symbols work. The cursor turns into a hand over
a link. **View → Back** returns to where you were before following a link (also
after {kbd}`Home`, {kbd}`End` and jumps by number).

## Controlling what the audience sees

| Function | Key | Effect |
| --- | --- | --- |
| Black screen | {kbd}`B` or {kbd}`.` | The audience sees black. Press again to show the slide. |
| White screen | {kbd}`W` or {kbd}`,` | The audience sees white. |
| Freeze | {kbd}`F` | The audience keeps seeing the current picture while you move on, look something up or prepare annotations. Press {kbd}`F` again to reveal your current slide. |

A red badge at the top of the presenter slide reminds you that the audience screen is
black, white or frozen. {kbd}`Esc` also leaves these modes (after switching to the
pointer tool).

Everything else is mirrored exactly: the slide, the annotations (including strokes while
they are being drawn), the presentation pointers and the videos (see {doc}`videos`). Tool cursors, the eraser circle and
selection frames are only shown to you.

## Timer and clock

The timer starts when the presentation starts and stops, back at zero, when it ends.
{kbd}`F9` pauses and resumes it, {kbd}`Shift+F9` resets it, and so do the buttons next
to it. Outside a presentation, {kbd}`F9` runs the timer for a rehearsal. **Tools → Set Talk
Duration…** sets the length of your talk in minutes: the timer then shows the target,
turns orange when 85 % of the time is used and red when the time is up.

## Recompiling during a talk

InkBeam watches the open PDF. When LaTeX writes a new version (for example with
`latexmk -pvc`), InkBeam waits until the file is complete, reloads it and stays on the
same slide. The annotations stay with their page numbers. Use **File → Reload PDF**
({kbd}`Ctrl+R`) to reload by hand, and untick **File → Reload Automatically When the
PDF Changes** to turn the watching off.

## Full screen presenter

{kbd}`F11` (or **View → Full Screen Presenter**) shows the presenter window without
the taskbar. The title bar with the menus stays visible; its maximize button then reads
*Exit Full Screen*.
