# Presentation pointers

inkPrez has three pointers for drawing attention to part of a slide without writing on
it. They appear on the presenter slide **and** on the audience screen, follow the mouse
(or pen) over the current slide and disappear when the pointer leaves it. They never
change the annotations.

| Pointer | Key | What the audience sees |
| --- | --- | --- |
| Laser pointer | {kbd}`K` | A glowing dot with a short fading trail. |
| Magnifier | {kbd}`M` | A round lens that enlarges the slide under the pointer. |
| Blur pointer | {kbd}`S` | The whole slide blurred, except a sharp circle around the pointer. |

The three pointers are also in the toolbar (after the shape tools) and in the **Tools**
menu. {kbd}`Esc` switches back to the normal pointer.

```{image} ../screenshots/menu-tools.png
:alt: The Tools menu with Laser Pointer, Magnifier, Blur Pointer and Pointer Settings
:width: 50%
:class: screenshot
```

## Sizes are audience pixels

All pointer sizes are given in **pixels of the audience screen**: a 26 px laser dot is
26 pixels wide on the projector, whatever the size of your presenter window. On the
presenter slide the pointer covers the same part of the slide, so it looks
proportionally smaller or larger there.

The audience window reports its size when it opens. Until then (or when you are not
presenting) inkPrez assumes a slide 1920 pixels wide, a typical full-HD projector.

```{figure} ../screenshots/presenter-blur.png
:alt: Presenter view with the blur pointer: the slide is blurred except a circle around a red ellipse
:width: 100%

The presenter view while the blur pointer is in use. The same part of the slide is sharp
here and on the audience screen; the toolbar shows the blur settings.
```

## Laser pointer

```{figure} ../screenshots/pointer-laser.png
:alt: Audience view with a red laser dot and its trail
:width: 70%

The laser pointer with its trail.
```

```{image} ../screenshots/toolbar-laser.png
:alt: Toolbar with the laser pointer selected, palette and laser dot sizes
:width: 100%
:class: screenshot
```

With the laser pointer selected, the toolbar **palette sets the laser colour** (your pen
colour is not affected), including the custom colour picker, and the **size buttons**
offer dots of 10, 16, 26, 38 and 54 px (10 px is the default). {kbd}`[` / {kbd}`]` or {kbd}`Ctrl` + mouse wheel step
through these sizes and beyond, from 6 up to 160 px.

## Magnifier

```{figure} ../screenshots/pointer-magnifier.png
:alt: Audience view with a round magnifying lens over a plot
:width: 70%

The magnifier at 2× over a plot and its annotations.
```

```{image} ../screenshots/toolbar-magnifier.png
:alt: Toolbar with the magnifier selected, zoom buttons and lens size slider
:width: 100%
:class: screenshot
```

The lens shows the slide enlarged around the pointer, annotations included. The slide is
rendered again at a higher resolution for the lens, so text and vector graphics stay
sharp (very large zoom factors on very large screens are capped at about 16 megapixels
per window).

- **Zoom:** the buttons 1.5×, 2×, 3× and 4×, or {kbd}`Shift` + mouse wheel in steps of
  0.25, between 1.25× and 6×.
- **Lens:** the diameter of the lens, 80 to 1400 px, with the slider, by typing the
  number of pixels, or with {kbd}`Ctrl` + wheel and {kbd}`[` / {kbd}`]` (10 % steps).

## Blur pointer

```{figure} ../screenshots/pointer-blur.png
:alt: Audience view where everything is blurred except a circle around the pointer
:width: 70%

The blur pointer: only the area around the pointer is sharp.
```

```{image} ../screenshots/toolbar-blur.png
:alt: Toolbar with the blur pointer selected, area and blur sliders with number fields
:width: 100%
:class: screenshot
```

The blur pointer keeps a circle around the pointer sharp and blurs the rest of the
slide, so the audience reads exactly what you are talking about. The edge of the circle
is soft.

- **Area:** the diameter of the sharp circle, 40 to 1900 px. Drag the slider or type the
  number of pixels in the field next to it ({kbd}`Enter` or {kbd}`Tab` applies,
  out-of-range numbers are limited to the allowed range). {kbd}`Ctrl` + wheel and
  {kbd}`[` / {kbd}`]` change it in 10 % steps.
- **Blur:** how strongly the rest is blurred, 1 to 40 px. {kbd}`Shift` + wheel changes it
  in steps of 1.

## Pointer settings dialog

**Tools → Pointer Settings…** (or the gear button in the toolbar options of any
pointer) shows all pointer settings at once. Changes apply immediately, also while the
audience is watching, and are remembered. **Reset to Defaults** restores the original
values.

```{figure} ../screenshots/pointer-settings.png
:alt: Pointer Settings dialog with laser colour and size, magnifier zoom and lens, blur area and strength
:width: 60%

The pointer settings.
```

| Setting | Default | Range |
| --- | --- | --- |
| Laser colour | red `#ff1f1f` | any colour |
| Laser size (dot diameter) | 26 px | 6-160 px |
| Magnifier zoom | 2× | 1.25-6× |
| Magnifier lens diameter | 420 px | 80-1400 px |
| Blur area diameter | 380 px | 40-1900 px |
| Blur strength (radius) | 10 px | 1-40 px |

## Good to know

- The pointers are not shown while the audience screen is **frozen**, black or white.
- Mouse wheel **without** {kbd}`Ctrl` or {kbd}`Shift` still changes slides.
- A right click does not erase while a pointer is selected.
- On a whiteboard the pointers work the same way. Inserting a whiteboard while a pointer
  is selected switches to the pen, because whiteboards are meant for writing.
