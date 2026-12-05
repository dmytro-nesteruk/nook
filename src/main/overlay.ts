// Верхній шар над сторінкою сайту. Сайт — окремий WebContentsView, що лежить поверх
// інтерфейсу Nook, тож інтерфейс не може нічого намалювати поверх сайту. Для цього є ще
// один маленький прозорий view з нашою сторінкою overlay.html, який ставимо найвищим.
// Зараз у ньому рядок пошуку; згодом — палітра команд.
import { join } from 'node:path'
import { WebContentsView } from 'electron'
import type { BaseWindow, Rectangle, WebContents } from 'electron'
import { currentLang } from './i18n'
import type { OverlayState } from '../shared/types'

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
    // Прозорий фон: видно лише картку з тінню, решта прямокутника — сторінка під нею.
    this.view.setBackgroundColor('#00000000')
    // Як у сторінки (RADIUS у browser.ts): затемнене тло палітри не виступає за кути.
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

  /** Надсилає стан сторінці шару (якщо вона ще вантажиться — надішле після). */
  send(state: OverlayState): void {
    this.last = state
    if (this.ready) this.view.webContents.send('overlay', { ...state, lang: currentLang() })
  }

  show(bounds: Rectangle): void {
    this.view.setBounds(bounds)
    // Повторне додавання переносить view нагору: вкладки, створені пізніше, лежать вище.
    this.win.contentView.addChildView(this.view)
    this.view.setVisible(true)
    this.shown = true
    this.view.webContents.focus()
  }

  /** Оновлює положення (вікно змінило розмір тощо). */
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
