Unicode true
!include "MUI2.nsh"
!define APPNAME "Burrow Writer"
!define VERSION "0.0.0"
!define EXE "Burrow Writer.exe"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\BurrowWriter"
Name "${APPNAME}"
OutFile "dist\Burrow-Writer-Setup-${VERSION}.exe"
; Always this folder, never one the user picks: uninstalling removes the whole folder.
InstallDir "$LOCALAPPDATA\Programs\Burrow Writer"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEPAGE_TITLE "Burrow Writer ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "A quiet place to write a novel.$\r$\n$\r$\nNo admin rights and no account needed. Your books are kept as ordinary files in Documents, and stay there if you ever uninstall."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Start Burrow Writer now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Ask a running copy to close first, so it saves; only then make sure it is gone and its files can be replaced.
!macro CloseApp
  nsExec::Exec 'taskkill /IM "${EXE}"'
  Sleep 3000
  nsExec::Exec 'taskkill /IM "${EXE}" /F'
  Sleep 500
!macroend

Section "Install"
  ; An update leaves the desktop alone: only a first install adds the icon, so one that was moved or deleted stays that way.
  StrCpy $R9 "first"
  IfFileExists "$INSTDIR\${EXE}" 0 +2
  StrCpy $R9 "update"
  !insertmacro CloseApp
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources\app"
  File /r "dist\win-unpacked\*.*"
  File "icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall Burrow Writer.exe"
  CreateShortcut "$SMPROGRAMS\Burrow Writer.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico"
  StrCmp $R9 "update" +2
  CreateShortcut "$DESKTOP\Burrow Writer.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "vanir-hiem"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall Burrow Writer.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ; Silent installs come from the app's own updater: start it again when done.
  IfSilent 0 +2
  Exec '"$INSTDIR\${EXE}"'
SectionEnd

Section "Uninstall"
  !insertmacro CloseApp
  Delete "$DESKTOP\Burrow Writer.lnk"
  Delete "$SMPROGRAMS\Burrow Writer.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  ; Books (Documents\Burrow Writer) and settings (%APPDATA%\burrow-writer) are kept on purpose.
SectionEnd
