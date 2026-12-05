// Overlay above the site's page. The site is a separate WebContentsView lying on top of
// the Nook UI, so the UI can't draw anything over the site. For that there is one more
// small transparent view with our overlay.html page, which we put on top.
// It holds the find bar, the command palette and the drop zones while a tab is dragged.
import { join } from 'node:path'

import { WebContentsView } from 'electron'
import type { BaseWindow, Rectangle, WebContents } from 'electron'

import type { OverlayState } from '../shared/types'
import { currentLang } from './i18n'

export class Overlay {
  private readonly view: WebContentsView
  private shown = false
  private last: OverlayState = { mode: null }
  private ready = false

  constructor(private readonly win: BaseWindow) {
    this.view = new WebContentsView({
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    })
    // Transparent background: only the card with its shadow is visible; the rest of the rectangle is the page underneath.
    this.view.setBackgroundColor('#00000000')
    // Same as the page (RADIUS in browser.ts): the palette's dimmed backdrop doesn't stick out past the corners.
    this.view.setBorderRadius(10)
    this.view.setVisible(false)
    win.contentView.addChildView(this.view)

    const wc = this.view.webContents
    wc.on('will-navigate', (e) => e.preventDefault())
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    wc.on('did-finish-load', () => {
      this.ready = true
      wc.send('overlay', { ...this.last, lang: currentLang() })
    })
    if (process.env.ELECTRON_RENDERER_URL) void wc.loadURL(`${process.env.ELECTRON_RENDERER_URL}/overlay.html`)
    else void wc.loadFile(join(__dirname, '../renderer/overlay.html'))
  }

  get visible(): boolean {
    return this.shown
  }

  isSender(wc: WebContents): boolean {
    return wc === this.view.webContents
  }

  /** Sends the state to the overlay page (if it's still loading, sends it afterwards). */
  send(state: OverlayState): void {
    this.last = state
    if (this.ready) this.view.webContents.send('overlay', { ...state, lang: currentLang() })
  }

  /** focus: false for the drop zones, which only need the mouse (the drag stays with the sidebar). */
  show(bounds: Rectangle, focus = true): void {
    this.view.setBounds(bounds)
    // Re-adding moves the view to the top: tabs created later lie above it.
    this.win.contentView.addChildView(this.view)
    this.view.setVisible(true)
    this.shown = true
    if (focus) this.view.webContents.focus()
  }

  /** Updates the position (the window was resized, etc.). */
  place(bounds: Rectangle): void {
    if (this.shown) this.view.setBounds(bounds)
  }

  hide(): void {
    if (!this.shown) return
    this.shown = false
    this.view.setVisible(false)
    this.send({ mode: null })
  }

  devtools(): void {
    this.view.webContents.openDevTools({ mode: 'detach' })
  }
}
