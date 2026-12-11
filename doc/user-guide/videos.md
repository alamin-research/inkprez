# Videos

inkPrez plays the videos in a PDF on the slide itself. While you present, the video runs
in the audience window in step with the presenter window, and you hear it once.

```{figure} ../screenshots/video.png
:alt: A paused video on a slide in the presenter window, with its control bar
:width: 80%

A video on the slide in the presenter window, paused. The control bar is shown only to
you.
```

## Play, pause and stop

With the **pointer** tool ({kbd}`Esc`), **click the video** to play it and click again to
pause it. In the presenter window a **control bar** at the bottom of the video has:

- a play/pause button, the time and a seek bar;
- a **speed** list: 0.5×, 0.75×, 1×, 1.25×, 1.5× or 2×;
- a **mute** button and a **volume** slider for the sound, which comes from the
  audience window while presenting;
- a **full slide** button: the video fills the whole slide, so on the projector it fills
  the screen. Click it again or press {kbd}`Esc` to put the video back in its place; it
  also goes back when the video stops or ends;
- a stop button.

The audience sees only the video and follows every one of these settings.

The keys work with any tool:

| Keys | Action |
| --- | --- |
| {kbd}`Alt+P` | Play / pause: the video you used last, otherwise the first video of the slide |
| {kbd}`Alt+Q` | Stop all videos of the slide; the slide shows its picture again |
| {kbd}`Esc` | A video filling the slide goes back to its place |
| media keys | The Play/Pause and Stop keys of keyboards and presentation remotes |

The same commands are in the **View** menu: **Play Video** (or **Pause Video**) and
**Stop Video**. Buttons in the PDF that control a video, such as those made with
`\hyperlinkmovie`, also work with the pointer tool.

**Starting by themselves:** a video marked to start automatically starts when its slide
appears during a presentation. That includes `autostart` in `\movie`, `?autostart` in a
link and the other ways listed in {ref}`videos-latex`. Outside a presentation, autostart
videos wait for a click, so you can page through the slides in silence.

**Pop-up player:** a video started from a small link, such as a few words in the text,
opens in a large player in the middle of the slide, and the rest of the slide is dimmed.
The player closes when the video ends, when you click next to it, or with
{kbd}`Alt+Q`.

**Changing slides:** leaving a slide stops its videos. If the video is still in the same
place on the next overlay of a Beamer frame (`\pause`, `\only`, ...), it keeps playing
while you step through the overlays.

## During a presentation

- **Sound:** the audience window plays the sound. The video in the presenter window is
  muted, so you do not hear it twice. When you are not presenting, the presenter window
  plays the sound.
- **In step:** the audience window copies every play, pause and jump in the presenter
  window straight away. Small differences that build up while a video plays are
  corrected.
- **Black and white screen** ({kbd}`B`, {kbd}`W`) pause the videos.
- **Freeze** ({kbd}`F`) stops the audience's video at the current picture. You can carry
  on in the presenter window; unfreezing shows the current state to the audience.
- **Ink and pointers:** annotations drawn over a video stay on top of it on both screens.
  The laser pointer, the magnifier and the blur pointer work over playing videos.
- **Stopping the presentation** ({kbd}`F5`) stops all videos.

## Video formats

inkPrez plays what Microsoft Edge plays:

- **MP4** with H.264 video and AAC sound, the most common format;
- **WebM** (VP8, VP9 or AV1 video);
- sound files: MP3, M4A, WAV, Ogg, Opus and FLAC.

**AVI, WMV, MPEG-1/2 and FLV** files do not play, and neither do many MKV files.
inkPrez then shows a message and the control bar reads *format not supported*. In the
desktop app, the message has an **Open in video player** button that opens the file in
your usual video player. Converting the video to MP4 is the better fix. With
[FFmpeg](https://ffmpeg.org):

```powershell
ffmpeg -i clip.avi -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart clip.mp4
```

### Where the video files must be

Videos are either **embedded** in the PDF (media9 with `addresource`, LibreOffice
Impress) or **linked** (`\movie`, `run:` links). Embedded videos always come with the
PDF.

For a linked video, inkPrez uses the path written in the PDF. A relative path such as
`clip.mp4` or `videos/clip.mp4` is relative to the folder of the PDF. If the file is not
there, inkPrez looks for a file with the same name next to the PDF. So keep the videos
next to the PDF (or in a subfolder) and copy them together with the PDF to the
presentation computer. If a file is missing, a message names it and the control bar
reads *file not found*. The slide still shows its picture.

**File → Save PDF with Annotations…** keeps the videos: embedded videos stay in the new
PDF, and linked videos play if the files are also next to the new PDF.

(videos-latex)=

## Putting videos into Beamer slides

inkPrez understands the usual ways of putting a video into a PDF:

| LaTeX | What the PDF contains | Video file |
| --- | --- | --- |
| `\movie` (package `multimedia`) | movie annotation | linked |
| `\includemedia` (package `media9`) | rich media annotation | embedded |
| `\href{run:clip.mp4}{...}` | link to the file | linked |
| exported by LibreOffice Impress | screen annotation with a rendition | embedded or linked |

In each case, the slide shows the picture you give in the LaTeX source, the *poster*,
until the video plays. Other PDF viewers and printouts show the same picture, so use a
frame of the video or a title card.

### `\movie` (multimedia)

```latex
\usepackage{multimedia}
...
\begin{frame}{Experiment}
  \movie[width=8cm,height=4.5cm]
    {\includegraphics[width=8cm,height=4.5cm]{poster.png}}{clip.mp4}
\end{frame}
```

inkPrez uses these options of `\movie`: `autostart`, `loop` (and `palindrome`, played as
a loop), `start=5s` and `duration=10s`. `showcontrols` makes no difference, because the
presenter window always has its control bar. With a `label`, buttons can control the
video:

```latex
\movie[width=8cm,height=4.5cm,label=demo]
  {\includegraphics[width=8cm]{poster.png}}{clip.mp4}
\hyperlinkmovie{demo}{\beamerbutton{Play}}
\hyperlinkmovie[pause]{demo}{\beamerbutton{Pause}}
\hyperlinkmovie[resume]{demo}{\beamerbutton{Resume}}
\hyperlinkmovie[stop]{demo}{\beamerbutton{Stop}}
```

### Links to a video file (pdfpc style)

```latex
\href{run:clip.mp4?autostart&loop}{\includegraphics[width=8cm]{poster.png}}
Watch \href{run:clip.mp4?start=12&stop=20}{the collision} again.
```

A link around a picture plays the video in place of the picture; a link around a few
words plays it in the pop-up player. The options after `?` are separated by `&` and are
the same as in the presenter program pdfpc:

| Option | Effect |
| --- | --- |
| `autostart` | Start when the slide is shown during a presentation |
| `loop` | Play in a loop |
| `mute` | Play without sound |
| `start=12` | Start at second 12 |
| `stop=20` | Stop at second 20 (`end=20` works too) |

`file:` links (`\href{file:clip.mp4}{...}`) work the same way. Links to videos on the
web open in the web browser.

### `\includemedia` (media9): the video inside the PDF

```latex
\usepackage{media9}
...
\includemedia[
  width=8cm,height=4.5cm,
  activate=pageopen,
  addresource=clip.mp4,
  flashvars={source=clip.mp4&autoPlay=true&loop=true}
]{\includegraphics[width=8cm]{poster.png}}{VPlayer.swf}
```

`addresource` embeds the video, so the PDF is all you need to copy. inkPrez reads `source`,
`loop` and `autoPlay` from the `flashvars`. The video starts by itself when both
`activate=pageopen` (or `pagevisible`) and `autoPlay=true` are given. `VPlayer.swf` is
the Flash player that comes with media9; inkPrez does not use it, but media9 needs it.

### LibreOffice Impress

Videos in a LibreOffice Impress presentation are kept when it is exported as PDF, and
inkPrez plays them.

## Before the talk

- Open the PDF on the presentation computer and play each video once: the files are
  found and the format plays.
- Prefer MP4 (H.264) videos, kept next to the PDF or embedded.
- With a single screen, start the presentation in a window ({kbd}`F5`) to rehearse with
  the audience window and the sound.
