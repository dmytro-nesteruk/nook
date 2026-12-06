// Screenshots of a page, like Arc's Capture: the visible part, an area of it, or the whole page.
// The visible part is a copy of what the tab's view shows (webContents.capturePage). The whole page
// is taller than the view: Chromium draws it once more, past the viewport, through the DevTools
// protocol (Page.captureScreenshot with captureBeyondViewport), the way DevTools' "Capture full size
// screenshot" does. Nothing is sent anywhere: the picture goes to the clipboard and, on request, a file.
import { nativeImage } from 'electron'
import type { NativeImage, Rectangle, WebContents } from 'electron'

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
