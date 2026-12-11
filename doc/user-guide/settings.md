# Themes and settings

## Light and dark theme

InkBeam starts with a **light theme**. To switch:

- click the **moon** button in the title bar (it becomes a **sun** in the dark theme), or
- choose **View → Theme → Light** or **Dark**.

The theme changes immediately and is remembered. It applies to the presenter window,
menus and dialogs. The **audience window is always black** around the slide, because it
is the projected image.

```{figure} ../screenshots/dark-theme.png
:alt: The presenter window in the dark theme
:width: 100%

The dark theme.
```

## Window

The presenter window has no separate Windows title bar: its title bar is the menu bar
(see {doc}`interface`). It opens maximized; use the window buttons at the right end of
the menu bar to minimize, maximize/restore or close it, drag the bar to move the window
and the edges to resize it.

## What InkBeam remembers

These settings are saved automatically and restored the next time InkBeam starts:

| Setting | Where to change it |
| --- | --- |
| Theme | title bar button, **View → Theme** |
| Selected tool | toolbar, tool keys |
| Colour and size of pen, highlighter, shapes and text | toolbar, {kbd}`Ctrl+1`-{kbd}`8`, {kbd}`[` {kbd}`]` |
| Pointer settings (laser colour and size, magnifier zoom and lens, blur area and strength) | toolbar, **Tools → Pointer Settings…** |
| Eraser mode, fill shapes, pen pressure | toolbar options, **Tools** menu |
| Keep annotations across overlays | **View** menu |
| Whiteboard background | **Edit → Whiteboard Background** |
| Talk duration | **Tools → Set Talk Duration…** |
| Audience display | screen list next to **Present**, **View → Audience Display** |
| Panel sizes | splitters between the panels |
| Reload when the PDF changes | **File** menu |
| Export options | **File → Save PDF with Annotations…** dialog |
| Recent files | **File → Open Recent** (last 10) |

Settings that belong to one PDF - the Beamer notes layout and, of course, the
annotations and typed notes - are stored in that PDF's annotation file instead.

### Resetting all settings

The settings are stored in InkBeam's WebView2 profile in
`%LOCALAPPDATA%\app.inkbeam.presenter`. To start from scratch, close InkBeam and
delete that folder (or uninstall with *delete the application data* ticked). Annotation
files are not affected. To reset only the pointers, use **Reset to Defaults** in
**Tools → Pointer Settings…**.
