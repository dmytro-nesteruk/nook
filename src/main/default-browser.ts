// Default browser.
// Windows: the installer registers Nook (build/installer.nsh), but the user makes the choice
// in Windows Settings: Windows 10/11 doesn't let apps do it themselves.
// macOS: Nook declares http/https in its Info.plist (electron-builder.yml, mac.protocols) and can ask
// to become the default itself; macOS shows its own confirmation dialog.
import { execFile } from 'node:child_process'

import { app, shell } from 'electron'

import type { DefaultBrowserStatus } from '../shared/types'

/** ProgID that the installer writes for http/https. */
const PROG_ID = 'NookURL'
const HTTPS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https'

/**
 * Whether Nook is chosen for https. During development (Nook isn't installed or registered)
 * it's 'unavailable': on macOS the running app would be Electron.app, not Nook.
 */
export async function defaultBrowserStatus(): Promise<DefaultBrowserStatus> {
  if (!app.isPackaged) return 'unavailable'
  if (process.platform === 'darwin') return app.isDefaultProtocolClient('https') ? 'yes' : 'no'
  if (process.platform !== 'win32') return 'unavailable'
  // Newer Windows 11 builds store the choice in UserChoiceLatest\ProgId (while UserChoice stays stale);
  // older ones only in UserChoice.
  const out = await new Promise<string>((resolve) =>
    execFile('reg', ['query', HTTPS_KEY, '/s'], { windowsHide: true }, (_err, stdout) => resolve(stdout ?? '')),
  )
  // reg output: a line with the key name, followed by its values ("    ProgId    REG_SZ    X").
  let key = ''
  let latest: string | undefined
  let legacy: string | undefined
  for (const line of out.split(/\r?\n/)) {
    if (line.startsWith('HKEY_')) key = line.trim()
    const m = /^\s+ProgId\s+REG_SZ\s+(.+?)\s*$/.exec(line)
    if (!m) continue
    if (key.endsWith('\\UserChoiceLatest\\ProgId')) latest = m[1]
    else if (key.endsWith('\\UserChoice')) legacy = m[1]
  }
  return (latest ?? legacy) === PROG_ID ? 'yes' : 'no'
}

/**
 * "Make Nook the default browser". Windows: opens Nook's page under “Default apps” in Windows Settings.
 * macOS: asks for http and https; macOS confirms with a dialog of its own (its answer is picked up
 * when the settings window gets focus back).
 */
export function makeDefaultBrowser(): void {
  if (process.platform === 'darwin') {
    app.setAsDefaultProtocolClient('http')
    app.setAsDefaultProtocolClient('https')
  } else void shell.openExternal('ms-settings:defaultapps?registeredAppUser=Nook')
}
