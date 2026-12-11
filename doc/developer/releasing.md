# Releasing

## 1. Set the version

The version number appears in three files; keep them equal:

- `package.json` - `"version"` (also shown in **Help → About** and in annotation files);
- `src-tauri/tauri.conf.json` - `"version"` (installer and program metadata);
- `src-tauri/Cargo.toml` - `version` of the `inkbeam` package.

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

This runs the release build and copies `InkBeam_<version>_x64-setup.exe` into the
**`Installer`** folder at the top of the project, then rewrites
`Installer/SHA256SUMS.txt` with the SHA-256 hash of every installer in the folder.
Installers of earlier versions stay in the folder; delete them by hand when they are no
longer needed. Set `INKBEAM_SKIP_BUILD=1` to package the result of the last build
without rebuilding:

```powershell
$env:INKBEAM_SKIP_BUILD = '1'; npm run installer
```

`Installer/README.txt` explains installation, SmartScreen, updating, uninstalling and
checksum verification to the people who receive the installer.

### About the installer

- NSIS installer, **per-user** (`installMode: currentUser`): no administrator rights,
  installs to `%LOCALAPPDATA%\InkBeam`, Start menu entry, optional desktop shortcut,
  uninstaller registered with Windows.
- Downloads the WebView2 runtime if it is missing.
- Uses the InkBeam icon and the wizard images from `src-tauri/icons/`.
- **Not code-signed.** SmartScreen warns about unsigned installers until they have a
  reputation. To sign, configure `bundle.windows.certificateThumbprint` (or a custom
  `signCommand`) in `tauri.conf.json` with a code-signing certificate.

## 4. Publish the documentation

See {doc}`documentation`. Rebuild the screenshots if the interface changed.

## Distributing through git hosting

If the project is put under version control, consider attaching the installer to a
release (for example a GitHub release) instead of committing each installer binary. The
`Installer` folder then only needs `README.txt`.
