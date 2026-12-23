; Versions up to 1.5.0 were built with Electron and have their own installer. Take that
; app out first, or there would be two. It leaves the listener's data alone, and the
; new app picks that up when it first starts (src/moved.rs).

!define OLD_APP "Software\Microsoft\Windows\CurrentVersion\Uninstall\12411073-11c9-52c7-9bec-481d2318d923"

!macro NSIS_HOOK_PREINSTALL
  Push $0
  Push $1

  ; Installed for this user. Its shortcuts have the names ours will get, so wait until
  ; it is gone: "_?=" makes it run in place, and leaves only itself behind.
  ReadRegStr $0 HKCU "${OLD_APP}" "UninstallString"
  ${If} $0 != ""
    StrCpy $0 $0 -14 1 ; "<path>" /currentuser
    ${GetParent} $0 $1
    ExecWait '"$0" /currentuser /S _?=$1'
    Delete "$0"
    RMDir "$1"
  ${EndIf}

  ; Installed for everyone. Windows asks for permission; declining leaves it there.
  SetRegView 64
  ReadRegStr $0 HKLM "${OLD_APP}" "UninstallString"
  SetRegView lastused
  ${If} $0 != ""
    StrCpy $0 $0 -11 1 ; "<path>" /allusers
    ExecShellWait "runas" "$0" "/allusers /S"
  ${EndIf}

  Pop $1
  Pop $0
!macroend
