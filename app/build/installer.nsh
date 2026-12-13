; Replaces an installation made by the Tauri builds (0.0.x), which installed per user in
; %LOCALAPPDATA%\Racing Data Studio. It runs after the new files are in place, so a failed
; install leaves the old application working.
!macro customInstall
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Racing Data Studio" "InstallLocation"
  StrCpy $R1 $R0 1
  ${If} $R1 == '"'
    ; The Tauri installer stored the path between quotes.
    StrCpy $R0 $R0 -1 1
  ${EndIf}
  ${If} $R0 != ""
  ${AndIf} $R0 != $INSTDIR
  ${AndIf} ${FileExists} "$R0\uninstall.exe"
    ; Silent, and without the data removal checkbox: the database is kept. Without
    ; /UPDATE it also removes shortcuts that still point at the old executable.
    ; _?= makes it wait, and must come last and unquoted.
    ExecWait '"$R0\uninstall.exe" /S _?=$R0'
    Delete "$R0\uninstall.exe"
    RMDir "$R0"
  ${EndIf}
!macroend
