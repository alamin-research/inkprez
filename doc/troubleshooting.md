# Troubleshooting

## Installation and start

**"Windows protected your PC" when running the installer.**
The installer is not code-signed, so SmartScreen does not know it yet. Click
**More info → Run anyway**. Verify the file with `SHA256SUMS.txt` first if you received it
by e-mail or from a shared folder (see {doc}`installation`).

**inkPrez does not start, or the window stays empty.**
inkPrez needs the Microsoft Edge WebView2 runtime. Install the *Evergreen Bootstrapper*
from Microsoft's WebView2 page, or run the inkPrez installer again with an internet
connection; it installs WebView2 when it is missing.

**The window is off-screen** (for example after disconnecting a monitor).
Click inkPrez in the taskbar and press {kbd}`Win+↑` to maximize it, or {kbd}`Win+Shift+←`
/ {kbd}`Win+Shift+→` to move it to another display.

## Presenting

**F5 does nothing.** Open a PDF first; the audience view needs slides.

**The audience view opens in a window instead of on the projector.**
Windows must use *Extend these displays* (press {kbd}`Win+P` → **Extend**). With
*Duplicate*, there is only one display and inkPrez opens a window. Check
the screen list next to the **Present** button (or **View → Audience Display**): if
*In a window* is selected, choose the projector. You can
always drag the window to the projector and double-click it for full screen.

**The audience view is on the wrong display.**
Choose the right one in the screen list next to the **Present** button (or under
**View → Audience Display**), also while presenting: the window moves at once and the
choice is remembered.

**My clicker does not work.**
Clickers act like a keyboard (usually {kbd}`PgDn`/{kbd}`PgUp`). Make sure an inkPrez window
has the focus: click the presenter or the audience window once. Keys typed into the
notes box go to the text; press {kbd}`Esc` to leave it.

**Keys do nothing.**
The focus may be in the notes box or a number field ({kbd}`Esc` or a click on the slide
leaves it), or a menu or dialog is open ({kbd}`Esc` closes it).

**The audience does not see my pointer or my ink.**
The audience screen may be **frozen** ({kbd}`F`) or black/white ({kbd}`B`/{kbd}`W`); a red
badge on the presenter slide shows this. Press the key again, or {kbd}`Esc` a few times.

**The slides look blurry for a moment.**
After a resize or a jump, inkPrez shows the previous image until the new one is rendered
at full resolution, which takes a fraction of a second for complex pages.

**The magnifier is not sharp at high zoom.**
The lens uses a high-resolution rendering of the slide that is capped at about 16
megapixels per window. At 4× and more on a 4K screen, the lens is slightly softer than
the zoom suggests. Text and lines stay readable.

**The blur pointer is slow.**
The blurred image is computed once per slide and size, then reused. Very strong blur
on very large screens takes longer the first time. A smaller blur radius helps.

## Videos

**A video shows only its picture.** Select the pointer tool ({kbd}`Esc`) and click the
video, or press {kbd}`Alt+P`. Videos start by themselves only during a presentation.

**"Video not found".** A linked video must be at the path written in the PDF (relative
to the PDF's folder) or next to the PDF. Copy the video files together with the PDF. See
{doc}`user-guide/videos`.

**"… cannot be played in inkPrez: its video format is not supported".** inkPrez plays
MP4 (H.264) and WebM videos. Convert the video to MP4 (see {doc}`user-guide/videos`). In
the desktop app, **Open in video player** in the message plays the file in your usual
player.

**No sound.** While you present, the sound comes from the audience window; the presenter
window is muted on purpose. Check the Windows volume and the volume mixer, and whether
the link has the `mute` option. If a message says the audience window was not allowed to
play sound, click once into the audience window and start the video again.

**The video stutters.** Both windows play the video, so very large videos (4K, high bit
rates) can be too much for a slow computer. A 1080p MP4 is plenty for a projector.

## Annotations and files

**"Could not save annotations" / ⚠ Not saved.**
The folder of the PDF may be read-only (a CD, a network share, a protected folder) or
the file may be locked by a sync client. Use **File → Save Annotations As…** to save the
annotations somewhere else; later changes are saved there.

**My annotations are on the wrong slides after recompiling.**
Annotations follow page numbers. If you inserted or removed pages before annotated
slides, the ink moves along. Use {kbd}`Ctrl+Z` immediately if it happened during the
talk, or edit the page numbers in the annotation file (see
{doc}`reference/annotation-file`). When pages were removed, the previous annotations
are in `<name>.inkprez.json.bak`.

**Annotations of a PDF are not loaded.**
The annotation file must be in the same folder and have the same name as the PDF, with
`.inkprez.json` instead of `.pdf`. Use **File → Load Annotations…** to load a file with
another name.

**The exported PDF shows the ink twice.**
It was exported over the original PDF, and that PDF is now opened together with its
annotation file. Restore the original PDF (recompile it) or delete or rename
`<name>.inkprez.json`.

**Text annotations are missing in the exported PDF.**
inkPrez shows a warning when the annotation font could not be loaded. Restart inkPrez
and export again.

## Reporting a problem

Note the inkPrez version (**Help → About inkPrez**), what you did and what happened.
A small PDF that shows the problem, together with its `.inkprez.json` file, helps a lot.
