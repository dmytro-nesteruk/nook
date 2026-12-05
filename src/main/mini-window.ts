// Міні-вікно (як Little Arc): посилання ззовні відкривається в окремому маленькому вікні,
// а не новою вкладкою. Подивилися й закрили, або одним кліком перенесли сторінку в простір.
//
// Вікно без системної рамки: зверху смуга (сторінка mini.html з адресою й кнопками),
// під нею сайт у WebContentsView. Сайт працює в сесії простору, тож бачить ваші входи.
// Про простори, вкладки й налаштування вікно не знає: усе це робить Browser через MiniHost.
import { join } from 'node:path'
import { BrowserWindow, Menu, WebContentsView, clipboard, screen, shell } from 'electron'
import type { ContextMenuParams, Input, MenuItemConstructorOptions, WebContents } from 'electron'
import type { Command, MiniState } from '../shared/types'
import { errorPageScript } from './errorpage'
import { allowHttp, wasUpgraded } from './https'
import { currentLang, tr } from './i18n'
import { isWebUrl, toUrl } from './url'

/** Висота смуги з адресою й кнопками. */
const BAR = 40
// Багато сайтів для комп'ютера розраховані щонайменше на 1000–1024 px (видача DuckDuckGo,
// наприклад, має ширину 1000): вужче вікно дало б горизонтальну прокрутку.
const WIDTH = 1060
const HEIGHT = 720
/** Розмір, до якого користувач розтягнув міні-вікно: наступні відкриваються такими ж (до перезапуску). */
let lastSize: { width: number; height: number } | null = null
/** Кожне наступне міні-вікно трохи зсунуте, щоб не лягти точно на попереднє. */
const CASCADE = 28

export interface MiniHost {
  /** Простір, у чиїй сесії відкрито сайт (для назви й кольору на кнопці «У простір»). */
  workspace(): { name: string; color: string }
  /** Усі простори для меню «У який простір». */
  spaces(): { id: string; name: string }[]
  /** «У простір»: відкрити адресу вкладкою в просторі (за замовчуванням — у просторі вікна). */
  toSpace(url: string, wsId: string): void
  /** Сайт відкриває посилання в новій вкладці: воно йде в простір, а не в нове міні-вікно. */
  openLink(url: string): void
  closed(): void
}

export class MiniWindow {
  readonly win: BrowserWindow
  private readonly site: WebContentsView
  private loading = false
  private focusSeq = 0
  /** Хост, для якого сторінка помилки пропонує «Продовжити через HTTP». */
  private httpFallbackHost: string | undefined

  constructor(
    readonly wsId: string,
    partition: string,
    url: string | null,
    index: number,
    private readonly host: MiniHost,
  ) {
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    const width = Math.min(lastSize?.width ?? WIDTH, area.width)
    const height = Math.min(lastSize?.height ?? HEIGHT, area.height)
    const shift = (index % 6) * CASCADE
    const win = new BrowserWindow({
      x: Math.round(area.x + (area.width - width) / 2) + shift,
      y: Math.round(area.y + (area.height - height) / 2) + shift,
      width,
      height,
      minWidth: 420,
      minHeight: 300,
      show: false,
      title: 'Nook',
      backgroundColor: '#1b1a20',
      // Як вікно налаштувань: без рамки й без titleBarOverlay, кнопки малює смуга.
      titleBarStyle: 'hidden',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    })
    this.win = win
    // Без меню програми: його гарячі клавіші (Ctrl+W тощо) діяли б на головне вікно.
    // Свої клавіші міні-вікна — у keys().
    win.setMenu(null)

    const bar = win.webContents
    bar.on('will-navigate', (e) => e.preventDefault())
    bar.setWindowOpenHandler(() => ({ action: 'deny' }))
    bar.on('before-input-event', (e, input) => this.keys(e, input))
    if (process.env.ELECTRON_RENDERER_URL) void bar.loadURL(`${process.env.ELECTRON_RENDERER_URL}/mini.html`)
    else void bar.loadFile(join(__dirname, '../renderer/mini.html'))

    this.site = new WebContentsView({
      webPreferences: {
        partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
        safeDialogs: true,
      },
    })
    this.site.setBackgroundColor('#ffffff')
    win.contentView.addChildView(this.site)
    this.place()
    win.on('resize', () => this.place())
    // Лише зміна розміру мишею (не розгортання на весь екран) стає розміром для наступних вікон.
    win.on('resized', () => {
      if (win.isMaximized()) return
      const [w, h] = win.getSize()
      lastSize = { width: w, height: h }
    })
    this.wire(this.site.webContents)
    if (url) void this.site.webContents.loadURL(url).catch(() => {})

    win.once('ready-to-show', () => {
      win.show()
      // З адресою — фокус на сайт; порожнє вікно — фокус в адресу, щоб одразу вводити.
      if (url) this.site.webContents.focus()
      else this.focusAddress()
    })
    win.on('closed', () => {
      if (!this.site.webContents.isDestroyed()) this.site.webContents.close()
      this.host.closed()
    })
  }

  get url(): string {
    return this.site.webContents.getURL()
  }

  isSender(wc: WebContents): boolean {
    return !this.win.isDestroyed() && wc === this.win.webContents
  }

  close(): void {
    if (!this.win.isDestroyed()) this.win.close()
  }

  /** Команди смуги цього вікна. */
  handle(c: Command): void {
    const wc = this.site.webContents
    switch (c.type) {
      case 'miniReady': return this.push()
      case 'miniNavigate': {
        const url = typeof c.input === 'string' ? toUrl(c.input) : null
        if (url) {
          void wc.loadURL(url).catch(() => {})
          wc.focus()
        }
        return
      }
      case 'miniBack': if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); return
      case 'miniReload': return wc.reload()
      case 'miniCopy': if (isWebUrl(this.url)) clipboard.writeText(this.url); return
      case 'miniToSpace': return this.toSpace()
      case 'miniSpaceMenu': return this.spaceMenu(Number(c.x), Number(c.y))
      case 'miniClose': return this.close()
    }
  }

  /** Надсилає смузі поточний стан. */
  push(): void {
    if (this.win.isDestroyed()) return
    const wc = this.site.webContents
    const url = this.url
    const state: MiniState = {
      url: isWebUrl(url) ? url : '',
      title: wc.getTitle(),
      loading: this.loading,
      canGoBack: wc.navigationHistory.canGoBack(),
      workspace: this.host.workspace(),
      focusSeq: this.focusSeq,
      lang: currentLang(),
    }
    this.win.webContents.send('mini', state)
    this.win.setTitle(state.title || 'Nook')
  }

  private place(): void {
    const [w, h] = this.win.getContentSize()
    this.site.setBounds({ x: 0, y: BAR, width: w, height: Math.max(0, h - BAR) })
  }

  private focusAddress(): void {
    this.focusSeq++
    this.win.webContents.focus()
    this.push()
  }

  private toSpace(wsId = this.wsId): void {
    const url = this.url
    if (isWebUrl(url)) this.host.toSpace(url, wsId)
    this.close()
  }

  /**
   * Меню «У який простір». Інший простір — інша сесія: сторінка відкриється там
   * з його cookies, тобто можливо вже без вашого входу.
   */
  private spaceMenu(x: number, y: number): void {
    const items: MenuItemConstructorOptions[] = this.host.spaces().map((w) => ({
      label: w.name.replace(/&/g, '&&'),
      type: 'radio',
      checked: w.id === this.wsId,
      click: () => this.toSpace(w.id),
    }))
    // x, y — лівий нижній кут кнопки ▾ (від смуги); без них — під смугою.
    const ok = Number.isFinite(x) && Number.isFinite(y)
    Menu.buildFromTemplate(items).popup({ window: this.win, x: ok ? Math.round(x) : 0, y: ok ? Math.round(y) : BAR })
  }

  /** Гарячі клавіші міні-вікна (і на смузі, і на сайті). */
  private keys(e: Electron.Event, input: Input): void {
    if (input.type !== 'keyDown') return
    const wc = this.site.webContents
    const ctrl = input.control || input.meta
    const key = input.key.toLowerCase()
    let done = true
    if (ctrl && key === 'w') this.close()
    else if (ctrl && key === 'o') this.toSpace()
    else if (ctrl && key === 'l') this.focusAddress()
    else if ((ctrl && key === 'r') || input.key === 'F5') wc.reload()
    else if (input.alt && input.key === 'ArrowLeft' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
    else if (input.alt && input.key === 'ArrowRight' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward()
    else done = false
    if (done) e.preventDefault()
  }

  /** Підписується на події сайту. Спрощена версія Browser.wire: одна сторінка, без вкладок. */
  private wire(wc: WebContents): void {
    // Не даємо WebRTC розкривати локальні IP-адреси (як у вкладках).
    wc.setWebRTCIPHandlingPolicy('default_public_interface_only')
    const update = (): void => this.push()
    wc.on('did-start-loading', () => {
      this.loading = true
      update()
    })
    wc.on('did-stop-loading', () => {
      this.loading = false
      update()
    })
    wc.on('page-title-updated', update)
    wc.on('did-navigate', () => {
      this.httpFallbackHost = undefined
      update()
    })
    wc.on('did-navigate-in-page', (_e, _url, isMainFrame) => {
      if (isMainFrame) update()
    })
    // Сторінка не відкрилася: та сама сторінка помилки, що й у вкладках.
    wc.on('did-fail-load', (_e, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return
      const httpsFailed = wasUpgraded(url) && ![-105, -106, -137].includes(code)
      this.httpFallbackHost = httpsFailed ? new URL(url).hostname : undefined
      void wc.executeJavaScript(errorPageScript({ code, description, url, httpsFailed })).catch(() => {})
      update()
    })
    wc.on('will-navigate', (e) => {
      const fallback = this.httpFallbackHost
      if (fallback && e.url.startsWith('http://') && new URL(e.url).hostname === fallback) allowHttp(fallback)
      if (isWebUrl(e.url)) return
      e.preventDefault()
      if (/^(mailto|tel):/i.test(e.url)) void shell.openExternal(e.url)
    })
    wc.setWindowOpenHandler(({ url, disposition }) => {
      // Спливні вікна входу (Google тощо) лишаються вікнами: їм потрібен window.opener.
      if (disposition === 'new-window' && isWebUrl(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: { width: 520, height: 720, autoHideMenuBar: true, backgroundColor: '#ffffff' },
        }
      }
      if (isWebUrl(url)) this.host.openLink(url)
      return { action: 'deny' }
    })
    wc.on('did-create-window', (child) => {
      child.webContents.setWindowOpenHandler(({ url }) => {
        if (isWebUrl(url)) this.host.openLink(url)
        return { action: 'deny' }
      })
    })
    wc.on('before-input-event', (e, input) => this.keys(e, input))
    wc.on('context-menu', (_e, params) => this.menu(wc, params))
    wc.on('render-process-gone', (_e, details) => {
      if (details.reason !== 'clean-exit') this.close()
    })
  }

  /** Коротке контекстне меню сайту: посилання, виділений текст, поля вводу. */
  private menu(wc: WebContents, p: ContextMenuParams): void {
    const items: MenuItemConstructorOptions[] = []
    if (p.linkURL && isWebUrl(p.linkURL)) {
      items.push(
        { label: tr('mini.openInSpace'), click: () => this.host.openLink(p.linkURL) },
        { label: tr('tab.copyLink'), click: () => clipboard.writeText(p.linkURL) },
        { type: 'separator' },
      )
    }
    if (p.isEditable) {
      items.push(
        { label: tr('edit.cut'), role: 'cut', enabled: p.editFlags.canCut },
        { label: tr('edit.copy'), role: 'copy', enabled: p.editFlags.canCopy },
        { label: tr('edit.paste'), role: 'paste', enabled: p.editFlags.canPaste },
        { label: tr('edit.selectAll'), role: 'selectAll' },
      )
    } else if (p.selectionText.trim()) {
      items.push({ label: tr('edit.copy'), role: 'copy' })
    } else {
      items.push(
        { label: tr('nav.back'), enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
        { label: tr('nav.reload'), click: () => wc.reload() },
        { type: 'separator' },
        { label: tr('mini.moveToSpace'), click: () => this.toSpace() },
      )
    }
    while (items.at(-1)?.type === 'separator') items.pop()
    Menu.buildFromTemplate(items).popup({ window: this.win })
  }
}
