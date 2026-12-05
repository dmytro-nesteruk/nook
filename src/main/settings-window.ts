// Вікно налаштувань. Окреме невелике вікно над головним (його дочірнє: згортається
// й закривається разом із ним). Саме налаштування читає й змінює Browser; тут лише вікно.
import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import type { WebContents } from 'electron'
import { tr } from './i18n'
import type { SettingsSection, SettingsState } from '../shared/types'

const BG = '#1b1a20'

export class SettingsWindow {
  private win: BrowserWindow | null = null
  private section: SettingsSection = 'general'
  /** Номер відкриття: сторінка перемикає розділ лише тоді, коли він змінився. */
  private openSeq = 0

  /** state — поточні налаштування (розділ і лічильник відкриттів додає саме вікно). */
  constructor(
    private readonly parent: () => BrowserWindow | null,
    private readonly state: () => Omit<SettingsState, 'section' | 'openSeq'>,
    /** Вікно відкрилося або отримало фокус (оновити те, що могло змінитися поза Nook). */
    private readonly onFocus: () => void = () => {},
  ) {}

  get window(): BrowserWindow | null {
    return this.win
  }

  isSender(wc: WebContents): boolean {
    return !!this.win && !this.win.isDestroyed() && wc === this.win.webContents
  }

  /** Відкриває вікно (або переносить у нього фокус) на потрібному розділі. */
  open(section?: SettingsSection): void {
    if (section) this.section = section
    this.openSeq++
    if (this.win && !this.win.isDestroyed()) {
      if (this.win.isMinimized()) this.win.restore()
      this.win.focus()
      this.push()
      return
    }
    const parent = this.parent() ?? undefined
    const win = new BrowserWindow({
      parent,
      width: 760,
      height: 540,
      minWidth: 600,
      minHeight: 400,
      show: false,
      title: tr('settings.windowTitle'),
      backgroundColor: BG,
      // Без системної рамки, як головне вікно: кнопку закриття малює сама сторінка.
      // (Кнопки titleBarOverlay від Electron у дочірньому вікні закривали весь браузер.)
      titleBarStyle: 'hidden',
      minimizable: false,
      maximizable: false,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    })
    this.win = win
    win.setMenu(null)
    const wc = win.webContents
    wc.on('will-navigate', (e) => e.preventDefault())
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.once('ready-to-show', () => win.show())
    win.on('focus', () => this.onFocus())
    // Явно повертаємо фокус головному вікну: інакше Windows може віддати його іншій програмі.
    win.on('close', () => parent?.focus())
    win.on('closed', () => {
      if (this.win === win) this.win = null
    })
    if (process.env.ELECTRON_RENDERER_URL) void wc.loadURL(`${process.env.ELECTRON_RENDERER_URL}/settings.html`)
    else void wc.loadFile(join(__dirname, '../renderer/settings.html'))
  }

  /** Надсилає вікну поточні налаштування (якщо воно відкрите). */
  push(): void {
    if (!this.win || this.win.isDestroyed()) return
    this.win.webContents.send('settings', { ...this.state(), section: this.section, openSeq: this.openSeq } satisfies SettingsState)
  }

  close(): void {
    if (this.win && !this.win.isDestroyed()) this.win.close()
  }
}
