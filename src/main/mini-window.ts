// Mini window (like Little Arc): an external link opens in a separate small window
// rather than a new tab. Take a look and close it, or move the page into a space with one click.
//
// A window without a system frame: a bar on top (the mini.html page with the address and buttons),
// the site in a WebContentsView below it. The site runs in a space's session, so it sees your logins.
// The window knows nothing about spaces, tabs or settings: Browser does all that via MiniHost.
import { join } from 'node:path'

import { BrowserWindow, Menu, WebContentsView, clipboard, screen, shell } from 'electron'
import type { ContextMenuParams, Input, MenuItemConstructorOptions, WebContents } from 'electron'

import type { Command, MiniState } from '../shared/types'
import { errorPageScript } from './errorpage'
import { allowHttp, wasUpgraded } from './https'
import { currentLang, tr } from './i18n'
import { isWebUrl, toUrl } from './url'

/** Height of the bar with the address and buttons. */
const BAR = 40
// Many desktop sites are designed for at least 1000–1024 px (DuckDuckGo results,
// for example, are 1000 wide): a narrower window would get horizontal scrolling.
const WIDTH = 1060
const HEIGHT = 720
/** The size the user resized a mini window to: the next ones open at the same size (until restart). */
let lastSize: { width: number; height: number } | null = null
/** Each next mini window is offset slightly so it doesn't land exactly on the previous one. */
const CASCADE = 28

export interface MiniHost {
  /** The space whose session the site is opened in (for the name and color on the "To space" button). */
  workspace(): { name: string; color: string }
  /** All spaces, for the "To which space" menu. */
  spaces(): { id: string; name: string }[]
  /** "To space": open the address as a tab in a space (by default, the window's space). */
  toSpace(url: string, wsId: string): void
  /** The site opens a link in a new tab: it goes to a space, not to a new mini window. */
  openLink(url: string): void
  closed(): void
}

export class MiniWindow {
  readonly win: BrowserWindow
  private readonly site: WebContentsView
  private loading = false
  private focusSeq = 0
  /** The host for which the error page offers "Continue over HTTP". */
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
      // Like the settings window: no frame and no titleBarOverlay; the bar draws the buttons.
      titleBarStyle: 'hidden',
      // macOS: the traffic lights are on the left of the bar (Mini.svelte leaves room for them).
      trafficLightPosition: { x: 14, y: 14 },
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    })
    this.win = win
    // No application menu: its shortcuts (Ctrl+W etc.) would act on the main window.
    // The mini window's own shortcuts are in keys().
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
        // The session's preloads in iframes too, as in tabs (browser.ts).
        nodeIntegrationInSubFrames: true,
        spellcheck: false,
        safeDialogs: true,
      },
    })
    this.site.setBackgroundColor('#ffffff')
    win.contentView.addChildView(this.site)
    this.place()
    win.on('resize', () => this.place())
    // Only resizing with the mouse (not maximizing) becomes the size for the next windows.
    win.on('resized', () => {
      if (win.isMaximized()) return
      const [w, h] = win.getSize()
      lastSize = { width: w, height: h }
    })
    this.wire(this.site.webContents)
    if (url) void this.site.webContents.loadURL(url).catch(() => {})

    win.once('ready-to-show', () => {
      win.show()
      // With an address — focus the site; an empty window — focus the address, to type right away.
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

  /** Commands from this window's bar. */
  handle(c: Command): void {
    const wc = this.site.webContents
    switch (c.type) {
      case 'miniReady':
        return this.push()
      case 'miniNavigate': {
        const url = typeof c.input === 'string' ? toUrl(c.input) : null
        if (url) {
          void wc.loadURL(url).catch(() => {})
          wc.focus()
        }
        return
      }
      case 'miniBack':
        if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack()
        return
      case 'miniReload':
        return wc.reload()
      case 'miniCopy':
        if (isWebUrl(this.url)) clipboard.writeText(this.url)
        return
      case 'miniToSpace':
        return this.toSpace()
      case 'miniSpaceMenu':
        return this.spaceMenu(Number(c.x), Number(c.y))
      case 'miniClose':
        return this.close()
    }
  }

  /** Sends the current state to the bar. */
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
   * The "To which space" menu. Another space is another session: the page will open there
   * with its cookies, i.e. possibly without your login.
   */
  private spaceMenu(x: number, y: number): void {
    const items: MenuItemConstructorOptions[] = this.host.spaces().map((w) => ({
      label: w.name.replace(/&/g, '&&'),
      type: 'radio',
      checked: w.id === this.wsId,
      click: () => this.toSpace(w.id),
    }))
    // x, y — the bottom-left corner of the ▾ button (relative to the bar); without them — below the bar.
    const ok = Number.isFinite(x) && Number.isFinite(y)
    Menu.buildFromTemplate(items).popup({ window: this.win, x: ok ? Math.round(x) : 0, y: ok ? Math.round(y) : BAR })
  }

  /** Mini window shortcuts (both on the bar and on the site). */
  private keys(e: Electron.Event, input: Input): void {
    if (input.type !== 'keyDown') return
    const wc = this.site.webContents
    // ⌘ on macOS, Ctrl elsewhere (on Windows meta is the Windows key).
    const ctrl = process.platform === 'darwin' ? input.meta : input.control
    const mac = process.platform === 'darwin'
    const key = input.key.toLowerCase()
    let done = true
    if (ctrl && key === 'w') this.close()
    else if (ctrl && key === 'o') this.toSpace()
    else if (ctrl && key === 'l') this.focusAddress()
    else if ((ctrl && key === 'r') || input.key === 'F5') wc.reload()
    else if (
      (mac ? ctrl && input.key === '[' : input.alt && input.key === 'ArrowLeft') &&
      wc.navigationHistory.canGoBack()
    )
      wc.navigationHistory.goBack()
    else if (
      (mac ? ctrl && input.key === ']' : input.alt && input.key === 'ArrowRight') &&
      wc.navigationHistory.canGoForward()
    )
      wc.navigationHistory.goForward()
    else done = false
    if (done) e.preventDefault()
  }

  /** Subscribes to the site's events. A simplified version of Browser.wire: one page, no tabs. */
  private wire(wc: WebContents): void {
    // Don't let WebRTC reveal local IP addresses (same as in tabs).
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
    // The page failed to open: the same error page as in tabs.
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
      // Sign-in popups (Google etc.) stay windows: they need window.opener.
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

  /** A short context menu for the site: links, selected text, input fields. */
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
        {
          label: tr('nav.back'),
          enabled: wc.navigationHistory.canGoBack(),
          click: () => wc.navigationHistory.goBack(),
        },
        { label: tr('nav.reload'), click: () => wc.reload() },
        { type: 'separator' },
        { label: tr('mini.moveToSpace'), click: () => this.toSpace() },
      )
    }
    while (items.at(-1)?.type === 'separator') items.pop()
    Menu.buildFromTemplate(items).popup({ window: this.win })
  }
}
