// Command palette (Ctrl+K). Lives in the overlay (overlay.ts), like find-in-page.
// The overlay covers the whole page: a card in the middle, the rest a translucent backdrop; clicking it
// closes the palette. The overlay page filters the list itself; only the selection comes back here.
import type { Rectangle } from 'electron'

import type { PaletteAction, PaletteArchived, PaletteTab } from '../shared/types'
import type { Overlay } from './overlay'

export class Palette {
  private shown = false
  private seq = 0

  /** restoreFocus: where to return focus after closing (the page or the UI). */
  constructor(
    private readonly overlay: Overlay,
    private readonly restoreFocus: () => void,
  ) {}

  get open(): boolean {
    return this.shown
  }

  start(page: Rectangle, tabs: PaletteTab[], actions: PaletteAction[], archived: PaletteArchived[]): void {
    this.shown = true
    this.overlay.show(page)
    this.overlay.send({ mode: 'palette', tabs, actions, archived, seq: ++this.seq })
  }

  close(focus = true): void {
    if (!this.shown) return
    this.shown = false
    this.overlay.hide()
    if (focus) this.restoreFocus()
  }

  place(page: Rectangle): void {
    if (this.shown) this.overlay.place(page)
  }
}
