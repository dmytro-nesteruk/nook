import { join } from 'node:path'
import { app, ipcMain } from 'electron'
import { initAdblock } from './adblock'
import { Browser } from './browser'

// Не кажемо сайтам, що це Electron і як називається програма:
// менше ознак для fingerprinting, і сайти не ламаються через незнайомий браузер.
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
app.userAgentFallback = app.userAgentFallback
  .replace(/\sElectron\/\S+/, '')
  .replace(new RegExp(`\\s${escapeRe(app.getName())}\\/\\S+`, 'i'), '')

// Запуск із коду (pnpm dev/start) має свій профіль «Nook Dev»: встановлений Nook працює
// з вашими даними в %APPDATA%\Nook, а розробка поруч їх не чіпає. Профіль має бути
// вибраний до requestSingleInstanceLock: «одна копія» рахується окремо для кожного профілю.
// Явний --user-data-dir (тести) має перевагу.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', join(app.getPath('appData'), 'Nook Dev'))
}

// Windows показує сповіщення лише від програми з AppUserModelID. Для встановленої програми
// він має збігатися з appId інсталятора (electron-builder.yml): з ним створено ярлик у «Пуску».
// Під час розробки Electron радить використовувати шлях до electron.exe.
if (process.platform === 'win32') {
  app.setAppUserModelId(app.isPackaged ? 'local.nook.browser' : process.execPath)
}

/**
 * Адреса з командного рядка: `nook https://…`. Так Windows передає посилання браузеру
 * за замовчуванням. Беремо лише http(s): file:, javascript: тощо ззовні не відкриваємо.
 *
 * Windows запускає Nook як `Nook.exe --single-argument <адреса>` (див. build/installer.nsh):
 * усе після прапорця — одна адреса, тож посилання з пробілами чи «--щось» не стане
 * прапорцем програми. Chromium це розуміє сам, а в process.argv адреса все одно
 * розбита на шматки — склеюємо їх. У second-instance Electron передає її вже цілою,
 * але з нульовим символом у кінці.
 */
function urlFromArgs(argv: string[]): string | null {
  const i = argv.indexOf('--single-argument')
  const candidates = i >= 0 ? [argv.slice(i + 1).join(' ')] : argv.slice(1)
  for (const raw of candidates) {
    const arg = raw.replace(/\0+$/, '').trim()
    if (/^https?:\/\//i.test(arg)) return arg
  }
  return null
}

if (!app.requestSingleInstanceLock()) {
  // Nook уже працює: він отримає наші аргументи через 'second-instance'.
  app.quit()
} else {
  let browser: Browser | null = null

  // Посилання ззовні відкривається в міні-вікні; запуск без адреси просто показує Nook.
  app.on('second-instance', (_e, argv) => {
    const url = urlFromArgs(argv)
    if (url) browser?.openMini(url)
    else browser?.focus()
  })
  app.on('window-all-closed', () => app.quit())

  void app.whenReady().then(async () => {
    // Двигун блокування має бути готовий до першої сторінки.
    await initAdblock()
    browser = new Browser()
    ipcMain.on('cmd', (e, msg: unknown) => browser?.handle(e.sender, msg))
    await browser.start()
    const url = urlFromArgs(process.argv)
    if (url) browser.openMini(url)
  })
}
