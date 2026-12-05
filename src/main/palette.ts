// Палітра команд (Ctrl+K). Живе у верхньому шарі (overlay.ts), як і пошук на сторінці.
// Шар займає всю сторінку: картка посередині, решта — напівпрозоре тло, клік по якому
// закриває палітру. Фільтрує список сама сторінка шару; сюди повертається лише вибір.
import type { Rectangle } from 'electron'
import type { PaletteAction, PaletteTab } from '../shared/types'
import type { Overlay } from './overlay'

export class Palette {
  private shown = false
  private seq = 0

  /** restoreFocus — куди повернути фокус після закриття (сторінка або інтерфейс). */
  constructor(
    private readonly overlay: Overlay,
    private readonly restoreFocus: () => void,
  ) {}

  get open(): boolean {
    return this.shown
  }

  start(page: Rectangle, tabs: PaletteTab[], actions: PaletteAction[]): void {
    this.shown = true
    this.overlay.show(page)
    this.overlay.send({ mode: 'palette', tabs, actions, seq: ++this.seq })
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
