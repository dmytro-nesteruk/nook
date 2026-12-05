// Find in page (Ctrl+F). Chromium does the searching: webContents.findInPage highlights matches
// and scrolls to the active one, and the result (active match number and count) arrives
// via the found-in-page event — on large pages in several batches.
//
// The find bar lives in the overlay (overlay.ts), centered at the bottom of the page, and closes as soon as the page under it
// changes: another tab, another space, following a link.
import type { Rectangle, WebContents } from 'electron'

import type { Overlay } from './overlay'

/** Overlay size: a 360×44 card plus margins for the shadow. */
const WIDTH = 384
const HEIGHT = 68

export class Finder {
  /** The page currently being searched (null means find is closed). */
  private target: WebContents | null = null
  private query = ''
  private active = 0
  private total = 0
  private readonly wired = new WeakSet<WebContents>()

  constructor(private readonly overlay: Overlay) {}

  get open(): boolean {
    return this.target !== null
  }

  get contents(): WebContents | null {
    return this.target
  }

  /** Opens find for page wc above the rectangle page (or returns focus to the field). */
  start(wc: WebContents, page: Rectangle): void {
    if (this.target && this.target !== wc) this.close(false)
    this.wire(wc)
    this.target = wc
    this.overlay.show(barBounds(page))
    // Like Chrome: the previous query stays and is selected, so a new one can be typed right away.
    this.push(true)
    if (this.query) wc.findInPage(this.query, { findNext: true })
  }

  /** New text (dir not set) or the next/previous match of the same text. */
  search(text: string, dir?: 1 | -1): void {
    const wc = this.target
    if (!wc) return
    if (dir === undefined || text !== this.query) {
      this.query = text
      if (!text) {
        wc.stopFindInPage('clearSelection')
        this.active = this.total = 0
        this.push()
        return
      }
      wc.findInPage(text, { findNext: true })
    } else if (text) {
      wc.findInPage(text, { forward: dir === 1, findNext: false })
    }
  }

  /** Next match from the keyboard (F3, Ctrl+G) when focus is on the page. */
  step(dir: 1 | -1): void {
    if (this.target && this.query) this.search(this.query, dir)
  }

  /** Closes find; focusPage — return focus to the page (Esc) instead of leaving it where it was. */
  close(focusPage = true): void {
    const wc = this.target
    if (!wc) return
    this.target = null
    this.active = this.total = 0
    this.overlay.hide()
    if (wc.isDestroyed()) return
    // keepSelection: the found text stays selected, like in Chrome.
    wc.stopFindInPage('keepSelection')
    if (focusPage) wc.focus()
  }

  /** The page moved (window size, sidebar): the overlay follows it. */
  place(page: Rectangle): void {
    if (this.target) this.overlay.place(barBounds(page))
  }

  private wire(wc: WebContents): void {
    if (this.wired.has(wc)) return
    this.wired.add(wc)
    wc.on('found-in-page', (_e, result) => {
      if (wc !== this.target) return
      this.active = result.activeMatchOrdinal
      this.total = result.matches
      this.push()
    })
    // Navigation to another page: the old matches no longer mean anything.
    wc.on('did-start-navigation', (details) => {
      if (wc === this.target && details.isMainFrame && !details.isSameDocument) this.close(false)
    })
    wc.on('destroyed', () => {
      if (wc === this.target) this.close(false)
    })
  }

  private push(select = false): void {
    this.overlay.send({ mode: 'find', query: this.query, active: this.active, total: this.total, select })
  }
}

/** A card centered on the page near the bottom edge. */
function barBounds(page: Rectangle): Rectangle {
  const width = Math.min(WIDTH, page.width)
  const height = Math.min(HEIGHT, page.height)
  return {
    x: Math.round(page.x + (page.width - width) / 2),
    y: page.y + page.height - height,
    width,
    height,
  }
}
