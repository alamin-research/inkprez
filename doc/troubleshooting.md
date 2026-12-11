# Troubleshooting

## Installation and start

**"Windows protected your PC" when running the installer.**
The installer is not code-signed, so SmartScreen does not know it yet. Click
**More info → Run anyway**. Verify the file with `SHA256SUMS.txt` first if you received it
by e-mail or from a shared folder (see {doc}`installation`).

**InkBeam does not start, or the window stays empty.**
InkBeam needs the Microsoft Edge WebView2 runtime. Install the *Evergreen Bootstrapper*
from Microsoft's WebView2 page, or run the InkBeam installer again with an internet
connection; it installs WebView2 when it is missing.

**The window is off-screen** (for example after disconnecting a monitor).
Click InkBeam in the taskbar and press {kbd}`Win+↑` to maximize it, or {kbd}`Win+Shift+←`
/ {kbd}`Win+Shift+→` to move it to another display.

## Presenting

**F5 does nothing.** Open a PDF first; the audience view needs slides.

**The audience view opens in a window instead of on the projector.**
Windows must use *Extend these displays* (press {kbd}`Win+P` → **Extend**). With
*Duplicate*, there is only one display and InkBeam opens a window. Check
**View → Audience Display**: if *In a window* is selected, choose the projector. You can
always drag the window to the projector and double-click it for full screen.

**The audience view is on the wrong display.**
Choose the right one under **View → Audience Display** while presenting; the window moves
at once and the choice is remembered.

**My clicker does not work.**
Clickers act like a keyboard (usually {kbd}`PgDn`/{kbd}`PgUp`). Make sure an InkBeam window
has the focus: click the presenter or the audience window once. Keys typed into the
notes box go to the text; press {kbd}`Esc` to leave it.

**Keys do nothing.**
The focus may be in the notes box or a number field ({kbd}`Esc` or a click on the slide
leaves it), or a menu or dialog is open ({kbd}`Esc` closes it).

**The audience does not see my pointer or my ink.**
The audience screen may be **frozen** ({kbd}`F`) or black/white ({kbd}`B`/{kbd}`W`); a red
badge on the presenter slide shows this. Press the key again, or {kbd}`Esc` a few times.

**The slides look blurry for a moment.**
After a resize or a jump, InkBeam shows the previous image until the new one is rendered
at full resolution, which takes a fraction of a second for complex pages.

**The magnifier is not sharp at high zoom.**
The lens uses a high-resolution rendering of the slide that is capped at about 16
megapixels per window. At 4× and more on a 4K screen, the lens is slightly softer than
the zoom suggests. Text and lines stay readable.

**The blur pointer is slow.**
The blurred image is computed once per slide and size, then reused. Very strong blur
on very large screens takes longer the first time. A smaller blur radius helps.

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
are in `<name>.inkbeam.json.bak`.

**Annotations of a PDF are not loaded.**
The annotation file must be in the same folder and have the same name as the PDF, with
`.inkbeam.json` instead of `.pdf`. Use **File → Load Annotations…** to load a file with
another name.

**The exported PDF shows the ink twice.**
It was exported over the original PDF, and that PDF is now opened together with its
annotation file. Restore the original PDF (recompile it) or delete or rename
`<name>.inkbeam.json`.

**Text annotations are missing in the exported PDF.**
InkBeam shows a warning when the annotation font could not be loaded. Restart InkBeam
and export again.

## Reporting a problem

Note the InkBeam version (**Help → About InkBeam**), what you did and what happened.
A small PDF that shows the problem, together with its `.inkbeam.json` file, helps a lot.
