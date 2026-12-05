; Реєстрація Nook як браузера у Windows (для поточного користувача, HKCU).
; Після цього Nook є в «Параметри → Програми → Програми за замовчуванням», де його можна
; вибрати для http/https. Зробити себе браузером за замовчуванням сама програма не може:
; Windows 10/11 дозволяє це лише користувачеві.
;
; Що записуємо:
;   Software\Classes\NookURL — тип «посилання для Nook»: іконка й команда запуску;
;   Software\Clients\StartMenuInternet\Nook — Nook як браузер, Capabilities — що він уміє;
;   Software\RegisteredApplications\Nook — звідси Windows бере список програм.
;
; Команда — "Nook.exe" --single-argument "%1": усе після прапорця Chromium вважає
; однією адресою, тож посилання не може підсунути програмі свої прапорці.

!define NOOK_CLIENT "Software\Clients\StartMenuInternet\Nook"
!define NOOK_PROGID "Software\Classes\NookURL"

!macro customInstall
  !define /ifndef NOOK_EXE "$INSTDIR\${APP_EXECUTABLE_FILENAME}"

  WriteRegStr HKCU "${NOOK_PROGID}" "" "Nook URL"
  WriteRegStr HKCU "${NOOK_PROGID}" "FriendlyTypeName" "Nook URL"
  WriteRegStr HKCU "${NOOK_PROGID}\Application" "ApplicationName" "Nook"
  WriteRegStr HKCU "${NOOK_PROGID}\Application" "ApplicationIcon" "${NOOK_EXE},0"
  WriteRegStr HKCU "${NOOK_PROGID}\Application" "ApplicationDescription" "Приватний браузер із просторами"
  WriteRegStr HKCU "${NOOK_PROGID}\DefaultIcon" "" "${NOOK_EXE},0"
  WriteRegStr HKCU "${NOOK_PROGID}\shell\open\command" "" '"${NOOK_EXE}" --single-argument "%1"'

  WriteRegStr HKCU "${NOOK_CLIENT}" "" "Nook"
  WriteRegStr HKCU "${NOOK_CLIENT}\DefaultIcon" "" "${NOOK_EXE},0"
  WriteRegStr HKCU "${NOOK_CLIENT}\shell\open\command" "" '"${NOOK_EXE}"'
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities" "ApplicationName" "Nook"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities" "ApplicationIcon" "${NOOK_EXE},0"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities" "ApplicationDescription" "Приватний браузер із просторами"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities\StartMenu" "StartMenuInternet" "Nook"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities\URLAssociations" "http" "NookURL"
  WriteRegStr HKCU "${NOOK_CLIENT}\Capabilities\URLAssociations" "https" "NookURL"

  WriteRegStr HKCU "Software\RegisteredApplications" "Nook" "${NOOK_CLIENT}\Capabilities"

  ; Повідомляємо Провідник, що асоціації змінилися.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  ; Під час оновлення старе видаляється перед встановленням нового: реєстрацію лишаємо,
  ; інакше Windows на мить «забув» би, що Nook — браузер за замовчуванням.
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\RegisteredApplications" "Nook"
    DeleteRegKey HKCU "${NOOK_CLIENT}"
    DeleteRegKey HKCU "${NOOK_PROGID}"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ${endIf}
!macroend
