; Extra steps for the desktop app's Windows setup (see tauri.conf.json).

; The notes the app wrote about itself go with it. Anything else in that folder
; is left for the "delete the application data" tick box.
!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$LOCALAPPDATA\com.monkeymusic.desktop\server.log"
  Delete "$LOCALAPPDATA\com.monkeymusic.desktop\yt-dlp-updated"
  RMDir "$LOCALAPPDATA\com.monkeymusic.desktop"
!macroend
