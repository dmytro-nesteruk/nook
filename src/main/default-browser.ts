// Браузер за замовчуванням у Windows. Реєструє Nook інсталятор (build/installer.nsh), а вибирає
// користувач у Параметрах Windows: програмам Windows 10/11 цього робити не дає.
import { execFile } from 'node:child_process'
import { app, shell } from 'electron'
import type { DefaultBrowserStatus } from '../shared/types'

/** ProgID, який інсталятор записує для http/https. */
const PROG_ID = 'NookURL'
const HTTPS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https'

/**
 * Чи вибрано Nook для https. Нові збірки Windows 11 зберігають вибір у
 * UserChoiceLatest\ProgId (а UserChoice лишається застарілим), старіші — лише в UserChoice.
 * Під час розробки (Nook не встановлений і не зареєстрований) — 'unavailable'.
 */
export async function defaultBrowserStatus(): Promise<DefaultBrowserStatus> {
  if (process.platform !== 'win32' || !app.isPackaged) return 'unavailable'
  const out = await new Promise<string>((resolve) =>
    execFile('reg', ['query', HTTPS_KEY, '/s'], { windowsHide: true }, (_err, stdout) => resolve(stdout ?? '')),
  )
  // Вивід reg: рядок із назвою ключа, під ним його значення ("    ProgId    REG_SZ    X").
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

/** Відкриває в Параметрах Windows сторінку Nook у «Програмах за замовчуванням». */
export function openDefaultAppsSettings(): void {
  void shell.openExternal('ms-settings:defaultapps?registeredAppUser=Nook')
}
