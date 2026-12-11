# Releasing

## 1. Set the version

The version number is set in **one place**: `"version"` in `package.json`. Everything
else reads it from there:

- the app (**Help → About**, annotation files) imports `package.json`;
- `src-tauri/tauri.conf.json` has `"version": "../package.json"`, so Tauri takes it for
  the program's file properties and the installer (`inkPrez_<version>_x64-setup.exe`);
- the manual and the API reference (`doc/conf.py`), and `npm run installer` for the file
  names in `Installer/`, read `package.json`;
- `src-tauri/Cargo.toml` has no version on purpose; nothing uses the Rust package's own.

`package-lock.json` repeats the version; npm updates that copy at the next
`npm run deps`. To change both at once:

```powershell
npm version 0.6.0 --no-git-tag-version
```

Add an entry to `doc/changelog.md`.

## 2. Test

```powershell
npm run typecheck
npm test
npm run dev        # and in a second terminal the two browser end-to-end tests
```

Then build and test the desktop app (see {doc}`testing`).

## 3. Build the installer into `Installer/`

```powershell
npm run installer
```

This builds the PDF manual (`npm run docs:pdf`), the PDF API reference
(`npm run docs:api`, see {doc}`documentation`) and then the release build, with both PDFs
added as resources, so that the installer puts them next to `inkPrez.exe` as
`inkPrez Manual.pdf` and `inkPrez API Reference.pdf`. The script checks that both are in
the installer. It then copies `inkPrez_<version>_x64-setup.exe`, the manual, as
`inkPrez_<version>_Manual.pdf`, and the API reference, as
`inkPrez_<version>_API-Reference.pdf`, into the **`Installer`** folder at the top of the
project, and rewrites `Installer/SHA256SUMS.txt` with the SHA-256 hash of every
installer and PDF in the folder. Files of earlier versions stay in the folder; delete
them by hand when they are no longer needed. Set `INKPREZ_SKIP_BUILD=1` to package the
result of the last build without rebuilding:

```powershell
$env:INKPREZ_SKIP_BUILD = '1'; npm run installer
```

`Installer/README.txt` explains installation, SmartScreen, updating, uninstalling and
checksum verification to the people who receive the installer.

### About the installer

- NSIS installer, **per-user** (`installMode: currentUser`): no administrator rights,
  installs to `%LOCALAPPDATA%\inkPrez`, Start menu entry, optional desktop shortcut,
  uninstaller registered with Windows.
- Installs the PDF manual as `inkPrez Manual.pdf` and the PDF API reference as
  `inkPrez API Reference.pdf`, with Start menu entries *inkPrez Manual* and *inkPrez API
  Reference*. The entries come from `src-tauri/windows/installer-hooks.nsh` (NSIS hooks
  after installing and uninstalling). `npm run app:build` alone builds an installer
  without the PDFs and without those entries.
- Downloads the WebView2 runtime if it is missing.
- Uses the inkPrez icon and the wizard images from `src-tauri/icons/`.
- **Not code-signed.** SmartScreen warns about unsigned installers until they have a
  reputation. To sign, configure `bundle.windows.certificateThumbprint` (or a custom
  `signCommand`) in `tauri.conf.json` with a code-signing certificate.

## 4. Publish the documentation

See {doc}`documentation`. Rebuild the screenshots if the interface changed.

## Distributing through git hosting

If the project is put under version control, consider attaching the installer to a
release (for example a GitHub release) instead of committing each installer binary. The
`Installer` folder then only needs `README.txt`.
