# Overview

This reference describes the TypeScript source code of inkPrez {{ release }}, one
chapter per module (file) of `src/`. It is generated from the code and its documentation
comments by [TypeDoc](https://typedoc.org): `npm run docs:api` builds it, and the Windows
installer includes it as *inkPrez API Reference.pdf*.

For how the parts fit together (presenter and audience windows, the deck model, the
annotation file, the platform layer) read **Architecture** in the developer part of the
inkPrez manual first. Only exported names are listed; private class members are left out.

The modules are grouped by folder:

`app/`
: the two windows: the presenter (main window), the audience view, their dialogs and the
  video controller.

`core/`
: the deck model, annotation items and geometry, the annotation file, messages between the
  windows, and helpers without user interface.

`export/`
: *Save PDF with Annotations*.

`ink/`
: drawing tools, rendering of annotations and the presentation pointers.

`pdf/`
: loading and rendering PDFs with pdf.js, and the videos and links in a PDF.

`platform/`
: the desktop app (Tauri) and browser implementations of files, windows and displays.

`ui/`
: toolbar, menus, dialogs, slide views, settings and the other interface parts.

`main`
: start-up: chooses the window role and the platform.
