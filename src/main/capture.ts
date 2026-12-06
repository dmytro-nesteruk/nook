// Screenshots of a page, like Arc's Capture: the visible part, an area of it, or the whole page.
// The visible part is a copy of what the tab's view shows (webContents.capturePage). The whole page
// is taller than the view: Chromium draws it once more, past the viewport, through the DevTools
// protocol (Page.captureScreenshot with captureBeyondViewport), the way DevTools' "Capture full size
// screenshot" does. Nothing is sent anywhere: the picture goes to the clipboard and, on request, a file.
import { nativeImage } from 'electron'
import type { NativeImage, Rectangle, WebContents } from 'electron'

import type { Overlay } from './overlay'

/** Taller pictures are cut off at this height (pixels): GPUs don't draw textures much larger. */
const MAX_PIXELS_TALL = 16384

/** The visible part of the page, or the area rect of it (in the view's coordinates, DIP). */
export function captureVisible(wc: WebContents, rect?: Rectangle): Promise<NativeImage> {
  return rect ? wc.capturePage(rect) : wc.capturePage()
}

/** The whole page, top to bottom; the visible part if the page can't be drawn whole. */
export async function captureFullPage(wc: WebContents): Promise<NativeImage> {
  const dbg = wc.debugger
  // Our own attachment from a capture still running: draw what is visible instead of waiting.
  if (dbg.isAttached()) return wc.capturePage()
  try {
    dbg.attach('1.3')
  } catch {
    return wc.capturePage()
  }
  try {
    // cssContentSize: the page's whole size in CSS pixels (the layout's, independent of zoom).
    const metrics = (await dbg.sendCommand('Page.getLayoutMetrics')) as {
      cssContentSize: { width: number; height: number }
      cssLayoutViewport: { clientWidth: number }
      cssVisualViewport: { clientWidth: number }
      visualViewport: { clientWidth: number }
    }
    // Device pixels per CSS pixel (screen scaling and zoom): the CSS and device sizes of the viewport.
    const scale = metrics.visualViewport.clientWidth / metrics.cssVisualViewport.clientWidth || 1
    // The width is the viewport's: a page wider than its window (a stray wide element) would otherwise
    // come out with an empty strip on the right.
    const width = Math.ceil(metrics.cssLayoutViewport.clientWidth)
    const height = Math.min(Math.ceil(metrics.cssContentSize.height), Math.floor(MAX_PIXELS_TALL / scale))
    const shot = (await dbg.sendCommand('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    })) as { data: string }
    return nativeImage.createFromBuffer(Buffer.from(shot.data, 'base64'))
  } catch {
    return wc.capturePage()
  } finally {
    // Detached at once: an attached debugger slows the page down and shows in its DevTools.
    if (dbg.isAttached()) dbg.detach()
  }
}

// ---------- Screenshot mode and the card ----------
// Ctrl+Shift+2 (the site panel's camera, the palette): the overlay covers the active page; dragging
// takes an area, the bar at the bottom takes the visible part or the whole page (Capture.svelte). The
// picture goes to the clipboard, and a card with its preview appears in the page's corner for a few
// seconds, with "Save" (ShotCard.svelte).

/** The card's preview: at most this size (DIP); a tall page shows its top. */
const PREVIEW_W = 228
const PREVIEW_H = 140
/** The card around the preview: padding, the buttons' row; and the room for its shadow around it. */
const CARD_EXTRA_H = 58
const CARD_EXTRA_W = 20
const SHADOW = 12

export type ShotKind = 'visible' | 'full' | 'area'

export class Capture {
  /** The page in screenshot mode (null: the mode is off). */
  private target: WebContents | null = null
  /** The last screenshot, for "Save", while its card is shown. */
  private shot: { image: NativeImage; name: string; saved: boolean; preview: string } | null = null
  private previewH = 0
  private seq = 0

  /**
   * restoreFocus: back to the page or the UI after the mode;
   * copy: the picture to the clipboard; save: asks where and writes the file (true when written).
   */
  constructor(
    private readonly overlay: Overlay,
    private readonly restoreFocus: () => void,
    private readonly copy: (image: NativeImage) => Promise<void>,
    private readonly save: (image: NativeImage, name: string) => Promise<boolean>,
  ) {}

  /** The page in screenshot mode, if the mode is on. */
  get contents(): WebContents | null {
    return this.target
  }

  /** Whether the overlay is this class's (the mode or the card). */
  get open(): boolean {
    return this.target !== null || this.shot !== null
  }

  /** Screenshot mode over the page wc, which occupies the rectangle page. */
  start(wc: WebContents, page: Rectangle): void {
    this.shot = null
    this.target = wc
    this.overlay.show(page)
    this.overlay.send({ mode: 'capture', seq: ++this.seq })
  }

  /** Takes the screenshot of the page in the mode (rect: the area, for 'area'), then shows its card in page. */
  async take(kind: ShotKind, page: Rectangle, rect?: Rectangle): Promise<void> {
    const wc = this.target
    if (!wc) return
    // The mode is gone at once: it isn't in the picture anyway (it's another view), but the page is
    // the user's again while a whole page is being drawn.
    this.close()
    if (wc.isDestroyed()) return
    const image =
      kind === 'full' ? await captureFullPage(wc) : await captureVisible(wc, kind === 'area' ? rect : undefined)
    if (image.isEmpty()) return
    await this.copy(image)
    this.shot = { image, name: fileName(wc.getURL()), saved: false, preview: this.makePreview(image) }
    this.showCard(page)
  }

  /** "Save" on the card. */
  async saveShot(): Promise<void> {
    const shot = this.shot
    if (!shot || shot.saved) return
    const saved = await this.save(shot.image, shot.name)
    if (this.shot !== shot) return
    shot.saved = saved
    // Sent either way: a new seq tells the card the dialog is closed (its "Save" works again).
    this.seq++
    this.sendCard()
  }

  /** The wheel over the mode: to the page beneath, where the cursor is (DOM deltas: down is positive). */
  scroll(x: number, y: number, dx: number, dy: number): void {
    const wc = this.target
    if (!wc || wc.isDestroyed()) return
    // Chromium's wheel deltas point the other way (positive is up).
    wc.sendInputEvent({
      type: 'mouseWheel',
      x,
      y,
      deltaX: -dx,
      deltaY: -dy,
      canScroll: true,
      hasPreciseScrollingDeltas: true,
    })
  }

  /** A scrolling key pressed in the mode: to the page beneath. */
  key(keyCode: string): void {
    const wc = this.target
    if (!wc || wc.isDestroyed()) return
    wc.sendInputEvent({ type: 'rawKeyDown', keyCode })
    wc.sendInputEvent({ type: 'keyUp', keyCode })
  }

  /** Leaves the mode or hides the card. focus: give focus back (Esc in the mode). */
  close(focus = false): void {
    if (!this.open) return
    const wasMode = this.target !== null
    this.target = null
    this.shot = null
    this.overlay.hide()
    if (focus && wasMode) this.restoreFocus()
  }

  /** The page moved (window resized, sidebar): the mode covers it, the card stays in its corner. */
  place(page: Rectangle): void {
    if (this.target) this.overlay.place(page)
    else if (this.shot) this.overlay.place(this.cardBounds(page))
  }

  private makePreview(image: NativeImage): string {
    const { width, height } = image.getSize()
    // A taller picture than the preview's shape shows its top part.
    const cropH = Math.min(height, Math.round((width * PREVIEW_H) / PREVIEW_W))
    const top = cropH < height ? image.crop({ x: 0, y: 0, width, height: cropH }) : image
    // Always the card's width (a small area is enlarged): the card's height is known here.
    this.previewH = Math.max(1, Math.round((cropH * PREVIEW_W) / width))
    // Twice the size: sharp on high-density screens.
    return top.resize({ width: PREVIEW_W * 2, quality: 'good' }).toDataURL()
  }

  private cardBounds(page: Rectangle): Rectangle {
    const width = PREVIEW_W + CARD_EXTRA_W + 2 * SHADOW
    const height = this.previewH + CARD_EXTRA_H + 2 * SHADOW
    return { x: page.x + page.width - width, y: page.y + page.height - height, width, height }
  }

  private showCard(page: Rectangle): void {
    // Without focus: the card doesn't take the keyboard away from the page.
    this.overlay.show(this.cardBounds(page), false)
    this.sendCard()
  }

  private sendCard(): void {
    const shot = this.shot
    if (!shot) return
    const { width, height } = shot.image.getSize()
    this.overlay.send({ mode: 'shot', preview: shot.preview, width, height, saved: shot.saved, seq: this.seq })
  }
}

/** "Screenshot example.com 2026-12-06 14.05.09.png": the site and the local time. */
function fileName(url: string): string {
  let host = ''
  try {
    // Only what a file name may hold everywhere ([::1] has colons).
    host = new URL(url).hostname.replace(/^www\./, '').replace(/[^\w.-]+/g, '_')
  } catch {
    // no site in the name
  }
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`
  return `${['Screenshot', host, stamp].filter(Boolean).join(' ')}.png`
}
