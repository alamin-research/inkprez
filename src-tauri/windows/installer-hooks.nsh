; InkBeam's additions to the Tauri NSIS installer (tauri.conf.json:
; bundle > windows > nsis > installerHooks).
;
; npm run installer puts the PDF manual next to InkBeam.exe as "InkBeam Manual.pdf"
; (scripts/make-installer.ps1). It gets a Start menu shortcut beside InkBeam's own one,
; which Tauri creates as $SMPROGRAMS\InkBeam.lnk. Installers built without the manual
; (plain npm run app:build) create no shortcut.

!macro NSIS_HOOK_POSTINSTALL
  ${If} $NoShortcutMode <> 1
  ${AndIf} ${FileExists} "$INSTDIR\InkBeam Manual.pdf"
    CreateShortcut "$SMPROGRAMS\InkBeam Manual.lnk" "$INSTDIR\InkBeam Manual.pdf"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Like InkBeam's own shortcut, the shortcut stays when an update runs the uninstaller.
  ${If} $UpdateMode <> 1
    Delete "$SMPROGRAMS\InkBeam Manual.lnk"
  ${EndIf}
!macroend
