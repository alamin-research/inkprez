; inkPrez's additions to the Tauri NSIS installer (tauri.conf.json:
; bundle > windows > nsis > installerHooks).
;
; npm run installer puts the PDF manual and the PDF API reference next to inkPrez.exe as
; "inkPrez Manual.pdf" and "inkPrez API Reference.pdf" (scripts/make-installer.ps1). Each
; gets a Start menu shortcut beside inkPrez's own one, which Tauri creates as
; $SMPROGRAMS\inkPrez.lnk. Installers built without them (plain npm run app:build) create
; no such shortcuts.

!macro NSIS_HOOK_POSTINSTALL
  ${If} $NoShortcutMode <> 1
  ${AndIf} ${FileExists} "$INSTDIR\inkPrez Manual.pdf"
    CreateShortcut "$SMPROGRAMS\inkPrez Manual.lnk" "$INSTDIR\inkPrez Manual.pdf"
  ${EndIf}
  ${If} $NoShortcutMode <> 1
  ${AndIf} ${FileExists} "$INSTDIR\inkPrez API Reference.pdf"
    CreateShortcut "$SMPROGRAMS\inkPrez API Reference.lnk" "$INSTDIR\inkPrez API Reference.pdf"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Like inkPrez's own shortcut, the shortcut stays when an update runs the uninstaller.
  ${If} $UpdateMode <> 1
    Delete "$SMPROGRAMS\inkPrez Manual.lnk"
    Delete "$SMPROGRAMS\inkPrez API Reference.lnk"
  ${EndIf}
!macroend
