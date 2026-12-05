; Registers Nook as a browser in Windows (for the current user, HKCU).
; After this, Nook appears in “Settings → Apps → Default apps”, where it can be
; chosen for http/https. The app can't make itself the default browser:
; Windows 10/11 allows only the user to do that.
;
; What we write:
;   Software\Classes\NookURL — the “link for Nook” type: icon and launch command;
;   Software\Clients\StartMenuInternet\Nook — Nook as a browser, Capabilities — what it can do;
;   Software\RegisteredApplications\Nook — Windows takes the list of apps from here.
;
; The command is "Nook.exe" --single-argument "%1": Chromium treats everything after the flag
; as a single address, so a link can't slip its own flags to the app.

!define NOOK_CLIENT "Software\Clients\StartMenuInternet\Nook"
!define NOOK_PROGID "Software\Classes\NookURL"

!macro customInstall
  !define /ifndef NOOK_EXE "$INSTDIR\${APP_EXECUTABLE_FILENAME}"

  WriteRegStr HKCU "${NOOK_PROGID}" "" "Nook URL"
  WriteRegStr HKCU "${NOOK_PROGID}" "FriendlyTypeName" "Nook URL"
  WriteRegStr HKCU "${NOOK_PROGID}\Application" "ApplicationName" "Nook"
  WriteRegStr HKCU "${NOOK_PROGID}\Application" "ApplicationIcon" "${NOOK_EXE},0"
  WriteRegStr HKCU "${NOOK_PROGID}\Application" "ApplicationDescription" "Private browser with spaces"
  WriteRegStr HKCU "${NOOK_PROGID}\DefaultIcon" "" "${NOOK_EXE},0"
  WriteRegStr HKCU "${NOOK_PROGID}\shell\open\command" "" '"${NOOK_EXE}" --single-argument "%1"'

  WriteRegStr HKCU "${NOOK_CLIENT}" "" "Nook"
  WriteRegStr HKCU "${NOOK_CLIENT}\DefaultIcon" "" "${NOOK_EXE},0"
  WriteRegStr HKCU "${NOOK_CLIENT}\shell\open\command" "" '"${NOOK_EXE}"'
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities" "ApplicationName" "Nook"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities" "ApplicationIcon" "${NOOK_EXE},0"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities" "ApplicationDescription" "Private browser with spaces"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities\StartMenu" "StartMenuInternet" "Nook"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities\URLAssociations" "http" "NookURL"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities\URLAssociations" "https" "NookURL"

  WriteRegStr HKCU "Software\RegisteredApplications" "Nook" "${NOOK_CLIENT}\Capabilities"

  ; Notify Explorer that the associations have changed.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  ; During an update the old version is removed before the new one is installed: keep the registration,
  ; otherwise Windows would momentarily “forget” that Nook is the default browser.
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\RegisteredApplications" "Nook"
    DeleteRegKey HKCU "${NOOK_CLIENT}"
    DeleteRegKey HKCU "${NOOK_PROGID}"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ${endIf}
!macroend
