import { join } from 'node:path'

import { app, ipcMain } from 'electron'

import { initAdblock } from './adblock'
import { Browser } from './browser'

// Don't tell sites that this is Electron or what the app is called:
// fewer signals for fingerprinting, and sites don't break over an unfamiliar browser.
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
app.userAgentFallback = app.userAgentFallback
  .replace(/\sElectron\/\S+/, '')
  .replace(new RegExp(`\\s${escapeRe(app.getName())}\\/\\S+`, 'i'), '')

// Running from source (pnpm dev/start) uses its own "Nook Dev" profile: the installed Nook works
// with your data in %APPDATA%\Nook, and development alongside it doesn't touch it. The profile must be
// chosen before requestSingleInstanceLock: "single instance" is counted separately for each profile.
// An explicit --user-data-dir (tests) takes precedence.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', join(app.getPath('appData'), 'Nook Dev'))
}

// Windows shows notifications only from an app with an AppUserModelID. For the installed app
// it must match the installer's appId (electron-builder.yml): the Start menu shortcut was created with it.
// During development Electron recommends using the path to electron.exe.
if (process.platform === 'win32') {
  app.setAppUserModelId(app.isPackaged ? 'local.nook.browser' : process.execPath)
}

const isWebUrl = (url: string): boolean => /^https?:\/\//i.test(url)

/**
 * Address from the command line: `nook https://…`. This is how Windows passes links to the default
 * browser (macOS uses the 'open-url' event instead, see below). Only http(s) is accepted: file:, javascript: etc. from outside are not opened.
 *
 * Windows launches Nook as `Nook.exe --single-argument <address>` (see build/installer.nsh):
 * everything after the flag is one address, so a link with spaces or "--something" won't become
 * an app flag. Chromium understands this itself, but in process.argv the address is still
 * split into pieces — we join them back. In second-instance Electron passes it already whole,
 * but with a null character at the end.
 */
function urlFromArgs(argv: string[]): string | null {
  const i = argv.indexOf('--single-argument')
  const candidates = i >= 0 ? [argv.slice(i + 1).join(' ')] : argv.slice(1)
  for (const raw of candidates) {
    const arg = raw.replace(/\0+$/, '').trim()
    if (isWebUrl(arg)) return arg
  }
  return null
}

if (!app.requestSingleInstanceLock()) {
  // Nook is already running: it will receive our arguments via 'second-instance'.
  app.quit()
} else {
  let browser: Browser | null = null
  /** Links that arrived before Nook finished starting (macOS sends them right at launch). */
  let pending: string[] | null = []

  // macOS: links from other apps (Nook as the default browser) and from `open -a Nook <url>`.
  // Only http(s), as on Windows; each opens in a mini window.
  app.on('open-url', (e, url) => {
    e.preventDefault()
    if (!isWebUrl(url)) return
    if (pending) pending.push(url)
    else browser?.openMini(url)
  })

  // An external link opens in a mini window; launching without an address just shows Nook.
  app.on('second-instance', (_e, argv) => {
    const url = urlFromArgs(argv)
    if (url) browser?.openMini(url)
    else browser?.focus()
  })
  // macOS: the app stays in the Dock without windows (the main window is only hidden, see Browser),
  // and clicking the Dock icon shows it again. Elsewhere closing the last window quits Nook.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('activate', () => browser?.focus())

  void app.whenReady().then(async () => {
    // The blocking engine must be ready before the first page.
    await initAdblock()
    browser = new Browser()
    ipcMain.on('cmd', (e, msg: unknown) => browser?.handle(e.sender, msg))
    await browser.start()
    const url = urlFromArgs(process.argv)
    if (url) browser.openMini(url)
    for (const u of pending ?? []) browser.openMini(u)
    pending = null
  })
}
