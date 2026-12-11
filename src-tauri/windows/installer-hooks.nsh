; inkPrez's additions to the Tauri NSIS installer (tauri.conf.json:
; bundle > windows > nsis > installerHooks).
;
; npm run installer puts the PDF manual next to inkPrez.exe as "inkPrez Manual.pdf"
; (scripts/make-installer.ps1). It gets a Start menu shortcut beside inkPrez's own one,
; which Tauri creates as $SMPROGRAMS\inkPrez.lnk. Installers built without the manual
; (plain npm run app:build) create no shortcut.

!macro NSIS_HOOK_POSTINSTALL
  ${If} $NoShortcutMode <> 1
  ${AndIf} ${FileExists} "$INSTDIR\inkPrez Manual.pdf"
    CreateShortcut "$SMPROGRAMS\inkPrez Manual.lnk" "$INSTDIR\inkPrez Manual.pdf"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Like inkPrez's own shortcut, the shortcut stays when an update runs the uninstaller.
  ${If} $UpdateMode <> 1
    Delete "$SMPROGRAMS\inkPrez Manual.lnk"
  ${EndIf}
!macroend
