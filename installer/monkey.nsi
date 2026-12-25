; Windows setup for Monkey Music. Built by installer/build.mjs.
Unicode true
!include "MUI2.nsh"

Name "Monkey Music"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\MonkeyMusic"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MonkeyMusic"
!define LAUNCH '--headless "$INSTDIR\runtime\node.exe" "$INSTDIR\app\start.mjs"'

!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "$(OpenIt)"
!define MUI_FINISHPAGE_RUN_FUNCTION OpenApp
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
; Setup speaks the language of Windows.
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Spanish"
LangString OpenIt ${LANG_ENGLISH} "Open Monkey Music"
LangString OpenIt ${LANG_SPANISH} "Abrir Monkey Music"
LangString StopIt ${LANG_ENGLISH} "Stop Monkey Music"
LangString StopIt ${LANG_SPANISH} "Detener Monkey Music"

; Removes the program installed under the app's earlier name, so the two never
; fight over the same port. Its downloads folder is left alone.
!macro RemoveOldName
  StrCpy $0 "$LOCALAPPDATA\Programs\AuraMusic"
  IfFileExists "$0\app\start.mjs" 0 +2
    nsExec::Exec '"$0\runtime\node.exe" "$0\app\start.mjs" --stop'
  RMDir /r "$0\app"
  RMDir /r "$0\runtime"
  RMDir /r "$0\bin"
  Delete "$0\aura.ico"
  Delete "$0\Uninstall.exe"
  RMDir "$0"
  Delete "$DESKTOP\Aura Music.lnk"
  RMDir /r "$SMPROGRAMS\Aura Music"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuraMusic"
!macroend

!macro StopServer
  IfFileExists "$INSTDIR\app\start.mjs" 0 +2
    nsExec::Exec '"$INSTDIR\runtime\node.exe" "$INSTDIR\app\start.mjs" --stop'
!macroend

Function OpenApp
  Exec '"$WINDIR\System32\conhost.exe" ${LAUNCH}'
FunctionEnd

Section
  ; A running copy would keep its files locked.
  !insertmacro StopServer
  !insertmacro RemoveOldName
  RMDir /r "$INSTDIR\app"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}/*.*"
  File "/oname=monkey.ico" "${ICON}"

  SetOutPath "$INSTDIR\app"
  CreateShortcut "$DESKTOP\Monkey Music.lnk" "$WINDIR\System32\conhost.exe" '${LAUNCH}' "$INSTDIR\monkey.ico"
  CreateDirectory "$SMPROGRAMS\Monkey Music"
  CreateShortcut "$SMPROGRAMS\Monkey Music\Monkey Music.lnk" "$WINDIR\System32\conhost.exe" '${LAUNCH}' "$INSTDIR\monkey.ico"
  CreateShortcut "$SMPROGRAMS\Monkey Music\$(StopIt).lnk" "$WINDIR\System32\conhost.exe" '${LAUNCH} --stop' "$INSTDIR\monkey.ico"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "Monkey Music"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\monkey.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro StopServer
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\bin"
  ; The quicker copy of yt-dlp the app fetched for itself.
  RMDir /r "$LOCALAPPDATA\MonkeyMusic\.yt-dlp-fast"
  Delete "$INSTDIR\monkey.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$DESKTOP\Monkey Music.lnk"
  RMDir /r "$SMPROGRAMS\Monkey Music"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  ; Downloads in %LOCALAPPDATA%\MonkeyMusic are kept.
SectionEnd
