InkBeam for Windows - installer
===============================

InkBeam presents LaTeX Beamer PDFs on two screens (presenter view + audience view) and
lets you write on the slides during the talk. Annotations are saved next to the PDF and
can be written into a new PDF with File > Save PDF with Annotations.

Files in this folder
--------------------
  InkBeam_<version>_x64-setup.exe   Installer for 64-bit Windows 10 and Windows 11.
                                    The highest version number is the newest.
  InkBeam_<version>_Manual.pdf      The InkBeam manual (also installed with the
                                    program).
  SHA256SUMS.txt                    SHA-256 checksums of the installers and manuals.

Install
-------
  1. Double-click InkBeam_<version>_x64-setup.exe and follow the wizard.
     No administrator rights are needed: InkBeam is installed for the current user
     (in %LOCALAPPDATA%\InkBeam) and gets Start menu entries for the program and for
     its manual, and an optional desktop shortcut.
  2. The installer is not code-signed, so Windows SmartScreen may show
     "Windows protected your PC". Click "More info", then "Run anyway".
  3. InkBeam needs Microsoft Edge WebView2. It is part of Windows 11 and of updated
     Windows 10 systems; if it is missing, the installer downloads and installs it
     (internet connection required).

Use
---
  Start InkBeam from the Start menu, open a PDF (File > Open, or drag it onto the
  window), and press F5 to present. F1 lists all keyboard shortcuts.
  Videos in the PDF play on the slide: click them, or press Alt+P / Alt+Q. Keep linked
  video files (MP4 works best) next to the PDF.
  To open PDFs directly, right-click a PDF > Open with > Choose another app > InkBeam.

Update
------
  Run the installer of the newer version. It replaces the installed program. Your
  annotation files (<name>.inkbeam.json next to each PDF) and your settings are kept.

Uninstall
---------
  Settings > Apps > Installed apps > InkBeam > Uninstall
  (or Control Panel > Programs and Features). Annotation files next to your PDFs are
  not removed.

Verify a download (optional)
----------------------------
  In PowerShell, in this folder:
      Get-FileHash .\InkBeam_<version>_x64-setup.exe -Algorithm SHA256
  The hash must match the line for that file in SHA256SUMS.txt (upper or lower case
  does not matter). With Git Bash, WSL or Linux:  sha256sum -c SHA256SUMS.txt
  (macOS:  shasum -a 256 -c SHA256SUMS.txt)

Documentation
-------------
  The InkBeam manual (presenting, annotating, pointers, videos, export, keyboard
  shortcuts, troubleshooting) is InkBeam_<version>_Manual.pdf in this folder. After
  installing, open it with Help > InkBeam Manual (PDF) in InkBeam or with the
  "InkBeam Manual" entry in the Start menu.
