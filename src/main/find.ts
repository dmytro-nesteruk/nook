// Пошук на сторінці (Ctrl+F). Шукає сам Chromium: webContents.findInPage підсвічує збіги
// і прокручує до активного, а результат (номер активного збігу і кількість) приходить
// подією found-in-page — на великих сторінках кількома порціями.
//
// Рядок пошуку живе у верхньому шарі (overlay.ts), по центру внизу сторінки, і закривається, щойно сторінка під ним
// змінюється: інша вкладка, інший простір, перехід за посиланням.
import type { Rectangle, WebContents } from 'electron'
import type { Overlay } from './overlay'

/** Розмір шару: картка 360×44 плюс поля для тіні. */
const WIDTH = 384
const HEIGHT = 68

export class Finder {
  /** Сторінка, у якій зараз шукаємо (null — пошук закритий). */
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

  /** Відкриває пошук для сторінки wc над прямокутником page (або повертає фокус у поле). */
  start(wc: WebContents, page: Rectangle): void {
    if (this.target && this.target !== wc) this.close(false)
    this.wire(wc)
    this.target = wc
    this.overlay.show(barBounds(page))
    // Як у Chrome: попередній запит лишається і виділений, щоб одразу надрукувати новий.
    this.push(true)
    if (this.query) wc.findInPage(this.query, { findNext: true })
  }

  /** Новий текст (dir не задано) або наступний/попередній збіг того самого тексту. */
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

  /** Наступний збіг із клавіатури (F3, Ctrl+G), коли фокус на сторінці. */
  step(dir: 1 | -1): void {
    if (this.target && this.query) this.search(this.query, dir)
  }

  /** Закриває пошук; focusPage — повернути фокус сторінці (Esc), а не лишити де був. */
  close(focusPage = true): void {
    const wc = this.target
    if (!wc) return
    this.target = null
    this.active = this.total = 0
    this.overlay.hide()
    if (wc.isDestroyed()) return
    // keepSelection: знайдений текст лишається виділеним, як у Chrome.
    wc.stopFindInPage('keepSelection')
    if (focusPage) wc.focus()
  }

  /** Сторінку посунули (розмір вікна, панель): шар їде слідом. */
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
    // Перехід на іншу сторінку: старі збіги вже нічого не значать.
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

/** Картка по центру сторінки біля нижнього краю. */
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
