// Browser core: window, spaces, tabs (each tab is a separate WebContentsView).
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'

import {
  BrowserWindow,
  ClipboardItem,
  Menu,
  WebContentsView,
  app,
  clipboard,
  dialog,
  screen,
  session,
  shell,
  systemPreferences,
} from 'electron'
import type {
  BaseWindow,
  ContextMenuParams,
  MenuItem,
  MenuItemConstructorOptions,
  NativeImage,
  Rectangle,
  Session,
  WebContents,
} from 'electron'

import { type LangSetting, isLangSetting } from '../shared/i18n'
import { formatKeys } from '../shared/keys'
import { type SpaceIcon, isSpaceIcon } from '../shared/space-icons'
import {
  CAPTURE_KEYS,
  COLORS,
  DNS_PROVIDERS,
  GLASS_MAX,
  INTRO_SETTINGS_COMMANDS,
  MAX_COLORS,
  PERMISSION_KEYS,
  PROTECTIONS,
  PROTECTIONS_DEFAULT,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  SIDEBAR_SLIDE_MS,
  SIDEBAR_WIDTH,
  SITE_ACTIONS,
  TINT_DEFAULT,
  TINT_MAX,
  TINT_MIN,
  isHexColor,
} from '../shared/types'
import type {
  AddressMode,
  ArcImportState,
  ArchiveAfter,
  Command,
  DefaultBrowserStatus,
  DnsProvider,
  DownloadSettings,
  Folder,
  IntroState,
  PaletteAction,
  PaletteArchived,
  PaletteTab,
  PermissionKey,
  PermissionPrompt,
  PersistedState,
  Profile,
  Protection,
  Protections,
  SettingsSection,
  SettingsState,
  SiteAction,
  SitePermissions,
  Split,
  Tab,
  UiState,
  Workspace,
} from '../shared/types'
import { latestNotes, notesSince } from '../shared/whatsnew'
import { allowlistEntry, onBlocked, setAllowlist } from './adblock'
import { type ArcSpace, parseArc, summarize, toWorkspace } from './arc-import'
import { ARCHIVE_DEFAULT, Archive, dueTabs, isArchiveAfter } from './archive'
import { Capture, type ShotKind } from './capture'
import { defaultBrowserStatus, makeDefaultBrowser } from './default-browser'
import { applyDns } from './dns'
import { Downloads } from './downloads'
import { errorPageScript } from './errorpage'
import { Extensions } from './extensions'
import { fetchFavicon } from './favicon'
import { Finder } from './find'
import { contentsOf, folderTree, normalizeFolders, placePinned } from './folders'
import { BASE_BG, canGlass, canMica, setGlass } from './glass'
import { HTTPS_TIMEOUT_MS, allowHttp, failNextRequest, wasUpgraded } from './https'
import { currentLang, setLanguage, systemLang, tr } from './i18n'
import { IntroWindow } from './intro'
import { buildAppMenu } from './menus'
import { MiniWindow } from './mini-window'
import { Overlay } from './overlay'
import { Palette } from './palette'
import { decide, isAlwaysAllowed, keysFor, originOf as permissionOrigin } from './permissions'
import { harden } from './privacy'
import { setProtections } from './protection'
import { SettingsWindow } from './settings-window'
import { SPLIT_MAX, cleanSplits, dropBeside, paneRects, resizeSplit, splitOf, splitWith, unsplitTab } from './split'
import * as store from './store'
import { Updater } from './updater'
import { isTabUrl, isWebUrl, searchUrl, toUrl } from './url'

const IS_MAC = process.platform === 'darwin'
/** Padding around the page (the page "floats" on the space's background color, like in Arc). */
const GAP = 8
const RADIUS = 10
const CLOSED_LIMIT = 25
/** How often stale tabs are looked for (auto-archive, archive.ts). */
const ARCHIVE_SWEEP_MS = 60_000
/** How often to update the blocked counter in the UI. */
const BLOCKED_FLUSH_MS = 500
/** Limit of unique URLs per page (protection against sites that generate endless URLs). */
const BLOCKED_MAX = 9999

interface ViewRecord {
  view: WebContentsView
  /** The tab's page. Kept separately from view: once the view is destroyed, view.webContents is undefined. */
  wc: WebContents
  loading: boolean
  /**
   * Host for which the "site doesn't support HTTPS" page is currently shown. Only navigating to that
   * exact host over http:// (the "Continue over HTTP" button) allows HTTP for this host.
   */
  httpFallbackHost?: string
  /** Timer waiting for a response from the upgraded https URL (see HTTPS_TIMEOUT_MS). */
  httpsTimer?: NodeJS.Timeout
  /** URL on which the timer fired: its error is shown as "HTTPS is not responding". */
  httpsTimedOut?: string
}

const uid = (): string => randomUUID()
/**
 * Session partition of a space: its profile's (one session per profile: its own cookies, cache and
 * storage). The persist: prefix means "on disk"; without it Chromium keeps cookies, cache and site
 * storage in memory only (this is how the temporary space works). "ws-": from the time each space had
 * its own session; a profile made from such a space has its id, so its data stays where it was.
 */
const partitionFor = (ws: Workspace): string => (ws.temporary ? `ws-${ws.profileId}` : `persist:ws-${ws.profileId}`)

const TEMP_COLOR = '#8b8d98'
const FOLDER_NAME_MAX = 60
/** On Windows, "&" in a menu item marks a hotkey letter; we double it in foreign text. */
const menuLabel = (s: string): string => s.replace(/&/g, '&&')
const originOf = (url: string): string | null => {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}
const isStr = (v: unknown): v is string => typeof v === 'string'

/** The sidebar width within the limits (anything else: the default). */
function clampSidebar(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return SIDEBAR_WIDTH
  return Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, v)))
}

/** A number within limits; anything else: none. */
function clampNum(v: unknown, min: number, max: number): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined
}

type ThemeKey = 'colors' | 'tint' | 'glass' | 'grain' | 'mica' | 'frost'

/**
 * A space's look as saved: only valid colors, at most MAX_COLORS, the first one the space's color
 * (fewer than two colors is no gradient); tint, glass and grain within their limits; the flags only
 * when on. A value equal to the default isn't kept.
 */
function sanitizeTheme(w: Partial<Record<ThemeKey | 'color', unknown>>): Pick<Workspace, ThemeKey> {
  const out: Pick<Workspace, ThemeKey> = {}
  const color = isHexColor(w.color) ? w.color : COLORS[0].value
  if (Array.isArray(w.colors)) {
    const colors = w.colors.filter(isHexColor).slice(0, MAX_COLORS)
    if (colors.length > 1) out.colors = [color, ...colors.slice(1)]
  }
  const tint = clampNum(w.tint, TINT_MIN, TINT_MAX)
  if (tint !== undefined && tint !== TINT_DEFAULT) out.tint = tint
  const glass = clampNum(w.glass, 0, GLASS_MAX)
  if (glass) out.glass = glass
  const grain = clampNum(w.grain, 0, 1)
  if (grain) out.grain = grain
  if (w.mica === true) out.mica = true
  if (w.frost === true) out.frost = true
  return out
}

/** The system asks for less motion (Windows: "Animation effects" off; macOS: "Reduce motion"). */
const reducedMotion = (): boolean => systemPreferences.getAnimationSettings().prefersReducedMotion

/** The same easing as the UI's CSS (ease-out cubic), so the page and the sidebar move together. */
const easeOut = (p: number): number => 1 - (1 - p) ** 3

function defaultState(language: LangSetting = 'system'): PersistedState {
  setLanguage(language)
  const id = uid()
  const name = tr('ws.defaultName')
  return {
    version: 1,
    activeWorkspaceId: id,
    sidebarHidden: false,
    sidebarWidth: SIDEBAR_WIDTH,
    workspaces: [
      {
        id,
        name,
        color: COLORS[0].value,
        activeTabId: null,
        tabs: [],
        profileId: id,
        splits: [],
        folders: [],
        pinnedOrder: [],
      },
    ],
    profiles: [{ id, name, permissions: {} }],
    adblockAllowlist: [],
    dns: 'quad9',
    protection: { ...PROTECTIONS_DEFAULT },
    downloads: { ask: false, dir: null },
    archiveAfter: ARCHIVE_DEFAULT,
    welcomed: false,
    // A new profile has nothing to catch up on: its welcome shows what Nook is now.
    seenVersion: app.getVersion(),
    language,
  }
}

/** Site key for exceptions: host without www. */
const siteOf = (url: string): string | null => {
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.hostname.replace(/^www\./, '') : null
  } catch {
    return null
  }
}

/** Data read from disk: its shape is unknown, so every field is checked by hand below. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

/** Saved permissions from disk: only known keys, only 'allow'/'deny', only real origins. */
function sanitizePermissions(raw: Json): Record<string, SitePermissions> {
  const out: Record<string, SitePermissions> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [origin, perms] of Object.entries(raw)) {
    if (permissionOrigin(origin) !== origin || !perms || typeof perms !== 'object') continue
    const site: SitePermissions = {}
    for (const key of PERMISSION_KEYS) {
      const value = (perms as Json)[key]
      if (value === 'allow' || value === 'deny') site[key] = value
    }
    if (Object.keys(site).length) out[origin] = site
  }
  return out
}

/**
 * Profiles from disk, and every space's profileId pointing at one of them. A space without one (saved
 * before profiles, or pointing nowhere) gets a profile of its own with its id and the permissions it
 * kept itself: its session, `persist:ws-<its id>`, stays the same, and so do its cookies. Profiles no
 * space uses are dropped.
 */
function sanitizeProfiles(raw: Json, rawSpaces: Json[], workspaces: Workspace[]): Profile[] {
  const profiles: Profile[] = (Array.isArray(raw) ? raw : [])
    .filter((p: Json) => p && isStr(p.id) && !p.temporary)
    .map((p: Json) => ({
      id: p.id,
      name: isStr(p.name) && p.name.trim() ? p.name : tr('ws.fallbackName'),
      permissions: sanitizePermissions(p.permissions),
    }))
  for (const w of workspaces) {
    if (profiles.some((p) => p.id === w.profileId)) continue
    w.profileId = w.id
    if (profiles.some((p) => p.id === w.id)) continue
    const legacy = rawSpaces.find((rw) => rw?.id === w.id)?.permissions
    profiles.push({ id: w.id, name: w.name, permissions: sanitizePermissions(legacy) })
  }
  return profiles.filter((p) => workspaces.some((w) => w.profileId === p.id))
}

/** Tracking protections from disk: each one on unless it was turned off. */
function sanitizeProtections(raw: Json): Protections {
  const out = { ...PROTECTIONS_DEFAULT }
  for (const key of PROTECTIONS) if (raw && raw[key] === false) out[key] = false
  return out
}

/** Validates data from disk: corrupted or foreign fields are discarded. */
function sanitize(raw: Json): PersistedState {
  // The language first: default names below are in it.
  const language: LangSetting = isLangSetting(raw?.language) ? raw.language : 'system'
  setLanguage(language)
  if (!raw || !Array.isArray(raw.workspaces)) return defaultState(language)
  const workspaces: Workspace[] = raw.workspaces
    // Temporary spaces are never written to disk; if one somehow got there, discard it.
    .filter((w: Json) => w && isStr(w.id) && !w.temporary)
    .map((w: Json) => ({
      id: w.id,
      name: isStr(w.name) && w.name.trim() ? w.name : tr('ws.fallbackName'),
      color: isHexColor(w.color) ? w.color : COLORS[0].value,
      activeTabId: isStr(w.activeTabId) ? w.activeTabId : null,
      profileId: isStr(w.profileId) ? w.profileId : '',
      splits: [],
      folders: Array.isArray(w.folders)
        ? w.folders
            .filter((f: Json) => f && isStr(f.id) && isStr(f.name))
            .map((f: Json): Folder => ({
              id: f.id,
              name: f.name.slice(0, FOLDER_NAME_MAX),
              parentId: isStr(f.parentId) ? f.parentId : null,
              collapsed: !!f.collapsed,
            }))
        : [],
      pinnedOrder: Array.isArray(w.pinnedOrder) ? w.pinnedOrder.filter(isStr) : [],
      ...(isSpaceIcon(w.icon) ? { icon: w.icon } : {}),
      ...sanitizeTheme(w),
      tabs: Array.isArray(w.tabs)
        ? w.tabs
            .filter((t: Json) => t && isStr(t.id) && isStr(t.url))
            .map((t: Json): Tab => ({
              id: t.id,
              url: t.url,
              title: isStr(t.title) ? t.title : '',
              favicon: isStr(t.favicon) ? t.favicon : null,
              pinned: !!t.pinned,
              pinnedUrl: t.pinned ? (isStr(t.pinnedUrl) ? t.pinnedUrl : t.url) : undefined,
              folderId: t.pinned && isStr(t.folderId) ? t.folderId : undefined,
              lastSeen: Number.isFinite(t.lastSeen) ? t.lastSeen : undefined,
            }))
        : [],
    }))
  if (!workspaces.length) return defaultState(language)
  raw.workspaces.forEach((rw: Json) => {
    const w = workspaces.find((x) => x.id === rw?.id)
    if (!w) return
    w.splits = Array.isArray(rw.splits)
      ? rw.splits
          .filter((s: Json) => s && isStr(s.id) && Array.isArray(s.tabs) && s.tabs.every(isStr))
          .map((s: Json): Split => {
            const sizes = Array.isArray(s.sizes) ? s.sizes : []
            const valid = sizes.length === s.tabs.length && sizes.every((x: unknown) => typeof x === 'number' && x > 0)
            const sum = valid ? sizes.reduce((a: number, x: number) => a + x, 0) : 0
            return {
              id: s.id,
              tabs: s.tabs,
              sizes: valid ? sizes.map((x: number) => x / sum) : s.tabs.map(() => 1 / s.tabs.length),
            }
          })
      : []
  })
  const profiles = sanitizeProfiles(raw.profiles, raw.workspaces, workspaces)
  for (const w of workspaces) {
    if (!w.tabs.some((t) => t.id === w.activeTabId)) w.activeTabId = null
    cleanSplits(w)
    normalizeFolders(w)
  }
  const b = raw.window
  const validBounds = b && [b.x, b.y, b.width, b.height].every((n) => Number.isFinite(n))
  return {
    version: 1,
    activeWorkspaceId: workspaces.some((w) => w.id === raw.activeWorkspaceId)
      ? raw.activeWorkspaceId
      : workspaces[0].id,
    sidebarHidden: !!raw.sidebarHidden,
    sidebarWidth: clampSidebar(raw.sidebarWidth),
    workspaces,
    profiles,
    adblockAllowlist: Array.isArray(raw.adblockAllowlist) ? raw.adblockAllowlist.filter(isStr) : [],
    dns: DNS_PROVIDERS.includes(raw.dns) ? raw.dns : 'quad9',
    protection: sanitizeProtections(raw.protection),
    downloads: {
      ask: !!raw.downloads?.ask,
      dir: isStr(raw.downloads?.dir) && isAbsolute(raw.downloads.dir) ? raw.downloads.dir : null,
    },
    archiveAfter: isArchiveAfter(raw.archiveAfter) ? raw.archiveAfter : ARCHIVE_DEFAULT,
    // A profile from before the welcome screen has been in use already: no welcome for it.
    welcomed: raw.welcomed !== false,
    seenVersion: isStr(raw.seenVersion) ? raw.seenVersion : undefined,
    window: validBounds ? { x: b.x, y: b.y, width: b.width, height: b.height } : undefined,
    windowMaximized: !!raw.windowMaximized,
    language,
  }
}

export class Browser {
  private win: BrowserWindow | null = null
  private readonly state: PersistedState = sanitize(store.load())
  private readonly views = new Map<string, ViewRecord>()
  private readonly closed: { wsId: string; url: string }[] = []
  /** Auto-archived tabs (archive.ts). */
  private readonly archive = new Archive(() => this.pushSettings())
  private peek = false
  /** Where the page starts (x) the last time it was laid out without a slide; -1: not yet. */
  private sidebarX = -1
  /** The sidebar sliding in/out: the page moves from x to x, layout() is called every frame. */
  private slide: { from: number; to: number; start: number; timer: NodeJS.Timeout } | null = null
  /** A peeking sidebar waits for the cursor to really leave it (setPeek). */
  private peekWatch: NodeJS.Timeout | null = null
  /** macOS: Cmd+Q / the Dock's Quit, not the red button, which only hides the window. */
  private quitting = false
  private htmlFullscreen = false
  private broadcastQueued = false
  /** webContents.id → tabId: the blocker only knows the Chromium page id, not our tab. */
  private readonly tabByContents = new Map<number, string>()
  /** tabId → unique URLs blocked on the tab's current page. */
  private readonly blocked = new Map<string, Set<string>>()
  private blockedFlush: NodeJS.Timeout | undefined
  /**
   * Permission requests awaiting a response. Chromium waits until we call the callback;
   * an identical repeated request from a site adds its callback to the existing one.
   */
  private readonly prompts = new Map<
    string,
    { prompt: PermissionPrompt; profileId: string; callbacks: ((granted: boolean) => void)[] }
  >()
  private readonly permissionSessions = new WeakSet<Session>()
  /** Overlay above the page and the find bar in it (created together with the window). */
  private overlay: Overlay | null = null
  private finder: Finder | null = null
  private palette: Palette | null = null
  private capture: Capture | null = null
  /** The welcome / What's new window (intro.ts). */
  private readonly intro = new IntroWindow(
    () => this.win,
    (mode) => this.introClosed(mode),
    () => void this.refreshDefaultBrowser(),
  )
  /** The tab being dragged from the list while the drop zones are shown over the page. */
  private dropping: string | null = null
  private readonly settingsWin = new SettingsWindow(
    () => this.win,
    () => this.settingsState(),
    () => void this.refreshDefaultBrowser(),
  )
  /** Last answer to "is Nook the default browser" (the check is asynchronous). */
  private defaultBrowser: DefaultBrowserStatus = 'unavailable'
  /** Import from Arc: what the settings window shows, and the parsed file until the import. */
  private arc: { state: ArcImportState; spaces: ArcSpace[] } = { state: { status: 'idle' }, spaces: [] }
  /** Chrome extensions in persistent spaces. */
  private readonly extensions = new Extensions({
    createTab: (ses, url, active) => this.extensionTab(ses, url, active),
    selectTab: (wc) => {
      const tabId = this.tabByContents.get(wc.id)
      if (tabId) this.activateTab(tabId)
    },
    removeTab: (wc) => {
      const tabId = this.tabByContents.get(wc.id)
      if (tabId) this.closeTab(tabId)
    },
    confirmInstall: (request) => this.confirmExtensionInstall(request),
    changed: () => {
      this.changed(false)
      this.pushSettings()
    },
  })
  /** Last pane rectangles sent to the UI (see layout). */
  private panesKey = ''
  /** The tab that extensions know as active (see layout). */
  private extensionsActive: WebContents | null = null
  /** Open mini windows (external links, Ctrl+Alt+N). */
  private readonly minis = new Set<MiniWindow>()
  /** Downloads of all spaces (the list is kept in memory only). */
  private readonly downloads = new Downloads(
    () => this.changed(false),
    () => this.state.downloads,
  )

  /** Self-update: a card in the sidebar and the "General" section in settings. */
  private readonly updater = new Updater(() => {
    this.changed(false)
    this.pushSettings()
  })

  async start(): Promise<void> {
    this.updater.start()
    applyDns(this.state.dns)
    setAllowlist(this.state.adblockAllowlist)
    setProtections(this.state.protection)
    onBlocked((contentsId, url) => this.countBlocked(contentsId, url))
    this.createWindow()
    Menu.setApplicationMenu(buildAppMenu(this))
    // Extensions must be in the sessions before the first page, otherwise their scripts won't run on it.
    // Meanwhile the window (sidebar) is already being drawn.
    await Promise.all(
      this.state.workspaces
        .filter((w) => !w.temporary)
        .map((w) => {
          const ses = session.fromPartition(partitionFor(w))
          this.prepareSession(w, ses)
          return this.extensions.attach(ses)
        }),
    )
    const ws = this.activeWs()
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
    if (tab) this.ensureView(ws, tab)
    this.layout()
    // Tabs that went stale while Nook was closed go to the archive right away, the rest when their time comes.
    this.sweepArchive()
    setInterval(() => this.sweepArchive(), ARCHIVE_SWEEP_MS)
    if (!this.state.welcomed) this.showIntro('welcome')
  }

  /** The main window (and not a mini or settings window): menus.ts. */
  isMainWindow(w: BaseWindow): boolean {
    return w === this.win
  }

  focus(): void {
    if (!this.win) return
    if (!this.win.isVisible()) this.win.show()
    if (this.win.isMinimized()) this.win.restore()
    this.win.focus()
  }

  // ---------- Window ----------

  private createWindow(): void {
    const b = this.state.window
    const win = new BrowserWindow({
      x: b?.x,
      y: b?.y,
      width: b?.width ?? 1400,
      height: b?.height ?? 900,
      minWidth: 720,
      minHeight: 420,
      show: false,
      title: 'Nook',
      titleBarStyle: 'hidden',
      // macOS: the system "traffic lights" sit in the sidebar's top row (TitleBar.svelte leaves room for them).
      trafficLightPosition: { x: 16, y: 16 },
      backgroundColor: BASE_BG,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    })
    this.win = win
    this.overlay = new Overlay(win)
    this.finder = new Finder(this.overlay)
    this.palette = new Palette(this.overlay, () => this.focusPage())
    this.capture = new Capture(
      this.overlay,
      () => this.focusPage(),
      (image) => this.copyImage(image),
      (image, name) => this.saveImage(image, name),
    )
    if (this.state.windowMaximized) win.maximize()

    const ui = win.webContents
    ui.on('will-navigate', (e) => e.preventDefault())
    ui.setWindowOpenHandler(() => ({ action: 'deny' }))
    if (process.env.ELECTRON_RENDERER_URL) void ui.loadURL(process.env.ELECTRON_RENDERER_URL)
    else void ui.loadFile(join(__dirname, '../renderer/index.html'))

    win.once('ready-to-show', () => win.show())
    win.on('resize', () => this.layout())
    win.on('maximize', () => this.changed(false))
    win.on('unmaximize', () => this.changed(false))
    if (IS_MAC) app.on('before-quit', () => (this.quitting = true))
    win.on('close', (e) => {
      // macOS: closing the window only hides it, as in other Mac apps; the Dock icon brings it back
      // (index.ts, 'activate'). The app quits with Cmd+Q.
      if (IS_MAC && !this.quitting) {
        e.preventDefault()
        if (win.isFullScreen()) {
          win.once('leave-full-screen', () => win.hide())
          win.setFullScreen(false)
        } else win.hide()
        return
      }
      this.state.window = win.getNormalBounds()
      this.state.windowMaximized = win.isMaximized()
      store.saveNow(this.persisted())
      this.archive.flush()
    })
    win.on('closed', () => {
      this.win = null
      this.overlay = null
      this.finder = null
      this.palette = null
      this.capture = null
      this.views.clear()
      // Mini windows have nowhere to move pages to without the main window: close them too.
      for (const mini of [...this.minis]) mini.close()
    })
  }

  /** Rectangle occupied by the active tab's page. */
  private pageBounds(win: BrowserWindow): Rectangle {
    const [w, h] = win.getContentSize()
    if (this.htmlFullscreen) return { x: 0, y: 0, width: w, height: h }
    let x = this.sidebarTarget()
    let left = x
    const slide = this.slide
    if (slide) {
      // While sliding, the page keeps the width it has with the sidebar hidden (the wider one) and only
      // moves: the part past the window's right edge is cut off. Resizing a page every frame would
      // make it re-lay out its content 10 times in a row.
      const p = Math.min(1, (performance.now() - slide.start) / SIDEBAR_SLIDE_MS)
      x = Math.round(slide.from + (slide.to - slide.from) * easeOut(p))
      left = Math.min(slide.from, slide.to)
    }
    return { x, y: GAP, width: Math.max(0, w - left - GAP), height: Math.max(0, h - 2 * GAP) }
  }

  /** Where the page starts when the sidebar is where it should be (no slide). */
  private sidebarTarget(): number {
    return !this.state.sidebarHidden || this.peek ? this.state.sidebarWidth : GAP
  }

  /**
   * The sidebar is shown/hidden: the page slides along with it (the UI slides the sidebar itself
   * by CSS in the same time and easing).
   */
  private startSlide(to: number): void {
    const from = this.slide ? this.pageX() : this.sidebarX
    if (this.slide) clearInterval(this.slide.timer)
    this.slide = null
    if (from < 0 || from === to || this.htmlFullscreen || reducedMotion()) return
    const timer = setInterval(() => {
      if (this.slide && performance.now() - this.slide.start >= SIDEBAR_SLIDE_MS) {
        clearInterval(this.slide.timer)
        this.slide = null
      }
      this.layout()
    }, 1000 / 60)
    this.slide = { from, to, start: performance.now(), timer }
  }

  /** The page's current x (in the middle of a slide too). */
  private pageX(): number {
    return this.win && !this.win.isDestroyed() ? this.pageBounds(this.win).x : this.sidebarTarget()
  }

  /** Dragging the sidebar's edge: the page follows right away, without a slide. */
  private setSidebarWidth(width: number, done: boolean): void {
    const w = clampSidebar(width)
    if (w === this.state.sidebarWidth && !done) return
    this.state.sidebarWidth = w
    if (this.slide) clearInterval(this.slide.timer)
    this.slide = null
    this.sidebarX = this.sidebarTarget()
    this.layout()
    this.changed(done)
  }

  /**
   * What is visible in the page area: tabId → rectangle. A single active tab or, if it is
   * in a split view, all of its panes side by side (in site fullscreen mode, only the active one).
   */
  private visiblePanes(win: BrowserWindow): Map<string, Rectangle> {
    const ws = this.activeWs()
    const bounds = this.pageBounds(win)
    const panes = new Map<string, Rectangle>()
    const id = ws.activeTabId
    if (!id) return panes
    const split = this.htmlFullscreen ? undefined : splitOf(ws, id)
    if (!split) panes.set(id, bounds)
    else paneRects(bounds, split, GAP).forEach((rect, i) => panes.set(split.tabs[i], rect))
    return panes
  }

  /** Rectangle of the active tab (in a split view, its pane). */
  private activeBounds(win: BrowserWindow): Rectangle {
    const id = this.activeWs().activeTabId
    return (id && this.visiblePanes(win).get(id)) || this.pageBounds(win)
  }

  /** Places the active tab (or split view panes) to the right of the sidebar; hides the rest. */
  private layout(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    // macOS: the traffic lights live in the sidebar; without it they would sit on top of the page.
    if (IS_MAC) win.setWindowButtonVisibility(!this.state.sidebarHidden || this.peek)
    // The sidebar was shown or hidden (the button, a hotkey, peeking): the page slides to its new place.
    const target = this.sidebarTarget()
    if (target !== this.sidebarX) {
      this.startSlide(target)
      this.sidebarX = target
    }
    const ws = this.activeWs()
    cleanSplits(ws)
    const panes = this.visiblePanes(win)
    // Split view panes that haven't loaded yet are loaded now.
    for (const id of panes.keys()) {
      const tab = ws.tabs.find((t) => t.id === id)
      if (tab && !this.views.has(id)) this.ensureView(ws, tab)
    }
    for (const [id, rec] of this.views) {
      const rect = panes.get(id)
      rec.view.setVisible(!!rect)
      if (rect) {
        rec.view.setBounds(rect)
        rec.view.setBorderRadius(this.htmlFullscreen ? 0 : RADIUS)
      }
      if (id === ws.activeTabId) {
        // chrome.tabs.onActivated: extensions (buttons, popups) work with the active tab.
        if (this.extensionsActive !== rec.view.webContents) {
          this.extensionsActive = rec.view.webContents
          this.extensions.selectTab(rec.view.webContents)
        }
      }
    }
    // Find belongs to a specific page: another tab or fullscreen closes it.
    const finder = this.finder
    if (finder?.open) {
      if (this.htmlFullscreen || finder.contents !== this.activeContents()) finder.close(false)
      else finder.place(this.activeBounds(win))
    }
    if (this.palette?.open) {
      if (this.htmlFullscreen) this.palette.close(false)
      else this.palette.place(this.pageBounds(win))
    }
    const capture = this.capture
    if (capture?.open) {
      if (this.htmlFullscreen || (capture.contents && capture.contents !== this.activeContents())) capture.close()
      else capture.place(this.activeBounds(win))
    }
    if (this.dropping) this.overlay?.place(this.pageBounds(win))
    // The UI draws the active pane's frame between pages: when the layout changes (window size,
    // sidebar) it must receive the new rectangles. Only in a split view: a single page has no frame (and
    // while the sidebar slides, that would be a state broadcast every frame for nothing).
    const key = panes.size > 1 ? JSON.stringify([...panes]) : ''
    if (key !== this.panesKey) {
      this.panesKey = key
      this.changed(false)
    }
  }

  /** Focuses the active page, or the UI if there is no tab. */
  private focusPage(): void {
    const wc = this.activeContents()
    if (wc) wc.focus()
    else this.win?.webContents.focus()
  }

  /** Ctrl+Shift+2 (the site panel, the palette): screenshot mode over the active page (capture.ts). */
  startCapture(): void {
    const wc = this.activeContents()
    if (!this.win || !this.capture || !wc || this.htmlFullscreen) return
    this.finder?.close(false)
    this.palette?.close(false)
    this.capture.start(wc, this.activeBounds(this.win))
  }

  private async copyImage(image: NativeImage): Promise<void> {
    const png = new Blob([new Uint8Array(image.toPNG())], { type: 'image/png' })
    await clipboard.write([new ClipboardItem({ 'image/png': png })])
  }

  /** "Save" on a screenshot's card: where to is asked, starting in the downloads folder. */
  private async saveImage(image: NativeImage, name: string): Promise<boolean> {
    if (!this.win) return false
    const dir = this.state.downloads.dir ?? app.getPath('downloads')
    const { canceled, filePath } = await dialog.showSaveDialog(this.win, {
      defaultPath: join(existsSync(dir) ? dir : app.getPath('downloads'), name),
      filters: [{ name: 'PNG', extensions: ['png'] }],
    })
    if (canceled || !filePath) return false
    try {
      await writeFile(filePath, image.toPNG())
      return true
    } catch {
      return false
    }
  }

  /** The bar or a selection in screenshot mode. rect comes from the overlay page: checked here. */
  private takeCapture(kind: ShotKind, rect: unknown): void {
    if (!this.win || !this.capture?.contents) return
    const page = this.activeBounds(this.win)
    let area: Rectangle | undefined
    if (kind === 'area') {
      const r = rect as Partial<Rectangle> | undefined
      const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : NaN)
      const x = Math.max(0, n(r?.x))
      const y = Math.max(0, n(r?.y))
      const width = Math.min(page.width - x, n(r?.width))
      const height = Math.min(page.height - y, n(r?.height))
      if (!(width >= 1 && height >= 1)) return
      area = { x, y, width, height }
    }
    void this.capture.take(kind, page, area)
  }

  /** Ctrl+F: opens find on the active page. */
  openFind(): void {
    const wc = this.activeContents()
    if (!this.win || !this.finder || !wc || this.htmlFullscreen) return
    this.palette?.close(false)
    this.capture?.close()
    this.finder.start(wc, this.activeBounds(this.win))
  }

  /** Ctrl+K: opens the command palette (or closes it if already open). */
  togglePalette(): void {
    if (!this.win || !this.palette || this.htmlFullscreen) return
    if (this.palette.open) return this.palette.close()
    this.finder?.close(false)
    this.capture?.close()
    const tabs: PaletteTab[] = this.state.workspaces.flatMap((ws) =>
      ws.tabs.map((t) => ({
        id: t.id,
        title: t.title || (t.url === 'about:blank' ? tr('tabs.newTab') : t.url),
        url: t.url,
        favicon: t.favicon,
        wsName: ws.name,
        wsColor: ws.color,
        here: ws.id === this.state.activeWorkspaceId,
      })),
    )
    const archived: PaletteArchived[] = this.archive.list().map((a) => {
      const ws = this.state.workspaces.find((w) => w.id === a.wsId)
      return {
        id: a.id,
        title: a.title || a.url,
        url: a.url,
        favicon: a.favicon,
        wsName: ws?.name ?? '',
        wsColor: ws?.color ?? this.activeWs().color,
        archivedAt: a.archivedAt,
      }
    })
    const actions = this.paletteActions().map(({ id, label, hint, keywords }) => ({ id, label, hint, keywords }))
    this.palette.start(this.pageBounds(this.win), tabs, actions, archived)
  }

  private runPalette(kind: 'tab' | 'archived' | 'action' | 'open', id: string): void {
    if (!this.palette?.open) return
    // Close first (focus returns to the page), then execute: the action may move
    // focus itself (new tab, address bar).
    this.palette.close()
    if (kind === 'tab') this.activateTab(id)
    else if (kind === 'archived') this.restoreArchived(id)
    else if (kind === 'open') this.newTab(id)
    else
      this.paletteActions()
        .find((a) => a.id === id)
        ?.run()
  }

  /**
   * Palette actions. The list is rebuilt every time: it depends on whether there is an active tab,
   * which spaces exist, etc. The overlay page only gets ids and names; we execute here, by id.
   */
  private paletteActions(): (PaletteAction & { run: () => void })[] {
    const ws = this.activeWs()
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
    const actions: (PaletteAction & { run: () => void })[] = []
    // Hints are written the Windows way; on macOS they are shown as ⌘ etc. (shared/keys.ts).
    const add = (id: string, label: string, run: () => void, hint?: string, keywords?: string): void => {
      actions.push({ id, label, run, hint: hint && formatKeys(hint, IS_MAC), keywords })
    }
    if (tab) {
      add('close-tab', tr('palette.closeTab'), () => this.closeTab(tab.id), 'Ctrl+W')
      add('pin-tab', tab.pinned ? tr('palette.unpinTab') : tr('palette.pinTab'), () => this.togglePin(tab.id), 'Ctrl+D')
      add('reload', tr('palette.reload'), () => this.reload(false), 'Ctrl+R', tr('palette.reload.kw'))
      add('find', tr('palette.find'), () => this.openFind(), 'Ctrl+F', tr('palette.find.kw'))
      add(
        'screenshot',
        tr('palette.screenshot'),
        () => this.startCapture(),
        'Ctrl+Shift+2',
        tr('palette.screenshot.kw'),
      )
      add('copy-url', tr('palette.copyUrl'), () => clipboard.writeText(tab.url), undefined, tr('palette.copyUrl.kw'))
      add('zoom-reset', tr('palette.zoomReset'), () => this.zoom(0), 'Ctrl+0', tr('palette.zoomReset.kw'))
      add(
        'devtools',
        tr('palette.devtools'),
        () => this.devtools(),
        IS_MAC ? 'Ctrl+Alt+I' : 'F12',
        tr('palette.devtools.kw'),
      )
      const split = splitOf(ws, tab.id)
      if (!tab.pinned && (split?.tabs.length ?? 1) < SPLIT_MAX) {
        add('split-new', tr('palette.splitNew'), () => this.newTabBeside(ws, tab), undefined, tr('palette.split.kw'))
      }
      if (split) {
        add(
          'split-remove',
          tr('palette.splitRemove'),
          () => {
            unsplitTab(ws, tab.id)
            this.layout()
            this.changed()
          },
          undefined,
          tr('palette.split.kw'),
        )
        add(
          'split-dissolve',
          tr('palette.splitDissolve'),
          () => this.dissolveSplit(ws, split.id),
          undefined,
          tr('palette.split.kw'),
        )
      }
    }
    add('reopen-tab', tr('palette.reopenTab'), () => this.reopenClosed(), 'Ctrl+Shift+T')
    if (ws.tabs.some((t) => !t.pinned))
      add('clear-tabs', tr('palette.clearTabs'), () => this.clearTabs(), undefined, tr('palette.clearTabs.kw'))
    add(
      'toggle-sidebar',
      this.state.sidebarHidden ? tr('palette.showSidebar') : tr('palette.hideSidebar'),
      () => this.toggleSidebar(),
      'Ctrl+S',
      tr('palette.sidebar.kw'),
    )
    add('settings', tr('palette.settings'), () => this.openSettings(), 'Ctrl+,', tr('palette.settings.kw'))
    add('whats-new', tr('palette.whatsNew'), () => this.showIntro('whatsnew'), undefined, tr('palette.whatsNew.kw'))
    add(
      'settings-privacy',
      tr('palette.settingsPrivacy'),
      () => this.openSettings('privacy'),
      undefined,
      tr('palette.settingsPrivacy.kw'),
    )
    add(
      'settings-general',
      tr('palette.settingsGeneral'),
      () => this.openSettings('general'),
      undefined,
      tr('palette.settingsGeneral.kw'),
    )
    add(
      'settings-extensions',
      tr('palette.settingsExtensions'),
      () => this.openSettings('extensions'),
      undefined,
      tr('palette.settingsExtensions.kw'),
    )
    add(
      'settings-downloads',
      tr('palette.settingsDownloads'),
      () => this.openSettings('downloads'),
      undefined,
      tr('palette.settingsDownloads.kw'),
    )
    add('mini', tr('palette.mini'), () => this.openMini(), 'Ctrl+Alt+N', tr('palette.mini.kw'))
    add('new-folder', tr('palette.newFolder'), () => this.newFolder(ws, null), undefined, tr('palette.newFolder.kw'))
    add('new-workspace', tr('palette.newSpace'), () => this.addWorkspace(), undefined, tr('palette.space.kw'))
    add(
      'temp-workspace',
      tr('palette.tempSpace'),
      () => this.addTempWorkspace(),
      'Ctrl+Shift+N',
      tr('palette.tempSpace.kw'),
    )
    this.state.workspaces.forEach((w, i) => {
      if (w.id === ws.id) return
      add(
        `ws:${w.id}`,
        tr('palette.goToSpace', { name: w.name }),
        () => this.switchWorkspace(w.id),
        i < 9 ? `Ctrl+${i + 1}` : undefined,
        tr('palette.space.kw'),
      )
    })
    return actions
  }

  /** F3 / Ctrl+G: next (1) or previous (-1) match. */
  findStep(dir: 1 | -1): void {
    if (this.finder?.open) this.finder.step(dir)
    else this.openFind()
  }

  // ---------- State and communication with the UI ----------

  private activeWs(): Workspace {
    return this.state.workspaces.find((w) => w.id === this.state.activeWorkspaceId) ?? this.state.workspaces[0]
  }

  private find(tabId: string): { ws: Workspace; tab: Tab } | null {
    for (const ws of this.state.workspaces) {
      const tab = ws.tabs.find((t) => t.id === tabId)
      if (tab) return { ws, tab }
    }
    return null
  }

  private activeContents(): WebContents | null {
    const id = this.activeWs().activeTabId
    return (id && this.views.get(id)?.view.webContents) || null
  }

  /** State for disk: without temporary spaces (and without referring to them as active). */
  private persisted(): PersistedState {
    const workspaces = this.state.workspaces.filter((w) => !w.temporary)
    const active = workspaces.some((w) => w.id === this.state.activeWorkspaceId)
      ? this.state.activeWorkspaceId
      : workspaces[0].id
    const profiles = this.state.profiles.filter((p) => !p.temporary)
    return { ...this.state, workspaces, profiles, activeWorkspaceId: active }
  }

  /** Marks changes: saves the state (if needed) and sends it to the UI. */
  private changed(persist = true): void {
    for (const ws of this.state.workspaces) {
      cleanSplits(ws)
      normalizeFolders(ws)
    }
    if (persist) store.save(this.persisted())
    if (this.broadcastQueued) return
    this.broadcastQueued = true
    setImmediate(() => {
      this.broadcastQueued = false
      this.sendState()
    })
  }

  private sendState(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    const wc = this.activeContents()
    const ws = this.activeWs()
    const activeTab = ws.tabs.find((t) => t.id === ws.activeTabId)
    setGlass(win, ws.glass ? (ws.mica ? 'mica' : 'acrylic') : null)
    const s: UiState = {
      activeWorkspaceId: this.state.activeWorkspaceId,
      sidebarHidden: this.state.sidebarHidden,
      sidebarWidth: this.state.sidebarWidth,
      reducedMotion: reducedMotion(),
      canGlass,
      canMica,
      peek: this.peek,
      workspaces: this.state.workspaces,
      prompts: [...this.prompts.values()].map((p) => p.prompt),
      downloads: this.downloads.list(),
      lang: currentLang(),
      update: this.updater.card(),
      whatsNew: notesSince(this.state.seenVersion, app.getVersion()).length ? app.getVersion() : null,
      extensionsPartition: !ws.temporary && this.extensions.list().length ? partitionFor(ws) : null,
      runtime: {
        loading: [...this.views].filter(([, r]) => r.loading).map(([id]) => id),
        loaded: [...this.views.keys()],
        canGoBack: !!wc && wc.navigationHistory.canGoBack(),
        canGoForward: !!wc && wc.navigationHistory.canGoForward(),
        maximized: win.isMaximized(),
        blocked: Object.fromEntries([...this.blocked].map(([id, urls]) => [id, urls.size])),
        adblockOff: !!activeTab && allowlistEntry(activeTab.url) !== null,
        site: (() => {
          const origin = permissionOrigin(activeTab?.url)
          return origin ? { origin, permissions: this.profileOf(ws).permissions[origin] ?? {} } : null
        })(),
        panes: (() => {
          const panes = this.visiblePanes(win)
          return panes.size > 1 ? [...panes].map(([tabId, r]) => ({ tabId, ...r })) : []
        })(),
      },
    }
    win.webContents.send('state', s)
  }

  /** Handles UI commands. Accepts them only from our window and the overlay. */
  handle(sender: WebContents, msg: unknown): void {
    if (!this.win || !msg || typeof msg !== 'object') return
    const c = msg as Command
    // The overlay may only control find and the palette.
    if (this.intro.isSender(sender)) {
      if (c.type === 'introDone') this.intro.close()
      // The welcome's steps: the same settings as the settings window, a few of them.
      else if ((INTRO_SETTINGS_COMMANDS as readonly string[]).includes(c.type)) this.handleSettings(c)
      return
    }
    if (this.overlay?.isSender(sender)) {
      if (c.type === 'find' && isStr(c.text))
        this.finder?.search(c.text, c.dir === 1 || c.dir === -1 ? c.dir : undefined)
      else if (c.type === 'findClose') this.finder?.close()
      else if (c.type === 'paletteRun' && isStr(c.id) && ['tab', 'archived', 'action', 'open'].includes(c.kind))
        this.runPalette(c.kind, c.id)
      else if (c.type === 'paletteClose') this.palette?.close()
      else if (c.type === 'capture' && ['visible', 'full', 'area'].includes(c.kind)) this.takeCapture(c.kind, c.rect)
      else if (c.type === 'captureCancel') this.capture?.close(true)
      else if (c.type === 'captureScroll' && [c.x, c.y, c.dx, c.dy].every((v) => Number.isFinite(v)))
        this.capture?.scroll(c.x, c.y, c.dx, c.dy)
      else if (c.type === 'captureKey' && (CAPTURE_KEYS as readonly unknown[]).includes(c.key)) this.capture?.key(c.key)
      else if (c.type === 'shotSave') void this.capture?.saveShot()
      else if (c.type === 'shotClose') this.capture?.close()
      else if (c.type === 'dropTab' && isStr(c.tabId) && isStr(c.targetId) && (c.side === 'left' || c.side === 'right'))
        this.dropTab(c.tabId, c.targetId, c.side)
      return
    }
    if (this.settingsWin.isSender(sender)) return this.handleSettings(c)
    // The mini window's bar controls only its own window.
    for (const mini of this.minis) if (mini.isSender(sender)) return mini.handle(c)
    if (sender !== this.win.webContents) return
    switch (c.type) {
      case 'ready':
        return this.sendState()
      case 'navigate':
        if (isStr(c.input)) this.navigate(c.input)
        return
      case 'newTab':
        if (isStr(c.input)) this.newTab(c.input)
        return
      case 'activateTab':
        if (isStr(c.tabId)) this.activateTab(c.tabId)
        return
      case 'closeTab':
        if (isStr(c.tabId)) this.closeTab(c.tabId)
        return
      case 'clearTabs':
        return this.clearTabs()
      case 'moveTab':
        if (isStr(c.tabId) && typeof c.pinned === 'boolean' && Number.isInteger(c.index)) {
          this.moveTab(c.tabId, c.pinned, c.index)
        }
        return
      case 'tabMenu':
        if (isStr(c.tabId)) this.tabMenu(c.tabId)
        return
      case 'tabDrag':
        if (isStr(c.tabId)) this.startTabDrag(c.tabId)
        else this.endTabDrag()
        return
      case 'folderNew':
        if (c.parentId === null || isStr(c.parentId))
          this.newFolder(this.activeWs(), c.parentId, isStr(c.tabId) ? c.tabId : undefined)
        return
      case 'folderRename':
        if (isStr(c.id) && isStr(c.name)) this.renameFolder(c.id, c.name)
        return
      case 'folderToggle':
        if (isStr(c.id)) this.toggleFolder(c.id)
        return
      case 'folderMenu':
        if (isStr(c.id)) this.folderMenu(c.id)
        return
      case 'pinnedMove':
        if (isStr(c.id) && (c.parentId === null || isStr(c.parentId)) && (c.beforeId === null || isStr(c.beforeId)))
          this.pinnedMove(c.id, c.parentId, c.beforeId)
        return
      case 'pinnedMenu':
        return this.popup([{ label: tr('folder.new'), click: () => this.newFolder(this.activeWs(), null) }])
      case 'splitTab':
        if (isStr(c.tabId)) this.splitTab(c.tabId)
        return
      case 'resizeSplit': {
        const split = isStr(c.splitId) ? this.activeWs().splits.find((s) => s.id === c.splitId) : undefined
        if (split && resizeSplit(split, c.sizes)) {
          this.layout()
          this.changed()
        }
        return
      }
      case 'back':
        return this.back()
      case 'forward':
        return this.forward()
      case 'reload':
        return this.reload(false)
      case 'switchWorkspace':
        if (isStr(c.id)) this.switchWorkspace(c.id)
        return
      case 'addWorkspace':
        return c.temporary ? this.addTempWorkspace() : this.addWorkspace()
      case 'renameWorkspace':
        if (isStr(c.id) && isStr(c.name)) this.renameWorkspace(c.id, c.name)
        return
      case 'setWorkspaceIcon':
        if (isStr(c.id) && (c.icon === null || isSpaceIcon(c.icon))) this.setWorkspaceIcon(c.id, c.icon)
        return
      case 'setWorkspaceTheme':
        if (isStr(c.id) && Array.isArray(c.colors)) this.setWorkspaceTheme(c.id, c)
        return
      case 'workspaceMenu':
        if (isStr(c.id)) this.workspaceMenu(c.id)
        return
      case 'setPermission':
        if (PERMISSION_KEYS.includes(c.key) && (c.value === 'allow' || c.value === 'deny' || c.value === null))
          this.setPermission(c.key, c.value)
        return
      case 'siteAction':
        if ((SITE_ACTIONS as readonly unknown[]).includes(c.action)) this.siteAction(c.action)
        return
      case 'download':
        if (isStr(c.id) && ['open', 'show', 'cancel'].includes(c.action)) this.downloads.run(c.id, c.action)
        return
      case 'downloadsClear':
        return this.downloads.clear()
      case 'updateInstall':
        return this.updater.install()
      case 'updateDismiss':
        return this.updater.dismiss()
      case 'whatsNewOpen':
        return this.showIntro('whatsnew')
      case 'whatsNewDismiss':
        return this.markNotesSeen()
      case 'openSettings':
        return this.openSettings(
          ['general', 'privacy', 'downloads', 'extensions'].includes(c.section ?? '') ? c.section : undefined,
        )
      case 'permissionDecision':
        if (isStr(c.id) && typeof c.allow === 'boolean') this.resolvePrompt(c.id, c.allow, !!c.remember)
        return
      case 'toggleSidebar':
        return this.toggleSidebar()
      case 'peek':
        return this.setPeek(!!c.on)
      case 'sidebarWidth':
        if (typeof c.width === 'number') this.setSidebarWidth(c.width, !!c.done)
        return
      case 'window':
        if (c.action === 'minimize') this.win.minimize()
        else if (c.action === 'maximize') {
          if (this.win.isMaximized()) this.win.unmaximize()
          else this.win.maximize()
        } else if (c.action === 'close') this.win.close()
        return
    }
  }

  // ---------- Tabs ----------

  /** Creates the tab's view if it doesn't exist yet (tabs are loaded lazily). */
  private ensureView(ws: Workspace, tab: Tab): WebContentsView {
    const existing = this.views.get(tab.id)
    if (existing) return existing.view
    const partition = partitionFor(ws)
    const ses = session.fromPartition(partition)
    this.prepareSession(ws, ses)
    const view = new WebContentsView({
      webPreferences: {
        partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        // Not Node in frames (sandbox, no nodeIntegration): the session's preloads also run in iframes, so
        // tracking protection (preload/protect.ts) and cosmetic filters reach other sites' frames too.
        nodeIntegrationInSubFrames: true,
        spellcheck: false,
        safeDialogs: true,
      },
    })
    view.setBackgroundColor('#ffffff')
    view.setBorderRadius(RADIUS)
    view.setVisible(false)
    this.views.set(tab.id, { view, wc: view.webContents, loading: false })
    this.tabByContents.set(view.webContents.id, tab.id)
    this.win?.contentView.addChildView(view)
    // Don't let WebRTC expose local IP addresses.
    view.webContents.setWebRTCIPHandlingPolicy('default_public_interface_only')
    this.wire(tab.id, view.webContents)
    if (this.win) this.extensions.addTab(view.webContents, this.win)
    view.webContents.loadURL(tab.url || 'about:blank').catch(() => {})
    return view
  }

  private destroyView(tabId: string): void {
    const rec = this.views.get(tabId)
    if (!rec) return
    const { wc } = rec
    this.views.delete(tabId)
    this.tabByContents.delete(wc.id)
    this.blocked.delete(tabId)
    this.cancelPrompts(tabId)
    clearTimeout(rec.httpsTimer)
    this.extensions.removeTab(wc)
    if (this.extensionsActive === wc) this.extensionsActive = null
    this.win?.contentView.removeChildView(rec.view)
    if (!wc.isDestroyed()) wc.close()
  }

  /** Subscribes to page events. */
  private wire(tabId: string, wc: WebContents): void {
    const update = (fn: (tab: Tab) => void): void => {
      const hit = this.find(tabId)
      if (!hit) return
      fn(hit.tab)
      this.changed()
    }
    const setLoading = (loading: boolean): void => {
      const rec = this.views.get(tabId)
      if (!rec) return
      rec.loading = loading
      this.changed(false)
    }
    const openFromPage = (url: string, activate: boolean): void => {
      const hit = this.find(tabId)
      if (hit && isTabUrl(url)) this.openTab(hit.ws, url, { activate, after: tabId })
    }

    // Timeout for upgraded HTTPS. The timer runs from the start of navigation (or redirect)
    // to an https URL we upgraded ourselves until the server responds (did-navigate) or an error.
    const stopHttpsTimer = (): void => {
      const rec = this.views.get(tabId)
      if (rec) clearTimeout(rec.httpsTimer)
    }
    const watchHttps = (url: string): void => {
      const rec = this.views.get(tabId)
      if (!rec) return
      clearTimeout(rec.httpsTimer)
      // The reload after a timeout isn't tracked: its request will be aborted immediately.
      if (!wasUpgraded(url) || rec.httpsTimedOut === url) return
      rec.httpsTimer = setTimeout(() => {
        rec.httpsTimedOut = url
        failNextRequest(url)
        wc.stop() // triggers did-fail-load with -3, which we ignore
        void wc.loadURL(url).catch(() => {}) // the request is aborted → error page for url
      }, HTTPS_TIMEOUT_MS)
    }
    wc.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) watchHttps(details.url)
    })
    wc.on('did-redirect-navigation', (details) => {
      if (details.isMainFrame) watchHttps(details.url)
    })

    wc.on('did-start-loading', () => setLoading(true))
    wc.on('did-stop-loading', () => setLoading(false))
    wc.on('page-title-updated', (_e, title) =>
      update((t) => {
        t.title = title
      }),
    )
    wc.on('did-navigate', (_e, url) =>
      update((t) => {
        stopHttpsTimer()
        // A new page (not an anchor navigation): the blocked counter starts from zero,
        // and the old page's permission requests are no longer needed by anyone.
        this.blocked.delete(tabId)
        this.cancelPrompts(tabId)
        const rec = this.views.get(tabId)
        if (rec) rec.httpFallbackHost = undefined
        if (originOf(t.url) !== originOf(url)) t.favicon = null
        t.url = url
      }),
    )
    // The page failed to open. Electron would show a blank, so we insert our own error
    // page. -3 (ERR_ABORTED) is not an error: the user navigated away or it's a file download.
    wc.on('did-fail-load', (_e, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return
      stopHttpsTimer()
      const rec = this.views.get(tabId)
      // A request we aborted ourselves after the timeout: show it as a timeout, not -20.
      if (rec?.httpsTimedOut === url) {
        rec.httpsTimedOut = undefined
        code = -118
        description = 'ERR_CONNECTION_TIMED_OUT'
      }
      // The domain doesn't exist (-105, -137) or there's no network (-106): HTTP won't open either.
      const httpsFailed = wasUpgraded(url) && ![-105, -106, -137].includes(code)
      if (rec) rec.httpFallbackHost = httpsFailed ? new URL(url).hostname : undefined
      // did-navigate doesn't fire on error, so the tab's URL is updated here.
      update((t) => {
        t.url = url
      })
      void wc.executeJavaScript(errorPageScript({ code, description, url, httpsFailed })).catch(() => {})
    })
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (isMainFrame)
        update((t) => {
          t.url = url
        })
    })
    wc.on('page-favicon-updated', (_e, favicons) => {
      void fetchFavicon(wc.session, favicons[0]).then((icon) => {
        if (icon)
          update((t) => {
            t.favicon = icon
          })
      })
    })
    wc.on('will-navigate', (e) => {
      // "Continue over HTTP" on the error page: allow HTTP for exactly this host.
      const fallback = this.views.get(tabId)?.httpFallbackHost
      if (fallback && e.url.startsWith('http://') && originOf(e.url) === `http://${fallback}`) {
        allowHttp(fallback)
      }
      if (isTabUrl(e.url)) return
      e.preventDefault()
      if (/^(mailto|tel):/i.test(e.url)) void shell.openExternal(e.url)
    })
    wc.setWindowOpenHandler(({ url, disposition }) => {
      // Real popups (Google sign-in, etc.) stay as windows: they need window.opener.
      if (disposition === 'new-window' && isWebUrl(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: { width: 520, height: 720, autoHideMenuBar: true, backgroundColor: '#ffffff' },
        }
      }
      openFromPage(url, disposition !== 'background-tab')
      return { action: 'deny' }
    })
    wc.on('did-create-window', (child) => {
      child.webContents.setWindowOpenHandler(({ url }) => {
        openFromPage(url, true)
        return { action: 'deny' }
      })
    })
    wc.on('context-menu', (_e, params) => this.pageMenu(tabId, wc, params))
    // A click in a split view pane makes it active: the address bar, "Back" and find apply to it.
    wc.on('focus', () => {
      const hit = this.find(tabId)
      if (!hit || hit.ws.id !== this.state.activeWorkspaceId || hit.ws.activeTabId === tabId) return
      if (!splitOf(hit.ws, hit.ws.activeTabId)?.tabs.includes(tabId)) return
      hit.ws.activeTabId = tabId
      this.layout()
      this.changed()
    })
    wc.on('before-input-event', (e, input) => {
      if (input.type === 'keyDown' && input.key === 'F5') {
        e.preventDefault()
        wc.reload()
      }
    })
    wc.on('enter-html-full-screen', () => {
      this.htmlFullscreen = true
      this.win?.setFullScreen(true)
      this.layout()
    })
    wc.on('leave-html-full-screen', () => {
      this.htmlFullscreen = false
      this.win?.setFullScreen(false)
      this.layout()
    })
    // The page closed itself (window.close(), e.g. after a passkey sign-in): close the
    // tab. If we destroyed the view ourselves, the entry is already gone and nothing happens.
    wc.once('destroyed', () => {
      if (this.views.get(tabId)?.wc !== wc) return
      this.closeTab(tabId)
    })
    wc.on('render-process-gone', (_e, details) => {
      if (details.reason === 'clean-exit') return
      // The tab becomes unloaded; clicking it will load it again.
      this.destroyView(tabId)
      this.layout()
      this.changed(false)
    })
  }

  /** Where to insert a new tab: right after the source tab or at the top of the list, like in Arc. */
  private insertIndex(ws: Workspace, after?: string): number {
    if (after) {
      const i = ws.tabs.findIndex((t) => t.id === after)
      if (i >= 0 && !ws.tabs[i].pinned) return i + 1
    }
    const first = ws.tabs.findIndex((t) => !t.pinned)
    return first < 0 ? ws.tabs.length : first
  }

  openTab(ws: Workspace, url: string, opts: { activate?: boolean; after?: string } = {}): Tab {
    const tab: Tab = { id: uid(), url, title: '', favicon: null, pinned: false }
    ws.tabs.splice(this.insertIndex(ws, opts.after), 0, tab)
    if (opts.activate !== false) {
      this.activateTab(tab.id)
    } else if (ws.id === this.state.activeWorkspaceId) {
      this.ensureView(ws, tab)
      this.layout()
    }
    this.changed()
    return tab
  }

  activateTab(tabId: string): void {
    const hit = this.find(tabId)
    if (!hit) return
    // The tab that stops being active was seen until now; the new one from now.
    const now = Date.now()
    const prev = hit.ws.tabs.find((t) => t.id === hit.ws.activeTabId)
    if (prev) prev.lastSeen = now
    hit.tab.lastSeen = now
    this.state.activeWorkspaceId = hit.ws.id
    hit.ws.activeTabId = tabId
    const view = this.ensureView(hit.ws, hit.tab)
    this.layout()
    view.webContents.focus()
    this.changed()
  }

  /**
   * Removes the tab's view (unless keepView: the tab moves to another space of the same profile and
   * takes its live page along), deletes the tab if needed and picks a new active one.
   */
  private detach(ws: Workspace, tab: Tab, remove: boolean, keepView = false): void {
    const idx = ws.tabs.indexOf(tab)
    // A split view pane was closed: the neighboring pane becomes active, not just the next tab.
    const sibling = splitOf(ws, tab.id)?.tabs.find((id) => id !== tab.id)
    if (!keepView) this.destroyView(tab.id)
    if (remove) ws.tabs.splice(idx, 1)
    if (ws.activeTabId !== tab.id) return
    // The next active tab is an open one: a regular tab or a loaded pinned one, the nearest after the
    // closed tab (or before it). Unloaded pinned tabs are "closed": none open — the empty space screen
    // instead of loading a pinned tab again.
    const rest = ws.tabs.filter((t) => t !== tab)
    const open = (t: Tab): boolean => !t.pinned || this.views.has(t.id)
    const at = Math.min(idx, rest.length)
    const next =
      rest.find((t) => t.id === sibling) ?? rest.slice(at).find(open) ?? rest.slice(0, at).reverse().find(open) ?? null
    ws.activeTabId = next?.id ?? null
    if (next && ws.id === this.state.activeWorkspaceId) this.ensureView(ws, next).webContents.focus()
  }

  /** Closes a regular tab; a pinned tab is only unloaded and returned to its URL. */
  closeTab(tabId: string): void {
    const hit = this.find(tabId)
    if (!hit) return
    const { ws, tab } = hit
    if (tab.pinned) {
      tab.url = tab.pinnedUrl ?? tab.url
      this.detach(ws, tab, false)
    } else {
      this.rememberClosed(ws, tab)
      this.detach(ws, tab, true)
    }
    this.layout()
    this.changed()
  }

  closeActiveTab(): void {
    const id = this.activeWs().activeTabId
    if (id) this.closeTab(id)
  }

  private rememberClosed(ws: Workspace, tab: Tab): void {
    this.closed.push({ wsId: ws.id, url: tab.url })
    if (this.closed.length > CLOSED_LIMIT) this.closed.shift()
  }

  /** Closes all unpinned tabs of the active space (the "Clear" button). */
  private clearTabs(): void {
    const ws = this.activeWs()
    for (const tab of ws.tabs.filter((t) => !t.pinned)) {
      this.rememberClosed(ws, tab)
      this.destroyView(tab.id)
    }
    ws.tabs = ws.tabs.filter((t) => t.pinned)
    if (!ws.tabs.some((t) => t.id === ws.activeTabId)) ws.activeTabId = null
    this.layout()
    this.changed()
  }

  /**
   * Tabs of a space that aren't archived now, however old: its active tab (it is what the space shows),
   * tabs in split views, tabs playing sound.
   */
  private keptTabs(ws: Workspace): Set<string> {
    const kept = new Set<string>(ws.splits.flatMap((s) => s.tabs))
    if (ws.activeTabId) kept.add(ws.activeTabId)
    for (const t of ws.tabs) if (this.views.get(t.id)?.wc.isCurrentlyAudible()) kept.add(t.id)
    return kept
  }

  /** Auto-archive (archive.ts): stale unpinned tabs are closed and go to the archive. */
  private sweepArchive(): void {
    const now = Date.now()
    let archived = false
    for (const ws of this.state.workspaces) {
      const kept = this.keptTabs(ws)
      // Kept tabs count as seen now; a tab without a time (new, imported) starts counting now.
      for (const t of ws.tabs) if (kept.has(t.id) || t.lastSeen === undefined) t.lastSeen = now
      const due = dueTabs(ws, this.state.archiveAfter, now, (t) => kept.has(t.id))
      for (const tab of due) {
        this.archive.add(ws.id, tab, now)
        this.destroyView(tab.id)
      }
      if (due.length) {
        ws.tabs = ws.tabs.filter((t) => !due.includes(t))
        archived = true
      }
    }
    if (archived) {
      this.layout()
      this.changed()
    }
  }

  /** Brings an archived tab back, active: into its space, or the active one if that space is gone. */
  private restoreArchived(id: string): void {
    const item = this.archive.take(id)
    if (!item) return
    const ws = this.state.workspaces.find((w) => w.id === item.wsId) ?? this.activeWs()
    const tab = this.openTab(ws, item.url)
    // Its title and icon right away, until the page sends its own.
    tab.title = item.title
    tab.favicon = item.favicon
    this.changed()
  }

  reopenClosed(): void {
    const c = this.closed.pop()
    if (!c) return
    const ws = this.state.workspaces.find((w) => w.id === c.wsId) ?? this.activeWs()
    this.openTab(ws, c.url)
  }

  /** Moves a tab to position index within the pinned or regular group. */
  private moveTab(tabId: string, pinned: boolean, index: number): void {
    const hit = this.find(tabId)
    if (!hit) return
    const { ws, tab } = hit
    ws.tabs.splice(ws.tabs.indexOf(tab), 1)
    if (tab.pinned !== pinned) {
      tab.pinned = pinned
      tab.pinnedUrl = pinned ? tab.url : undefined
    }
    const group = ws.tabs.filter((t) => t.pinned === pinned)
    let at: number
    if (index < group.length) at = ws.tabs.indexOf(group[Math.max(0, index)])
    else if (group.length) at = ws.tabs.indexOf(group[group.length - 1]) + 1
    else at = pinned ? 0 : ws.tabs.length
    ws.tabs.splice(at, 0, tab)
    // A split view moves as a whole: its other tabs are placed alongside in pane order.
    const split = splitOf(ws, tabId)
    if (split && !pinned) {
      const before = ws.tabs.slice(0, ws.tabs.indexOf(tab)).filter((t) => !split.tabs.includes(t.id)).length
      const members = split.tabs.map((id) => ws.tabs.find((t) => t.id === id)).filter((t): t is Tab => !!t)
      ws.tabs = ws.tabs.filter((t) => !split.tabs.includes(t.id))
      ws.tabs.splice(before, 0, ...members)
    }
    this.changed()
  }

  /**
   * Ctrl+click or "Split with active": the tab is placed next to the active one (up to 3 panes)
   * and gets focus. If splitting isn't possible (pinned, already 3 panes), we just open it.
   */
  private splitTab(tabId: string): void {
    const hit = this.find(tabId)
    if (!hit) return
    const { ws } = hit
    const active = ws.activeTabId
    if (active && ws.id === this.state.activeWorkspaceId) splitWith(ws, active, tabId, uid)
    this.activateTab(tabId)
  }

  /**
   * A tab is being dragged in the list: drop zones over the page (the overlay), where dropping it
   * puts it beside a visible pane (split.ts, dropBeside). Pinned tabs don't go into split views.
   */
  private startTabDrag(tabId: string): void {
    const win = this.win
    if (!win || !this.overlay || this.htmlFullscreen) return
    const ws = this.activeWs()
    const tab = ws.tabs.find((t) => t.id === tabId)
    const active = ws.tabs.find((t) => t.id === ws.activeTabId)
    if (!tab || tab.pinned || !active || active.pinned) return
    this.finder?.close(false)
    this.palette?.close(false)
    this.capture?.close()
    const page = this.pageBounds(win)
    const panes = [...this.visiblePanes(win)].map(([id, r]) => ({
      tabId: id,
      x: r.x - page.x,
      y: r.y - page.y,
      width: r.width,
      height: r.height,
    }))
    const full = panes.length >= SPLIT_MAX && !panes.some((p) => p.tabId === tabId)
    this.dropping = tabId
    this.overlay.show(page, false)
    this.overlay.send({ mode: 'drop', tabId, panes, full, color: ws.color })
  }

  private endTabDrag(): void {
    if (!this.dropping) return
    this.dropping = null
    this.overlay?.hide()
  }

  private dropTab(tabId: string, targetId: string, side: 'left' | 'right'): void {
    const ok = this.dropping === tabId
    this.endTabDrag()
    const ws = this.activeWs()
    if (!ok || !dropBeside(ws, targetId, side, tabId, uid)) return
    this.activateTab(tabId)
    this.layout()
    this.changed()
  }

  /** Empty tab as the right pane of a split view with the active tab; cursor goes to the address bar. */
  private newTabBeside(ws: Workspace, tab: Tab): void {
    // In the list the new tab goes right after the split view (its tabs are consecutive).
    const members = splitOf(ws, tab.id)?.tabs ?? [tab.id]
    const last = ws.tabs.filter((t) => members.includes(t.id)).at(-1)?.id ?? tab.id
    const added = this.openTab(ws, 'about:blank', { activate: false, after: last })
    this.splitTab(added.id)
    this.focusAddress('edit')
  }

  /** Removes the split view entirely (the tabs remain). */
  private dissolveSplit(ws: Workspace, splitId: string): void {
    ws.splits = ws.splits.filter((s) => s.id !== splitId)
    this.layout()
    this.changed()
  }

  private togglePin(tabId: string): void {
    const hit = this.find(tabId)
    if (!hit) return
    // A pinned tab goes to the end of the pinned ones, an unpinned one to the top of the regular ones.
    this.moveTab(tabId, !hit.tab.pinned, hit.tab.pinned ? 0 : Number.MAX_SAFE_INTEGER)
  }

  togglePinActive(): void {
    const id = this.activeWs().activeTabId
    if (id) this.togglePin(id)
  }

  /**
   * A space of the same profile has the same session: the tab goes there as it is, page and all. Another
   * profile's space has another session (a page can't change its session), so the page is loaded there
   * anew.
   */
  private moveTabToWorkspace(tabId: string, wsId: string): void {
    const hit = this.find(tabId)
    const target = this.state.workspaces.find((w) => w.id === wsId)
    if (!hit || !target || target === hit.ws) return
    this.detach(hit.ws, hit.tab, true, target.profileId === hit.ws.profileId)
    hit.tab.pinned = false
    hit.tab.pinnedUrl = undefined
    target.tabs.splice(this.insertIndex(target), 0, hit.tab)
    this.layout()
    this.changed()
  }

  cycleTab(dir: 1 | -1): void {
    const ws = this.activeWs()
    const order = [...ws.tabs.filter((t) => t.pinned), ...ws.tabs.filter((t) => !t.pinned)]
    if (!order.length) return
    const i = order.findIndex((t) => t.id === ws.activeTabId)
    const next = order[(i + dir + order.length) % order.length]
    this.activateTab(next.id)
  }

  // ---------- Navigation ----------

  private navigate(input: string): void {
    const url = toUrl(input)
    if (!url) return
    const ws = this.activeWs()
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
    if (!tab) {
      this.openTab(ws, url)
      return
    }
    const loaded = this.views.has(tab.id)
    tab.url = url
    const view = this.ensureView(ws, tab)
    if (loaded) view.webContents.loadURL(url).catch(() => {})
    this.layout()
    view.webContents.focus()
    this.changed()
  }

  private newTab(input: string): void {
    const url = toUrl(input)
    if (url) this.openTab(this.activeWs(), url)
  }

  back(): void {
    const h = this.activeContents()?.navigationHistory
    if (h?.canGoBack()) h.goBack()
  }

  forward(): void {
    const h = this.activeContents()?.navigationHistory
    if (h?.canGoForward()) h.goForward()
  }

  reload(hard: boolean): void {
    const wc = this.activeContents()
    if (!wc) return
    if (hard) wc.reloadIgnoringCache()
    else wc.reload()
  }

  zoom(delta: number): void {
    const wc = this.activeContents()
    if (!wc) return
    wc.setZoomLevel(delta === 0 ? 0 : wc.getZoomLevel() + delta)
  }

  devtools(): void {
    this.activeContents()?.toggleDevTools()
  }

  uiDevtools(): void {
    this.win?.webContents.toggleDevTools()
  }

  // ---------- Sidebar ----------

  /** Focuses the address bar; if the sidebar is hidden, shows it temporarily. */
  focusAddress(mode: AddressMode): void {
    if (!this.win) return
    if (this.state.sidebarHidden) {
      this.stopPeekWatch()
      this.peek = true
      this.layout()
    }
    this.win.webContents.focus()
    this.sendState()
    this.win.webContents.send('focus-address', mode)
  }

  toggleSidebar(): void {
    this.stopPeekWatch()
    this.state.sidebarHidden = !this.state.sidebarHidden
    this.peek = false
    this.layout()
    this.changed()
  }

  private setPeek(on: boolean): void {
    this.stopPeekWatch()
    if (!on && this.peek && this.cursorOverSidebar()) {
      // Windows: the title bar's empty areas drag the window and count as the window frame, so over them
      // the UI gets "the mouse left" although the cursor is still over the sidebar. Hide it only once
      // the cursor really leaves (the UI gets no other event then: it has already "left").
      this.peekWatch = setInterval(() => {
        if (this.cursorOverSidebar()) return
        this.stopPeekWatch()
        this.setPeek(false)
      }, 100)
      return
    }
    const peek = on && this.state.sidebarHidden
    if (peek === this.peek) return
    this.peek = peek
    this.layout()
    this.changed(false)
  }

  private stopPeekWatch(): void {
    if (this.peekWatch) clearInterval(this.peekWatch)
    this.peekWatch = null
  }

  /** Whether the mouse cursor is over the sidebar (by its real position, not the UI's events). */
  private cursorOverSidebar(): boolean {
    const win = this.win
    if (!win || win.isDestroyed() || !win.isVisible()) return false
    const p = screen.getCursorScreenPoint()
    const b = win.getContentBounds()
    const x = p.x - b.x
    const y = p.y - b.y
    return x >= 0 && x < this.state.sidebarWidth && y >= 0 && y < b.height
  }

  // ---------- Sessions and extensions ----------

  /** Prepares a space's session: protection, permissions, downloads, extensions. */
  private prepareSession(ws: Workspace, ses: Session): void {
    harden(ses)
    this.attachPermissions(ses, ws.profileId)
    this.downloads.attach(ses)
    // Extensions only in persistent spaces (Electron doesn't support them in sessions without disk).
    if (!ws.temporary) void this.extensions.attach(ses)
  }

  /**
   * chrome.tabs.create from an extension: a tab in a space of the profile that owns the session (the
   * active space if it is one of them).
   */
  private extensionTab(ses: Session, url: string | undefined, active: boolean): [WebContents, BrowserWindow] | null {
    const of = this.state.workspaces.filter((w) => !w.temporary && session.fromPartition(partitionFor(w)) === ses)
    const ws = of.find((w) => w.id === this.state.activeWorkspaceId) ?? of[0]
    if (!ws || !this.win) return null
    const tab = this.openTab(ws, url && isTabUrl(url) ? url : 'about:blank', { activate: active })
    return [this.ensureView(ws, tab).webContents, this.win]
  }

  /** Removes an extension from all spaces and from disk (after confirmation). */
  private async removeExtension(id: string): Promise<void> {
    const ext = this.extensions.info().find((e) => e.id === id)
    const parent = this.settingsWin.window ?? this.win
    if (!ext || !parent) return
    const { response } = await dialog.showMessageBox(parent, {
      type: 'warning',
      buttons: [tr('common.remove'), tr('common.cancel')],
      defaultId: 1,
      cancelId: 1,
      message: tr('ext.removeTitle', { name: ext.name }),
      detail: tr('ext.removeDetail'),
    })
    if (response !== 0) return
    await this.extensions.uninstall(id)
  }

  /** Chrome Web Store in a persistent space's tab (extensions don't work in the temporary one). */
  private openWebStore(): void {
    const active = this.activeWs()
    const ws = active.temporary ? this.state.workspaces.find((w) => !w.temporary) : active
    if (!ws) return
    this.openTab(ws, 'https://chromewebstore.google.com/category/extensions')
    this.focus()
  }

  /** Confirmation before installing an extension from the store. */
  private async confirmExtensionInstall(request: { name: string; allSites: boolean }): Promise<boolean> {
    if (!this.win) return false
    this.focus()
    const access = request.allSites ? tr('ext.accessAll') : tr('ext.accessSome')
    const { response } = await dialog.showMessageBox(this.win, {
      type: 'question',
      buttons: [tr('common.install'), tr('common.cancel')],
      defaultId: 0,
      cancelId: 1,
      message: tr('ext.installTitle', { name: request.name }),
      detail: tr('ext.installDetail', { access }),
    })
    return response === 0
  }

  // ---------- Mini window ----------

  /**
   * Opens a mini window in the active space's session: with a URL (external link)
   * or empty, with focus in the address field (Ctrl+Alt+N).
   */
  openMini(url?: string): void {
    // Cold start with a link: the main window isn't shown yet. It is heavier than the mini window
    // and would appear later, on top of it. So the mini window is opened after the main one.
    if (this.win && !this.win.isDestroyed() && !this.win.isVisible()) {
      this.win.once('show', () => this.openMini(url))
      return
    }
    const ws = this.activeWs()
    const partition = partitionFor(ws)
    // Same session preparation as for tabs: protection, permissions, downloads.
    const ses = session.fromPartition(partition)
    this.prepareSession(ws, ses)
    const wsId = ws.id
    const target = () => this.state.workspaces.find((w) => w.id === wsId) ?? this.activeWs()
    const mini: MiniWindow = new MiniWindow(wsId, partition, url && isWebUrl(url) ? url : null, this.minis.size, {
      workspace: () => {
        const w = target()
        return { name: w.name, color: w.color }
      },
      spaces: () => this.state.workspaces.map((w) => ({ id: w.id, name: w.name })),
      toSpace: (pageUrl, toWsId) => {
        // For now the page is reopened in a tab (moving the page itself without
        // reloading is a separate improvement).
        const w = this.state.workspaces.find((x) => x.id === toWsId) ?? target()
        this.openTab(w, pageUrl)
        if (w.id !== this.state.activeWorkspaceId) this.switchWorkspace(w.id)
        this.focus()
      },
      openLink: (linkUrl) => {
        this.openTab(target(), linkUrl, { activate: false })
      },
      closed: () => this.minis.delete(mini),
    })
    this.minis.add(mini)
  }

  /** Renaming or recoloring a space: update the "To space" button in mini windows. */
  private pushMinis(): void {
    for (const mini of this.minis) mini.push()
  }

  // ---------- Spaces ----------

  switchWorkspace(id: string): void {
    const ws = this.state.workspaces.find((w) => w.id === id)
    if (!ws) return
    this.state.activeWorkspaceId = id
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
    this.layout()
    if (tab) {
      this.ensureView(ws, tab).webContents.focus()
      this.layout()
    }
    this.changed()
  }

  switchWorkspaceIndex(i: number): void {
    const ws = this.state.workspaces[i]
    if (ws) this.switchWorkspace(ws.id)
  }

  /** A space's profile (every space has one: sanitize and the code making spaces see to it). */
  private profileOf(ws: Workspace): Profile {
    return this.state.profiles.find((p) => p.id === ws.profileId)!
  }

  /**
   * The profile a new space gets: the active space's, as in Arc (from the temporary space: the first
   * regular space's).
   */
  private defaultProfileId(): string {
    const active = this.activeWs()
    return (active.temporary ? this.state.workspaces.find((w) => !w.temporary)! : active).profileId
  }

  /** Temporary space: only one; a repeated call switches to the existing one. */
  addTempWorkspace(): void {
    const existing = this.state.workspaces.find((w) => w.temporary)
    if (existing) return this.switchWorkspace(existing.id)
    const id = uid()
    const ws: Workspace = {
      id,
      name: tr('ws.temporary'),
      color: TEMP_COLOR,
      activeTabId: null,
      tabs: [],
      // A profile of its own, in memory only: nothing from it outlives the space.
      profileId: id,
      splits: [],
      folders: [],
      pinnedOrder: [],
      temporary: true,
    }
    this.state.profiles.push({ id, name: ws.name, permissions: {}, temporary: true })
    this.state.workspaces.push(ws)
    this.switchWorkspace(ws.id)
    this.focusAddress('new')
  }

  addWorkspace(): void {
    // A new regular space goes before the temporary one, so the temporary one stays last.
    const n = this.state.workspaces.filter((w) => !w.temporary).length
    const ws: Workspace = {
      id: uid(),
      name: tr('ws.numbered', { n: n + 1 }),
      color: COLORS[n % COLORS.length].value,
      activeTabId: null,
      tabs: [],
      profileId: this.defaultProfileId(),
      splits: [],
      folders: [],
      pinnedOrder: [],
    }
    this.state.workspaces.splice(n, 0, ws)
    // Extensions load asynchronously: start now, before the space's first page.
    this.prepareSession(ws, session.fromPartition(partitionFor(ws)))
    this.switchWorkspace(ws.id)
    if (!this.win) return
    this.win.webContents.focus()
    this.sendState()
    this.win.webContents.send('start-rename', ws.id)
  }

  /** The color picker: called live while a color is dragged, so no menus are rebuilt here. */
  private setWorkspaceTheme(id: string, theme: { colors: unknown[] } & Partial<Record<ThemeKey, unknown>>): void {
    const ws = this.state.workspaces.find((w) => w.id === id)
    const first = theme.colors.find(isHexColor)
    if (!ws || !first) return
    ws.color = first
    delete ws.colors
    delete ws.tint
    delete ws.glass
    delete ws.grain
    delete ws.mica
    delete ws.frost
    Object.assign(ws, sanitizeTheme({ ...theme, color: first }))
    this.changed()
    this.pushMinis()
  }

  private setWorkspaceIcon(id: string, icon: SpaceIcon | null): void {
    const ws = this.state.workspaces.find((w) => w.id === id)
    if (!ws || ws.temporary) return
    if (icon) ws.icon = icon
    else delete ws.icon
    this.changed()
    this.pushMinis()
  }

  private renameWorkspace(id: string, name: string): void {
    const ws = this.state.workspaces.find((w) => w.id === id)
    const clean = name.trim().slice(0, 40)
    if (!ws || !clean) return
    ws.name = clean
    this.changed()
    this.pushMinis()
  }

  /** Whether a space can be deleted: at least one regular space must remain. */
  private canDeleteWorkspace(ws: Workspace): boolean {
    return !!ws.temporary || this.state.workspaces.filter((w) => !w.temporary).length > 1
  }

  /** Whether a space is its profile's last one (then the profile goes with it, data and all). */
  private lastOfProfile(ws: Workspace): boolean {
    return !this.state.workspaces.some((w) => w !== ws && w.profileId === ws.profileId)
  }

  /**
   * Deletes a space; if it was its profile's last one, the profile too, with its session data. A
   * temporary space closes without asking: its data was meant to disappear anyway.
   */
  private async deleteWorkspace(id: string): Promise<void> {
    const ws = this.state.workspaces.find((w) => w.id === id)
    if (!ws || !this.win || !this.canDeleteWorkspace(ws)) return
    const last = this.lastOfProfile(ws)
    if (!ws.temporary) {
      const { response } = await dialog.showMessageBox(this.win, {
        type: 'warning',
        buttons: [tr('common.delete'), tr('common.cancel')],
        defaultId: 1,
        cancelId: 1,
        message: tr('ws.deleteTitle', { name: ws.name }),
        detail: tr(last ? 'ws.deleteDetail' : 'ws.deleteDetailShared', { profile: this.profileOf(ws).name }),
      })
      if (response !== 0) return
    }
    for (const tab of ws.tabs) this.destroyView(tab.id)
    for (const mini of [...this.minis]) if (mini.wsId === id) mini.close()
    this.state.workspaces = this.state.workspaces.filter((w) => w !== ws)
    // Otherwise Ctrl+Shift+T would open URLs from the deleted space in another one.
    this.closed.splice(0, this.closed.length, ...this.closed.filter((c) => c.wsId !== id))
    this.archive.forget(id)
    if (this.state.activeWorkspaceId === id) this.switchWorkspace(this.state.workspaces[0].id)
    if (last) await this.deleteProfile(ws)
    this.layout()
    this.changed()
  }

  /** A profile no space uses any more: gone, with its cookies, site storage and cache. */
  private async deleteProfile(ws: Workspace): Promise<void> {
    this.state.profiles = this.state.profiles.filter((p) => p.id !== ws.profileId)
    const ses = session.fromPartition(partitionFor(ws))
    await Promise.allSettled([ses.clearStorageData(), ses.clearCache(), ses.clearAuthCache()])
  }

  // ---------- Site permissions ----------

  /** One session = one profile, so the decision is looked up in this profile's permissions. */
  private attachPermissions(ses: Session, profileId: string): void {
    if (this.permissionSessions.has(ses)) return
    this.permissionSessions.add(ses)
    const savedFor = (origin: string): SitePermissions | undefined =>
      this.state.profiles.find((p) => p.id === profileId)?.permissions[origin]

    // Request (the site called getUserMedia, geolocation, etc.): can be answered later.
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
      if (isAlwaysAllowed(permission)) return callback(true)
      const keys = keysFor(permission, 'mediaTypes' in details ? details.mediaTypes : undefined)
      const origin = permissionOrigin(details.requestingUrl)
      if (!keys.length || !origin) return callback(false)

      const verdict = decide(savedFor(origin), keys)
      if (verdict !== 'ask') return callback(verdict === 'allow')

      // Asking is only possible in a tab; popups get "no".
      const tabId = this.tabByContents.get(wc.id)
      if (!tabId) return callback(false)
      const same = [...this.prompts.values()].find(
        (p) => p.prompt.tabId === tabId && p.prompt.origin === origin && p.prompt.keys.join() === keys.join(),
      )
      if (same) {
        same.callbacks.push(callback)
        return
      }
      const id = uid()
      this.prompts.set(id, { prompt: { id, tabId, origin, keys }, profileId, callbacks: [callback] })
      // If the sidebar is hidden and the active tab is asking, show the sidebar so the request isn't lost.
      if (this.state.sidebarHidden && this.activeWs().activeTabId === tabId) {
        this.stopPeekWatch()
        this.peek = true
        this.layout()
      }
      this.changed(false)
    })

    // Check without a request (navigator.permissions.query, camera names in the device list):
    // answer immediately, and "yes" only for a saved permission.
    // Note: here Electron gives the origin with a trailing slash ("https://site/"), so we normalize it.
    // The site sees an undecided permission as 'denied', not 'prompt': the API only knows yes/no.
    ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
      if (isAlwaysAllowed(permission)) return true
      const keys = keysFor(permission, details.mediaType ? [details.mediaType] : undefined)
      const origin = permissionOrigin(requestingOrigin)
      return keys.length > 0 && !!origin && decide(savedFor(origin), keys) === 'allow'
    })
  }

  private resolvePrompt(id: string, allow: boolean, remember: boolean): void {
    const pending = this.prompts.get(id)
    if (!pending) return
    this.prompts.delete(id)
    const profile = this.state.profiles.find((p) => p.id === pending.profileId)
    if (remember && profile) {
      const site = (profile.permissions[pending.prompt.origin] ??= {})
      for (const key of pending.prompt.keys) site[key] = allow ? 'allow' : 'deny'
    }
    for (const callback of pending.callbacks) callback(allow)
    this.changed(remember)
  }

  /** Answers "no" to all of a tab's requests (it was closed or navigated to another page). */
  private cancelPrompts(tabId: string): void {
    let any = false
    for (const [id, pending] of this.prompts) {
      if (pending.prompt.tabId !== tabId) continue
      this.prompts.delete(id)
      for (const callback of pending.callbacks) callback(false)
      any = true
    }
    if (any) this.changed(false)
  }

  private resetPermission(profile: Profile, origin: string, key: PermissionKey): void {
    const site = profile.permissions[origin]
    if (!site) return
    delete site[key]
    if (!Object.keys(site).length) delete profile.permissions[origin]
    this.changed()
  }

  // ---------- Ad blocking ----------

  /**
   * Counts unique blocked URLs of a page. Some scripts repeat a blocked
   * request thousands of times; this way they count as one, not "20k".
   */
  private countBlocked(contentsId: number, url: string): void {
    const tabId = this.tabByContents.get(contentsId)
    if (!tabId) return
    let urls = this.blocked.get(tabId)
    if (!urls) this.blocked.set(tabId, (urls = new Set()))
    if (urls.size >= BLOCKED_MAX || urls.has(url)) return
    urls.add(url)
    // There can be hundreds of blocks per second: update the UI at most once every 500 ms.
    this.blockedFlush ??= setTimeout(() => {
      this.blockedFlush = undefined
      this.changed(false)
    }, BLOCKED_FLUSH_MS)
  }

  /** The site panel's buttons (AddressBar.svelte): all act on the active tab. */
  private siteAction(action: SiteAction): void {
    const ws = this.activeWs()
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
    if (!tab) return
    switch (action) {
      case 'pin':
        return this.togglePin(tab.id)
      case 'copyLink':
        return void clipboard.writeText(tab.url)
      case 'find':
        return this.openFind()
      case 'protection': {
        const site = allowlistEntry(tab.url) ?? siteOf(tab.url)
        if (site) this.toggleAdblock(site)
        return
      }
      case 'screenshot':
        return this.startCapture()
    }
  }

  /** The site panel's permissions: a decision for the active tab's site in its space's profile. */
  private setPermission(key: PermissionKey, value: 'allow' | 'deny' | null): void {
    const ws = this.activeWs()
    const tab = ws.tabs.find((t) => t.id === ws.activeTabId)
    const origin = permissionOrigin(tab?.url)
    if (!tab || !origin) return
    const profile = this.profileOf(ws)
    if (value === null) return this.resetPermission(profile, origin, key)
    ;(profile.permissions[origin] ??= {})[key] = value
    this.changed()
    // Electron shows undecided notifications to sites as denied, so a site asks again only after a
    // reload (camera, microphone, location are asked for each time anyway).
    if (key === 'notifications') this.views.get(tab.id)?.view.webContents.reload()
  }

  // ---------- Settings ----------

  /** Ctrl+, / palette / gear in the downloads block. */
  openSettings(section?: SettingsSection): void {
    this.settingsWin.open(section)
  }

  private settingsState(): Omit<SettingsState, 'section' | 'openSeq'> {
    const { dir } = this.state.downloads
    return {
      dns: this.state.dns,
      protection: this.state.protection,
      downloads: this.state.downloads,
      archiveAfter: this.state.archiveAfter,
      archived: this.archive.list().length,
      systemDownloadsDir: app.getPath('downloads'),
      downloadsDirMissing: !!dir && !existsSync(dir),
      defaultBrowser: this.defaultBrowser,
      extensions: this.extensions.info(),
      update: this.updater.get(),
      language: this.state.language,
      lang: currentLang(),
      systemLang: systemLang(),
      arc: this.arc.state,
    }
  }

  /**
   * Re-reads from the registry whether Nook is the default browser. Called when the settings
   * window opens or gains focus: for example, after returning from Windows Settings.
   */
  private async refreshDefaultBrowser(): Promise<void> {
    const status = await defaultBrowserStatus()
    if (status === this.defaultBrowser) return
    this.defaultBrowser = status
    this.pushSettings()
  }

  /** Saves a settings change and shows it in the settings window. */
  private settingsChanged(): void {
    this.changed()
    this.pushSettings()
  }

  /** The settings went to the windows that show them: settings, and the welcome. */
  private pushSettings(): void {
    this.settingsWin.push()
    const mode = this.intro.mode
    if (mode) this.showIntro(mode)
  }

  /** Switches the interface language everywhere: menus, sidebar, settings, mini windows. */
  private setLanguage(language: LangSetting): void {
    if (language === this.state.language) return
    this.state.language = language
    setLanguage(language)
    Menu.setApplicationMenu(buildAppMenu(this))
    this.pushMinis()
    this.settingsChanged()
  }

  // ---------- Welcome / What's new ----------

  /** Opens the window, or brings it up to date (the language changed). */
  private showIntro(mode: IntroState['mode']): void {
    const { color, colors, tint, grain, glass } = this.activeWs()
    this.intro.open({
      mode,
      lang: currentLang(),
      version: app.getVersion(),
      settings: this.settingsState(),
      theme: { color, colors, tint, grain, glass },
      // The ones not seen yet; opened from the palette with nothing new, the latest.
      notes:
        mode === 'whatsnew'
          ? (() => {
              const unseen = notesSince(this.state.seenVersion, app.getVersion())
              return unseen.length ? unseen : latestNotes(app.getVersion())
            })()
          : [],
    })
  }

  /** Closed by its button or the ✕: the welcome counts as seen either way. */
  private introClosed(mode: IntroState['mode']): void {
    if (mode === 'welcome') this.state.welcomed = true
    // Either way, what this version brings has been seen: no "What's new" card for it.
    this.markNotesSeen()
  }

  /** The running version's notes count as read: the card goes. */
  private markNotesSeen(): void {
    this.state.seenVersion = app.getVersion()
    this.changed()
  }

  /** A tracking protection on or off (protection.ts): for the next requests and pages. */
  private setProtection(key: Protection, on: boolean): void {
    if (this.state.protection[key] === on) return
    this.state.protection = { ...this.state.protection, [key]: on }
    setProtections(this.state.protection)
    this.settingsChanged()
  }

  private setDns(provider: DnsProvider): void {
    if (provider === this.state.dns) return
    this.state.dns = provider
    applyDns(provider)
    this.settingsChanged()
  }

  /** A shorter time applies at once: tabs already older go to the archive now. */
  private setArchiveAfter(after: ArchiveAfter): void {
    if (after === this.state.archiveAfter) return
    this.state.archiveAfter = after
    this.settingsChanged()
    this.sweepArchive()
  }

  private setDownloads(next: Partial<DownloadSettings>): void {
    this.state.downloads = { ...this.state.downloads, ...next }
    this.settingsChanged()
  }

  private async chooseDownloadsDir(): Promise<void> {
    const parent = this.settingsWin.window ?? this.win
    if (!parent) return
    const { canceled, filePaths } = await dialog.showOpenDialog(parent, {
      title: tr('downloads.folderTitle'),
      defaultPath: this.state.downloads.dir ?? app.getPath('downloads'),
      properties: ['openDirectory', 'createDirectory'],
    })
    if (canceled || !filePaths[0]) return
    // A folder was chosen, so they want to save there without asking.
    this.setDownloads({ ask: false, dir: filePaths[0] })
  }

  /** Settings window commands: only settings changes. */
  private handleSettings(c: Command): void {
    switch (c.type) {
      case 'settingsReady':
        return this.pushSettings()
      case 'makeDefaultBrowser':
        makeDefaultBrowser()
        // macOS answers right in its dialog: check again a moment later (focus also triggers it).
        setTimeout(() => void this.refreshDefaultBrowser(), 1500)
        return
      case 'updateCheck':
        return this.updater.check()
      case 'updateInstall':
        return this.updater.install()
      case 'removeExtension':
        if (isStr(c.id)) void this.removeExtension(c.id)
        return
      case 'openWebStore':
        return this.openWebStore()
      case 'setProtection':
        if (PROTECTIONS.includes(c.key) && typeof c.on === 'boolean') this.setProtection(c.key, c.on)
        return
      case 'setDns':
        if (DNS_PROVIDERS.includes(c.provider)) this.setDns(c.provider)
        return
      case 'setArchiveAfter':
        if (isArchiveAfter(c.after)) this.setArchiveAfter(c.after)
        return
      case 'archiveClear':
        return this.archive.clear()
      case 'setLanguage':
        if (isLangSetting(c.language)) this.setLanguage(c.language)
        return
      case 'setDownloadsAsk':
        return this.setDownloads({ ask: !!c.ask })
      case 'chooseDownloadsDir':
        return void this.chooseDownloadsDir()
      case 'resetDownloadsDir':
        return this.setDownloads({ dir: null })
      case 'closeSettings':
        return this.settingsWin.close()
      case 'arcChoose':
        return void this.arcChoose()
      case 'arcImport':
        if (Array.isArray(c.spaceIds)) this.arcImport(c.spaceIds.filter(isStr), !!c.unpinned)
        return
      case 'arcReset':
        this.arc = { state: { status: 'idle' }, spaces: [] }
        return this.pushSettings()
    }
  }

  // ---------- Import from Arc ----------

  /** The user picks Arc's StorableSidebar.json (Nook doesn't look for it on its own). */
  private async arcChoose(): Promise<void> {
    // Over the window it was asked from: the welcome, or settings.
    const parent = this.intro.window ?? this.settingsWin.window ?? this.win
    if (!parent) return
    const { canceled, filePaths } = await dialog.showOpenDialog(parent, {
      title: tr('arc.chooseTitle'),
      properties: ['openFile'],
      filters: [{ name: 'StorableSidebar.json', extensions: ['json'] }],
    })
    const file = filePaths[0]
    if (canceled || !file) return
    try {
      // The sidebar file is a few MB at most; anything much bigger isn't it.
      if ((await stat(file)).size > 64 * 1024 * 1024) throw new Error('too big')
      const spaces = parseArc(JSON.parse(await readFile(file, 'utf8')))
      this.arc = {
        state: { status: 'preview', file: file.split(/[\\/]/).pop() ?? file, spaces: summarize(spaces) },
        spaces,
      }
    } catch {
      this.arc = { state: { status: 'error' }, spaces: [] }
    }
    this.pushSettings()
  }

  /** Adds the chosen Arc spaces as new spaces (before the temporary one); nothing existing changes. */
  private arcImport(ids: string[], withUnpinned: boolean): void {
    if (this.arc.state.status !== 'preview') return
    const summary = this.arc.state.spaces
    // Into the active space's profile, as a new space would be (Arc's cookies aren't imported anyway).
    const profileId = this.defaultProfileId()
    let spaces = 0
    let tabs = 0
    for (const space of this.arc.spaces) {
      if (!ids.includes(space.id)) continue
      const color = summary.find((s) => s.id === space.id)?.color ?? COLORS[0].value
      const ws = toWorkspace(space, color, profileId, withUnpinned, uid)
      normalizeFolders(ws)
      const n = this.state.workspaces.filter((w) => !w.temporary).length
      this.state.workspaces.splice(n, 0, ws)
      this.prepareSession(ws, session.fromPartition(partitionFor(ws)))
      spaces++
      tabs += ws.tabs.length
    }
    this.arc = { state: { status: 'done', spaces, tabs }, spaces: [] }
    this.changed()
    this.pushMinis()
    this.pushSettings()
  }
  /** Adds a site to exceptions or removes it, and reloads its tabs in the active space. */
  private toggleAdblock(site: string): void {
    const list = new Set(this.state.adblockAllowlist)
    if (list.has(site)) list.delete(site)
    else list.add(site)
    this.state.adblockAllowlist = [...list].sort()
    setAllowlist(list)
    const affected = (url: string): boolean => {
      const host = siteOf(url)
      return !!host && (host === site || host.endsWith('.' + site))
    }
    for (const tab of this.activeWs().tabs) {
      if (affected(tab.url)) this.views.get(tab.id)?.view.webContents.reload()
    }
    this.changed()
  }

  // ---------- Context menus ----------

  private popup(items: (MenuItemConstructorOptions | MenuItem)[]): void {
    if (this.win) Menu.buildFromTemplate(items).popup({ window: this.win })
  }

  private tabMenu(tabId: string): void {
    const hit = this.find(tabId)
    if (!hit) return
    const { ws, tab } = hit
    const others = this.state.workspaces.filter((w) => w !== ws)
    const loaded = this.views.has(tab.id)
    const split = splitOf(ws, tab.id)
    const active = ws.tabs.find((t) => t.id === ws.activeTabId)
    const activeSplit = splitOf(ws, ws.activeTabId)
    const splitItems: MenuItemConstructorOptions[] = split
      ? [
          {
            label: tr('tab.removeFromSplit'),
            click: () => {
              unsplitTab(ws, tab.id)
              this.layout()
              this.changed()
            },
          },
          { label: tr('tab.closeSplit'), click: () => this.dissolveSplit(ws, split.id) },
        ]
      : !tab.pinned && active && active !== tab && !active.pinned
        ? [
            {
              label: tr('tab.showBeside', { keys: formatKeys('Ctrl', IS_MAC) }),
              enabled: (activeSplit?.tabs.length ?? 1) < SPLIT_MAX,
              click: () => this.splitTab(tab.id),
            },
          ]
        : []
    this.popup([
      { label: tab.pinned ? tr('tab.unpin') : tr('tab.pin'), click: () => this.togglePin(tab.id) },
      { label: tr('tab.moveToFolder'), submenu: this.folderMenuItems(ws, tab) },
      { label: tr('tab.duplicate'), click: () => this.openTab(ws, tab.url, { after: tab.id }) },
      { label: tr('tab.copyLink'), click: () => clipboard.writeText(tab.url) },
      ...splitItems,
      others.length
        ? {
            label: tr('tab.moveToSpace'),
            // Another profile's space loads the page anew (and without this profile's logins): said so.
            submenu: others.map((o) => ({
              label: menuLabel(o.profileId === ws.profileId ? o.name : tr('tab.otherProfile', { name: o.name })),
              click: () => this.moveTabToWorkspace(tab.id, o.id),
            })),
          }
        : { label: tr('tab.moveToSpace'), enabled: false },
      { type: 'separator' },
      ...(tab.pinned
        ? [
            { label: tr('tab.unload'), enabled: loaded, click: () => this.closeTab(tab.id) },
            {
              label: tr('tab.deletePinned'),
              click: () => {
                this.togglePin(tab.id)
                this.closeTab(tab.id)
              },
            },
          ]
        : [{ label: tr('tab.close'), click: () => this.closeTab(tab.id) }]),
    ])
  }

  // ---------- Folders of the pinned section (folders.ts) ----------

  /** A new folder (in parentId or at the top level), optionally with a tab in it; its name is edited right away. */
  private newFolder(ws: Workspace, parentId: string | null, tabId?: string): void {
    if (parentId && !ws.folders.some((f) => f.id === parentId)) return
    const folder: Folder = { id: uid(), name: tr('folder.new'), parentId, collapsed: false }
    ws.folders.push(folder)
    placePinned(ws, folder.id, parentId, null)
    // The parent folders open, so the new one is visible.
    for (let p = parentId; p; p = ws.folders.find((f) => f.id === p)?.parentId ?? null) {
      const parent = ws.folders.find((f) => f.id === p)
      if (parent) parent.collapsed = false
    }
    if (tabId && ws.tabs.some((t) => t.id === tabId)) placePinned(ws, tabId, folder.id, null)
    this.layout()
    this.changed()
    this.win?.webContents.focus()
    this.sendState()
    this.win?.webContents.send('start-rename', folder.id)
  }

  private findFolder(id: string): { ws: Workspace; folder: Folder } | null {
    for (const ws of this.state.workspaces) {
      const folder = ws.folders.find((f) => f.id === id)
      if (folder) return { ws, folder }
    }
    return null
  }

  private renameFolder(id: string, name: string): void {
    const hit = this.findFolder(id)
    const clean = name.trim().slice(0, FOLDER_NAME_MAX)
    if (!hit || !clean || clean === hit.folder.name) return
    hit.folder.name = clean
    this.changed()
  }

  private toggleFolder(id: string): void {
    const hit = this.findFolder(id)
    if (!hit) return
    hit.folder.collapsed = !hit.folder.collapsed
    this.changed()
  }

  private folderMenu(id: string): void {
    const hit = this.findFolder(id)
    if (!hit) return
    const { ws, folder } = hit
    const { tabs } = contentsOf(ws, id)
    this.popup([
      { label: tr('folder.newInside'), click: () => this.newFolder(ws, id) },
      {
        label: tr('folder.rename'),
        click: () => {
          this.win?.webContents.focus()
          this.win?.webContents.send('start-rename', folder.id)
        },
      },
      { type: 'separator' },
      {
        label: tabs.length ? tr('folder.deleteWithTabs', { n: tabs.length }) : tr('folder.delete'),
        click: () => this.deleteFolder(ws, id),
      },
    ])
  }

  /** Deletes a folder with everything inside: its tabs are closed (Ctrl+Shift+T brings them back). */
  private deleteFolder(ws: Workspace, id: string): void {
    const { folders, tabs } = contentsOf(ws, id)
    for (const tabId of tabs) {
      const tab = ws.tabs.find((t) => t.id === tabId)
      if (!tab) continue
      this.rememberClosed(ws, tab)
      this.detach(ws, tab, true)
    }
    const gone = new Set([id, ...folders])
    ws.folders = ws.folders.filter((f) => !gone.has(f.id))
    this.layout()
    this.changed()
  }

  private pinnedMove(id: string, parentId: string | null, beforeId: string | null): void {
    const ws = this.activeWs()
    if (!placePinned(ws, id, parentId, beforeId)) return
    // A tab that became pinned leaves its split view (cleanSplits in changed()).
    this.layout()
    this.changed()
  }

  /** "Move to folder" in a tab's menu: the space's folders as an indented list, plus a new folder. */
  private folderMenuItems(ws: Workspace, tab: Tab): MenuItemConstructorOptions[] {
    const current = tab.pinned ? (tab.folderId ?? null) : undefined
    return [
      ...(tab.pinned
        ? [
            {
              label: tr('folder.none'),
              type: 'checkbox' as const,
              checked: current === null,
              click: () => this.pinnedMove(tab.id, null, null),
            },
          ]
        : []),
      ...folderTree(ws).map(({ folder, depth }) => ({
        label: '\u2003'.repeat(depth) + menuLabel(folder.name),
        type: 'checkbox' as const,
        checked: current === folder.id,
        click: () => this.pinnedMove(tab.id, folder.id, null),
      })),
      { type: 'separator' },
      { label: tr('folder.new'), click: () => this.newFolder(ws, null, tab.id) },
    ]
  }

  private workspaceMenu(id: string): void {
    const ws = this.state.workspaces.find((w) => w.id === id)
    if (!ws) return
    this.popup([
      {
        label: tr('ws.rename'),
        click: () => {
          this.switchWorkspace(id)
          this.win?.webContents.focus()
          this.sendState()
          this.win?.webContents.send('start-rename', id)
        },
      },
      // The temporary space always has its ghost.
      ...(ws.temporary
        ? []
        : [
            {
              label: tr('ws.icon'),
              click: () => {
                this.switchWorkspace(id)
                this.win?.webContents.focus()
                this.sendState()
                this.win?.webContents.send('icon-picker', id)
              },
            },
          ]),
      {
        label: tr('ws.color'),
        click: () => {
          this.switchWorkspace(id)
          this.win?.webContents.focus()
          this.sendState()
          this.win?.webContents.send('color-picker', id)
        },
      },
      // The temporary space's profile is its own, in memory only.
      ...(ws.temporary ? [] : [{ label: tr('ws.profile'), submenu: this.profileMenuItems(ws) }]),
      { type: 'separator' },
      {
        label: tr('folder.new'),
        click: () => {
          this.switchWorkspace(id)
          this.newFolder(ws, null)
        },
      },
      { type: 'separator' },
      ws.temporary
        ? { label: tr('ws.closeTemporary'), click: () => void this.deleteWorkspace(id) }
        : { label: tr('ws.delete'), enabled: this.canDeleteWorkspace(ws), click: () => void this.deleteWorkspace(id) },
    ])
  }

  /** A profile as people know it: by the spaces that use it. */
  private profileLabel(profile: Profile): string {
    return this.state.workspaces
      .filter((w) => w.profileId === profile.id)
      .map((w) => w.name)
      .join(', ')
  }

  /** "Profile ▸" in a space's menu: the profiles to share, or a new one of its own. */
  private profileMenuItems(ws: Workspace): MenuItemConstructorOptions[] {
    return [
      ...this.state.profiles
        .filter((p) => !p.temporary)
        .map((p): MenuItemConstructorOptions => ({
          label: menuLabel(this.profileLabel(p)),
          type: 'radio',
          checked: p.id === ws.profileId,
          click: () => void this.setWorkspaceProfile(ws.id, p.id),
        })),
      { type: 'separator' },
      // Alone in its profile already: a new one would be the same, only empty.
      {
        label: tr('ws.newProfile'),
        enabled: !this.lastOfProfile(ws),
        click: () => void this.setWorkspaceProfile(ws.id, null),
      },
    ]
  }

  /**
   * Moves a space to another profile (null: a new one of its own). Its pages can't change session:
   * they are loaded anew, with the other profile's cookies. If the space was its old profile's last
   * one, that profile goes, data and all (after confirmation).
   */
  private async setWorkspaceProfile(id: string, profileId: string | null): Promise<void> {
    const ws = this.state.workspaces.find((w) => w.id === id)
    if (!ws || ws.temporary || ws.profileId === profileId || !this.win) return
    const old = { ...ws }
    const last = this.lastOfProfile(ws)
    if (last) {
      const { response } = await dialog.showMessageBox(this.win, {
        type: 'warning',
        buttons: [tr('ws.profileSwitch'), tr('common.cancel')],
        defaultId: 1,
        cancelId: 1,
        message: tr('ws.profileSwitchTitle', { name: ws.name }),
        detail: tr('ws.profileSwitchDetail'),
      })
      if (response !== 0) return
    }
    if (!profileId) {
      profileId = uid()
      this.state.profiles.push({ id: profileId, name: ws.name, permissions: {} })
    }
    const active = ws.tabs.find((t) => t.id === ws.activeTabId)
    const activeOpen = !!active && this.views.has(active.id)
    for (const tab of ws.tabs) this.destroyView(tab.id)
    for (const mini of [...this.minis]) if (mini.wsId === id) mini.close()
    ws.profileId = profileId
    this.prepareSession(ws, session.fromPartition(partitionFor(ws)))
    if (last) await this.deleteProfile(old)
    // The open active tab of the space on screen comes back at once, in its new session.
    if (active && activeOpen && ws.id === this.state.activeWorkspaceId) this.ensureView(ws, active)
    this.layout()
    this.changed()
  }

  private pageMenu(tabId: string, wc: WebContents, p: ContextMenuParams): void {
    const hit = this.find(tabId)
    if (!hit) return
    const { ws } = hit
    const items: (MenuItemConstructorOptions | MenuItem)[] = []
    if (p.linkURL && isWebUrl(p.linkURL)) {
      items.push(
        {
          label: tr('page.openLinkNewTab'),
          click: () => this.openTab(ws, p.linkURL, { activate: false, after: tabId }),
        },
        { label: tr('page.copyLinkAddress'), click: () => clipboard.writeText(p.linkURL) },
        { label: tr('page.saveLink'), click: () => wc.downloadURL(p.linkURL) },
        { type: 'separator' },
      )
    }
    if (p.mediaType === 'image' && p.srcURL && isWebUrl(p.srcURL)) {
      items.push(
        { label: tr('page.openImageNewTab'), click: () => this.openTab(ws, p.srcURL, { after: tabId }) },
        { label: tr('page.copyImage'), click: () => wc.copyImageAt(p.x, p.y) },
        { label: tr('page.saveImage'), click: () => wc.downloadURL(p.srcURL) },
        { type: 'separator' },
      )
    }
    const selection = p.selectionText.trim()
    if (p.isEditable) {
      items.push(
        { label: tr('edit.cut'), role: 'cut', enabled: p.editFlags.canCut },
        { label: tr('edit.copy'), role: 'copy', enabled: p.editFlags.canCopy },
        { label: tr('edit.paste'), role: 'paste', enabled: p.editFlags.canPaste },
        { label: tr('edit.selectAll'), role: 'selectAll' },
        { type: 'separator' },
      )
    } else if (selection) {
      const short = selection.length > 30 ? selection.slice(0, 30) + '…' : selection
      items.push(
        { label: tr('edit.copy'), role: 'copy' },
        {
          label: menuLabel(tr('page.search', { text: short })),
          click: () => this.openTab(ws, searchUrl(selection.slice(0, 500)), { after: tabId }),
        },
        { type: 'separator' },
      )
    }
    // Items added by extensions (chrome.contextMenus).
    const fromExtensions = this.extensions.menuItems(wc, p)
    if (fromExtensions.length) items.push(...fromExtensions, { type: 'separator' })
    items.push(
      { label: tr('nav.back'), enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
      {
        label: tr('nav.forward'),
        enabled: wc.navigationHistory.canGoForward(),
        click: () => wc.navigationHistory.goForward(),
      },
      { label: tr('nav.reload'), click: () => wc.reload() },
      { type: 'separator' },
      { label: tr('page.inspect'), click: () => wc.inspectElement(p.x, p.y) },
    )
    this.popup(items)
  }
}
