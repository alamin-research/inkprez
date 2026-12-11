# Installation

## Requirements

- Windows 10 or Windows 11, 64-bit.
- Microsoft Edge **WebView2** runtime. It is part of Windows 11 and of up-to-date
  Windows 10 installations. If it is missing, the installer downloads it (an internet
  connection is needed once).
- A second display (projector) for presenting. With a single display inkPrez opens the
  audience view in a normal window, which is handy for rehearsing.
- Optional: a pen tablet or touch screen. Pen pressure is used when available.

## Install

The installer is distributed in the **`Installer`** folder of the inkPrez project as
`inkPrez_<version>_x64-setup.exe`. Next to it are this manual as a PDF
(`inkPrez_<version>_Manual.pdf`), the API reference for developers
(`inkPrez_<version>_API-Reference.pdf`), `SHA256SUMS.txt` and a short `README.txt`. The highest
version number is the newest.

1. Double-click `inkPrez_<version>_x64-setup.exe`.
2. Windows SmartScreen may say *Windows protected your PC*, because the installer is not
   code-signed. Click **More info**, then **Run anyway**.
3. Follow the wizard. inkPrez is installed **for the current user only**, so no
   administrator rights are needed. The default folder is `%LOCALAPPDATA%\inkPrez`.
   The Start menu gets two entries, **inkPrez** and **inkPrez Manual**, and you can add
   a desktop shortcut.

Start inkPrez from the Start menu. The {doc}`quickstart` shows the first steps. This
manual is installed with the program: **Help → inkPrez Manual (PDF)** opens it in your
PDF viewer.

### Verify the download (optional)

Compare the SHA-256 hash of the installer with the line for that file in
`SHA256SUMS.txt`, for example in PowerShell:

```powershell
Get-FileHash .\inkPrez_*_x64-setup.exe -Algorithm SHA256
```

## Open PDFs with inkPrez

The installer does not take over the `.pdf` file type. To open PDFs with inkPrez:

- **Drag** a PDF onto the inkPrez window, or use **File → Open PDF…** ({kbd}`Ctrl+O`),
  or pick one from **File → Open Recent**.
- **Open with:** right-click a PDF in Explorer → *Open with* → *Choose another app* →
  *Choose an app on your PC* and select `inkPrez.exe` (in `%LOCALAPPDATA%\inkPrez`).
  Tick *Always use this app* only if you want inkPrez as your default PDF viewer.
- **Command line:** `inkPrez.exe "C:\talks\slides.pdf"` opens the PDF at start-up.

## Update

Run the installer of the newer version; it replaces the installed program. Your
annotation files (`<name>.inkprez.json` next to each PDF) and your settings are kept.

## Uninstall

**Settings → Apps → Installed apps → inkPrez → Uninstall** (or *Programs and Features*
in the Control Panel). Annotation files next to your PDFs are not touched. The
uninstaller offers to delete the application data (your settings and recent files).

## Where inkPrez keeps its data

| What | Where |
| --- | --- |
| Program | `%LOCALAPPDATA%\inkPrez\inkPrez.exe` (default install folder) |
| This manual | `%LOCALAPPDATA%\inkPrez\inkPrez Manual.pdf` |
| API reference (developers) | `%LOCALAPPDATA%\inkPrez\inkPrez API Reference.pdf` |
| Annotations of a PDF | `<name>.inkprez.json` in the same folder as `<name>.pdf` (see {doc}`reference/annotation-file`) |
| Settings, recent files | the app's WebView2 profile in `%LOCALAPPDATA%\app.inkprez.presenter` |

inkPrez does not upload anything. It reads the PDFs you open and writes only the
annotation files and the PDFs you export. A web link in a PDF opens in your browser when
you click it with the pointer tool.
