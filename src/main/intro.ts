// The welcome window (first launch) and "What's new" (after an update): one page, intro.html, in a
// small window of its own over the main one (its child, like settings: it minimizes and closes along
// with it). It is a Nook page, not a tab: sites never see it, and only it may send its commands.
import { join } from 'node:path'

import { BrowserWindow } from 'electron'
import type { WebContents } from 'electron'

import type { IntroState } from '../shared/types'

const BG = '#1b1a20'
const WIDTH = 820
const HEIGHT = 560

export class IntroWindow {
  private win: BrowserWindow | null = null
  private state: IntroState | null = null

  constructor(
    private readonly parent: () => BrowserWindow | null,
    /** The window closed, by its button or the ✕: mode is what it showed. */
    private readonly onClosed: (mode: IntroState['mode']) => void,
    /** The window got focus (back from the system's default apps: check again). */
    private readonly onFocus: () => void = () => {},
  ) {}

  get window(): BrowserWindow | null {
    return this.win && !this.win.isDestroyed() ? this.win : null
  }

  get mode(): IntroState['mode'] | null {
    return this.win ? (this.state?.mode ?? null) : null
  }

  isSender(wc: WebContents): boolean {
    return !!this.win && !this.win.isDestroyed() && wc === this.win.webContents
  }

  /** Opens the window, or sends it new state (the language changed) if it is open. */
  open(state: IntroState): void {
    this.state = state
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send('intro', state)
      return
    }
    const parent = this.parent() ?? undefined
    // In the middle of the main window.
    const p = parent?.getBounds()
    const win = new BrowserWindow({
      parent,
      width: WIDTH,
      height: HEIGHT,
      ...(p
        ? { x: Math.round(p.x + (p.width - WIDTH) / 2), y: Math.round(p.y + (p.height - HEIGHT) / 2) }
        : { center: true }),
      resizable: false,
      minimizable: false,
      maximizable: false,
      show: false,
      title: 'Nook',
      backgroundColor: BG,
      // No system frame, like settings: the page draws the close button itself.
      titleBarStyle: 'hidden',
      trafficLightPosition: { x: 16, y: 14 },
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
    wc.on('did-finish-load', () => {
      if (this.state) wc.send('intro', this.state)
    })
    // Shown once the main window is: on launch it appears right after it, over it.
    let ready = false
    const show = (): void => {
      if (ready && !win.isDestroyed() && !win.isVisible() && (!parent || parent.isVisible())) win.show()
    }
    win.once('ready-to-show', () => {
      ready = true
      show()
    })
    if (parent && !parent.isVisible()) parent.once('show', show)
    // Explicitly return focus to the main window: otherwise Windows may give it to another app.
    win.on('focus', () => this.onFocus())
    win.on('close', () => parent?.focus())
    win.on('closed', () => {
      if (this.win !== win) return
      this.win = null
      const mode = this.state?.mode
      this.state = null
      if (mode) this.onClosed(mode)
    })
    if (process.env.ELECTRON_RENDERER_URL) void wc.loadURL(`${process.env.ELECTRON_RENDERER_URL}/intro.html`)
    else void wc.loadFile(join(__dirname, '../renderer/intro.html'))
  }

  close(): void {
    if (this.win && !this.win.isDestroyed()) this.win.close()
  }
}
