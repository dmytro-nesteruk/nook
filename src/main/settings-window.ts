// Settings window. A separate small window above the main one (its child: it minimizes
// and closes along with it). Browser reads and changes the settings themselves; this is just the window.
import { join } from 'node:path'

import { BrowserWindow } from 'electron'
import type { WebContents } from 'electron'

import type { SettingsSection, SettingsState } from '../shared/types'
import { tr } from './i18n'

const BG = '#1b1a20'

export class SettingsWindow {
  private win: BrowserWindow | null = null
  private section: SettingsSection = 'general'
  /** Open counter: the page switches section only when it has changed. */
  private openSeq = 0

  /** state: the current settings (the window itself adds the section and the open counter). */
  constructor(
    private readonly parent: () => BrowserWindow | null,
    private readonly state: () => Omit<SettingsState, 'section' | 'openSeq'>,
    /** The window opened or got focus (refresh whatever might have changed outside Nook). */
    private readonly onFocus: () => void = () => {},
  ) {}

  get window(): BrowserWindow | null {
    return this.win
  }

  isSender(wc: WebContents): boolean {
    return !!this.win && !this.win.isDestroyed() && wc === this.win.webContents
  }

  /** Opens the window (or moves focus to it) at the requested section. */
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
      // No system frame, like the main window: the page draws the close button itself.
      // (Electron's titleBarOverlay buttons in a child window closed the whole browser.)
      titleBarStyle: 'hidden',
      // macOS: the traffic lights in the top strip above the section list.
      trafficLightPosition: { x: 16, y: 14 },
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
    // Explicitly return focus to the main window: otherwise Windows may give it to another app.
    win.on('close', () => parent?.focus())
    win.on('closed', () => {
      if (this.win === win) this.win = null
    })
    if (process.env.ELECTRON_RENDERER_URL) void wc.loadURL(`${process.env.ELECTRON_RENDERER_URL}/settings.html`)
    else void wc.loadFile(join(__dirname, '../renderer/settings.html'))
  }

  /** Sends the current settings to the window (if it's open). */
  push(): void {
    if (!this.win || this.win.isDestroyed()) return
    this.win.webContents.send('settings', {
      ...this.state(),
      section: this.section,
      openSeq: this.openSeq,
    } satisfies SettingsState)
  }

  close(): void {
    if (this.win && !this.win.isDestroyed()) this.win.close()
  }
}
