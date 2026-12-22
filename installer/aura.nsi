; Windows setup for Aura Music. Built by installer/build.mjs.
Unicode true
!include "MUI2.nsh"

Name "Aura Music"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\AuraMusic"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuraMusic"
!define LAUNCH '--headless "$INSTDIR\runtime\node.exe" "$INSTDIR\app\start.mjs"'

!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Open Aura Music"
!define MUI_FINISHPAGE_RUN_FUNCTION OpenApp
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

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
  RMDir /r "$INSTDIR\app"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}/*.*"
  File "/oname=aura.ico" "${ICON}"

  SetOutPath "$INSTDIR\app"
  CreateShortcut "$DESKTOP\Aura Music.lnk" "$WINDIR\System32\conhost.exe" '${LAUNCH}' "$INSTDIR\aura.ico"
  CreateDirectory "$SMPROGRAMS\Aura Music"
  CreateShortcut "$SMPROGRAMS\Aura Music\Aura Music.lnk" "$WINDIR\System32\conhost.exe" '${LAUNCH}' "$INSTDIR\aura.ico"
  CreateShortcut "$SMPROGRAMS\Aura Music\Stop Aura Music.lnk" "$WINDIR\System32\conhost.exe" '${LAUNCH} --stop' "$INSTDIR\aura.ico"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "Aura Music"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\aura.ico"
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
  Delete "$INSTDIR\aura.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$DESKTOP\Aura Music.lnk"
  RMDir /r "$SMPROGRAMS\Aura Music"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  ; Downloads in %LOCALAPPDATA%\AuraMusic are kept.
SectionEnd
