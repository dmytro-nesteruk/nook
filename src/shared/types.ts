// Types shared between the main process and the UI.
import type { Lang, LangSetting, MessageKey } from './i18n'
import type { SpaceIcon } from './space-icons'
import type { WhatsNewEntry } from './whatsnew'

export interface Tab {
  id: string
  url: string
  title: string
  /** Favicon as a data: URL (the UI itself loads nothing from the network). */
  favicon: string | null
  pinned: boolean
  /** The address a pinned tab returns to after being unloaded. */
  pinnedUrl?: string
  /** The folder of a pinned tab (none: the top level of the pinned section). */
  folderId?: string
  /** When the tab was last on screen (ms): auto-archive counts from it (main/archive.ts). */
  lastSeen?: number
}

/** Auto-archive: how long an unpinned tab may stay unseen before it is archived (main/archive.ts). */
export const ARCHIVE_AFTER = ['12h', '24h', '7d', '30d', 'never'] as const
export type ArchiveAfter = (typeof ARCHIVE_AFTER)[number]

/** A tab that was archived: enough to bring it back. */
export interface ArchivedTab {
  id: string
  url: string
  title: string
  favicon: string | null
  /** The space it was in (it returns there, if the space still exists). */
  wsId: string
  /** When it was archived (ms). */
  archivedAt: number
}

/** A folder in the pinned section (src/main/folders.ts). */
export interface Folder {
  id: string
  name: string
  /** The folder it is in; null — the top level. */
  parentId: string | null
  collapsed: boolean
}

/** Permissions we ask the user about. */
export type PermissionKey = 'camera' | 'microphone' | 'geolocation' | 'notifications' | 'clipboard-read' | 'midi'

export const PERMISSION_KEYS: readonly PermissionKey[] = [
  'camera',
  'microphone',
  'geolocation',
  'notifications',
  'clipboard-read',
  'midi',
]

/** Translation key of a permission's name (perm.camera, …). */
export const permissionMessage = (key: PermissionKey): MessageKey => `perm.${key}`

/** Translation key of a permission's short name (permName.camera, …), e.g. for menus. */
export const permissionName = (key: PermissionKey): MessageKey => `permName.${key}`

/** Saved decisions for one site. */
export type SitePermissions = Partial<Record<PermissionKey, 'allow' | 'deny'>>

/** A permission request waiting for the user's answer. */
export interface PermissionPrompt {
  id: string
  tabId: string
  /** Who is asking: the origin, e.g. https://meet.google.com */
  origin: string
  keys: PermissionKey[]
}

/**
 * A profile, as in Arc: one browser session (cookies, site storage, cache, logins, extensions)
 * shared by the spaces that use it, and the site permissions decided in it. A tab moves between
 * spaces of one profile as it is; to another profile's space it is loaded anew. A profile lives as
 * long as a space uses it: with the last one its data is deleted.
 */
export interface Profile {
  /**
   * Also its session's name (main/browser.ts, partitionFor). A profile made from a space of the time
   * before profiles has that space's id: its data stays where it was.
   */
  id: string
  name: string
  /** origin → saved permission decisions. */
  permissions: Record<string, SitePermissions>
  /** The temporary space's: in memory only, gone with the space. */
  temporary?: boolean
}

export interface Workspace {
  id: string
  name: string
  color: string
  activeTabId: string | null
  tabs: Tab[]
  /** Its profile (Profile.id): whose cookies and permissions its tabs have. */
  profileId: string
  /** Split views: groups of tabs shown side by side. */
  splits: Split[]
  /**
   * A gradient of 2–3 colors (#rrggbb) for the window background, as in Arc; colors[0] is `color`.
   * None: the plain `color`. `color` alone is the accent everywhere else (frames, marks, buttons).
   */
  colors?: string[]
  /** How strongly the color tints the window background (TINT_MIN..TINT_MAX); none: TINT_DEFAULT. */
  tint?: number
  /**
   * How see-through the window background is (0..GLASS_MAX): the desktop shows through it, blurred by
   * the system (Windows 11: acrylic, macOS: vibrancy). None: opaque.
   */
  glass?: number
  /** Film grain over the window background (0..1). None: smooth. */
  grain?: number
  /** Windows: the see-through background is Mica (tinted by the wallpaper) instead of acrylic (the windows behind, blurred). */
  mica?: true
  /** The sidebar's controls look like frosted glass: a light rim, a sheen, the background blurred under them. */
  frost?: true
  /** Icon (SPACE_ICONS in space-icons.ts); none: the first letter of the name. */
  icon?: SpaceIcon
  /** Folders of the pinned section. */
  folders: Folder[]
  /** Order of folders and pinned tabs among their siblings (folders.ts). */
  pinnedOrder: string[]
  /**
   * Temporary space: the session lives only in memory, nothing is saved to disk, everything is wiped
   * when the space or the browser is closed.
   */
  temporary?: boolean
}

/** The narrowest split view pane, as a fraction of its width. */
export const SPLIT_MIN_SHARE = 0.15

/** Split view: 2–3 tabs side by side, left to right. */
export interface Split {
  id: string
  /** Tabs from left to right. */
  tabs: string[]
  /** Width fractions (summing to 1), one per tab. */
  sizes: number[]
}

/** A split view pane on screen (window coordinates), for the active pane's frame and the dividers. */
export interface PaneRect {
  tabId: string
  x: number
  y: number
  width: number
  height: number
}

export interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

/** What is saved to disk between launches. */
export type DnsProvider = 'quad9' | 'mullvad' | 'cloudflare' | 'system'

export const DNS_PROVIDERS: readonly DnsProvider[] = ['quad9', 'mullvad', 'cloudflare', 'system']

/**
 * Tracking protections (main/protection.ts), each one can be turned off in settings; a site in the
 * shield's exceptions has them all off, as well as ad blocking.
 * - cleanLinks: tracking parameters (utm_*, fbclid, gclid…) are removed from addresses.
 * - thirdPartyCookies: cookies of other sites embedded in a page are blocked.
 * - clientHints: the detailed client hints (exact OS version, CPU architecture, device model) aren't sent.
 * - fingerprint: canvas, WebGL and audio get site-specific noise; hardware details are generic.
 */
export const PROTECTIONS = ['cleanLinks', 'thirdPartyCookies', 'clientHints', 'fingerprint'] as const
export type Protection = (typeof PROTECTIONS)[number]
export type Protections = Record<Protection, boolean>
export const PROTECTIONS_DEFAULT: Protections = {
  cleanLinks: true,
  thirdPartyCookies: true,
  clientHints: true,
  fingerprint: true,
}

/** Provider names; 'system' has no brand and is translated (dns.system). */
export const DNS_NAMES: Record<Exclude<DnsProvider, 'system'>, string> = {
  quad9: 'Quad9',
  mullvad: 'Mullvad',
  cloudflare: 'Cloudflare',
}

/** Sidebar width: by default and the limits of resizing it (px). */
export const SIDEBAR_WIDTH = 260
export const SIDEBAR_MIN = 200
export const SIDEBAR_MAX = 480
/** How long the sidebar slides in/out (ms); the UI and the main process animate in step. */
export const SIDEBAR_SLIDE_MS = 180

export interface PersistedState {
  version: 1
  activeWorkspaceId: string
  sidebarHidden: boolean
  sidebarWidth: number
  workspaces: Workspace[]
  /** The profiles of the spaces (each used by at least one). */
  profiles: Profile[]
  /** Sites where ad blocking is disabled (host without www.; also covers subdomains). */
  adblockAllowlist: string[]
  /** Server for encrypted DNS (see main/dns.ts). */
  dns: DnsProvider
  protection: Protections
  downloads: DownloadSettings
  archiveAfter: ArchiveAfter
  /** The welcome screen was shown (main/intro.ts): only a brand-new profile hasn't seen it. */
  welcomed: boolean
  /** The version whose "What's new" was seen (shared/whatsnew.ts); none: a profile from before it. */
  seenVersion?: string
  /** Interface language; 'system' follows Windows. */
  language: LangSetting
  window?: WindowBounds
  windowMaximized?: boolean
}

/** What the main process sends to the UI. */
export interface UiState {
  activeWorkspaceId: string
  sidebarHidden: boolean
  sidebarWidth: number
  /** The system asks for less motion: the sidebar doesn't slide. */
  reducedMotion: boolean
  /** The system can blur what is behind the window (Windows 11 22H2+, macOS): the transparency slider. */
  canGlass: boolean
  /** Windows 11: the see-through background may be Mica too. */
  canMica: boolean
  /** The sidebar is temporarily shown even though it is hidden. */
  peek: boolean
  workspaces: Workspace[]
  /** Permission requests waiting for an answer. */
  prompts: PermissionPrompt[]
  /** Downloads from this launch (newest first). */
  downloads: DownloadInfo[]
  /**
   * Session (partition) of the active space for the extension buttons; null means no buttons
   * (no extensions installed, or the space is temporary).
   */
  extensionsPartition: string | null
  /** Resolved interface language. */
  lang: Lang
  /** The "new version available" card in the sidebar; null means show nothing. */
  update: UpdateState | null
  /** The "What's new in Nook X" card in the sidebar: the version, or null (nothing new to tell). */
  whatsNew: string | null
  runtime: {
    loading: string[]
    loaded: string[]
    canGoBack: boolean
    canGoForward: boolean
    maximized: boolean
    /** tabId → how many unique addresses were blocked on the tab's current page */
    blocked: Record<string, number>
    /** Blocking is disabled for the active tab's site */
    adblockOff: boolean
    /** The active tab's site and its saved permissions in the space's profile (the site panel); null: not a site. */
    site: { origin: string; permissions: SitePermissions } | null
    /** Split view panes of the active tab (empty means no split view). */
    panes: PaneRect[]
  }
}

/**
 * Self-update (GitHub Releases). Nothing is downloaded or installed without the user clicking
 * "Update".
 * - unsupported — Nook is running from source rather than installed;
 * - unconfigured — a build without a releases address (publish in electron-builder.yml);
 * - idle — not checked yet; latest — there is no newer version.
 */
export type UpdateStatus =
  'unsupported' | 'unconfigured' | 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error'

export interface UpdateState {
  status: UpdateStatus
  /** The version running now. */
  current: string
  /** The newer version found (or null). */
  version: string | null
  /** Download progress in percent (0–100). */
  percent: number
  error: string | null
  /** When it was last checked (ms); null means never. */
  checkedAt: number | null
}

/** Where to save downloads. */
export interface DownloadSettings {
  /** true means ask every time (the "Save as" dialog). */
  ask: boolean
  /** Folder to save to; null means the system "Downloads" folder. */
  dir: string | null
}

export type SettingsSection = 'general' | 'privacy' | 'downloads' | 'extensions'

/** An installed extension (for the list in settings). */
export interface ExtensionInfo {
  id: string
  name: string
  version: string
  description: string
  /** Icon as a data: URL. */
  icon: string | null
}

/** Whether Nook is the default browser; 'unavailable' means running from source (Nook is not installed). */
export type DefaultBrowserStatus = 'yes' | 'no' | 'unavailable'

/** What the main process sends to the settings window. */
export interface SettingsState {
  /** The section to open the window on; applied only with a new openSeq. */
  section: SettingsSection
  openSeq: number
  dns: DnsProvider
  protection: Protections
  downloads: DownloadSettings
  archiveAfter: ArchiveAfter
  /** How many tabs are in the archive. */
  archived: number
  /** The system "Downloads" folder (shown when no custom folder is chosen). */
  systemDownloadsDir: string
  /** The chosen folder doesn't exist on disk: Nook will ask where to save. */
  downloadsDirMissing: boolean
  defaultBrowser: DefaultBrowserStatus
  extensions: ExtensionInfo[]
  update: UpdateState
  language: LangSetting
  lang: Lang
  /** The language 'system' resolves to. */
  systemLang: Lang
  arc: ArcImportState
}

/** An Arc space as the settings window shows it before importing (main/arc-import.ts). */
export interface ArcSpaceSummary {
  id: string
  title: string
  /** The nearest Nook color. */
  color: string
  pinned: number
  folders: number
  /** Open (not pinned) tabs. */
  unpinned: number
}

/** Import from Arc: nothing yet, a file that isn't Arc's, what was found in it, or done. */
export type ArcImportState =
  | { status: 'idle' }
  | { status: 'error' }
  | { status: 'preview'; file: string; spaces: ArcSpaceSummary[] }
  | { status: 'done'; spaces: number; tabs: number }

/** A file download. Lives only in memory: download history is never written to disk. */
export interface DownloadInfo {
  id: string
  filename: string
  /** Bytes received / total (0 means the server didn't report the size). */
  received: number
  total: number
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted'
}

/** Commands from the UI to the main process. */
/** What the site panel (AddressBar.svelte, the button beside the shield) can do with the active tab. */
export const SITE_ACTIONS = ['pin', 'screenshot', 'copyLink', 'find', 'protection'] as const
export type SiteAction = (typeof SITE_ACTIONS)[number]

export type Command =
  | { type: 'ready' }
  | { type: 'navigate'; input: string }
  | { type: 'newTab'; input: string }
  | { type: 'activateTab'; tabId: string }
  | { type: 'closeTab'; tabId: string }
  | { type: 'clearTabs' }
  | { type: 'moveTab'; tabId: string; pinned: boolean; index: number }
  | { type: 'tabMenu'; tabId: string }
  /** Ctrl+click: show the tab next to the active one (split view). */
  | { type: 'splitTab'; tabId: string }
  /** A new folder in parentId (null — the top level); tabId, if given, goes into it. */
  | { type: 'folderNew'; parentId: string | null; tabId?: string }
  | { type: 'folderRename'; id: string; name: string }
  | { type: 'folderToggle'; id: string }
  | { type: 'folderMenu'; id: string }
  /** Drag and drop in the pinned section: a folder or tab goes into parentId before beforeId (null — at the end). */
  | { type: 'pinnedMove'; id: string; parentId: string | null; beforeId: string | null }
  /** Right click on an empty spot of the pinned section. */
  | { type: 'pinnedMenu' }
  /** A tab started (tabId) or stopped (null) being dragged in the list: drop zones over the page. */
  | { type: 'tabDrag'; tabId: string | null }
  /** Overlay: the dragged tab was dropped on the left or right half of the pane targetId. */
  | { type: 'dropTab'; tabId: string; targetId: string; side: 'left' | 'right' }
  | { type: 'resizeSplit'; splitId: string; sizes: number[] }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'reload' }
  | { type: 'switchWorkspace'; id: string }
  | { type: 'addWorkspace'; temporary?: boolean }
  | { type: 'renameWorkspace'; id: string; name: string }
  /** null: no icon (the first letter of the name). */
  | { type: 'setWorkspaceIcon'; id: string; icon: string | null }
  /** The color picker: 1–3 colors (more than one: a gradient) and the tint. */
  | {
      type: 'setWorkspaceTheme'
      id: string
      colors: string[]
      tint: number
      glass: number
      grain: number
      mica: boolean
      frost: boolean
    }
  | { type: 'workspaceMenu'; id: string }
  /** The site panel (the button beside the shield) acts on the active tab. */
  | { type: 'siteAction'; action: SiteAction }
  /** A site permission of the active tab, set in the site panel; null: no decision (the site will ask). */
  | { type: 'setPermission'; key: PermissionKey; value: 'allow' | 'deny' | null }
  | { type: 'permissionDecision'; id: string; allow: boolean; remember: boolean }
  | { type: 'toggleSidebar' }
  | { type: 'peek'; on: boolean }
  /** Dragging the sidebar's edge; done: the drag is over (save). */
  | { type: 'sidebarWidth'; width: number; done?: boolean }
  | { type: 'window'; action: 'minimize' | 'maximize' | 'close' }
  /** Find in page: new text (dir not set) or the next/previous match. */
  | { type: 'find'; text: string; dir?: 1 | -1 }
  | { type: 'findClose' }
  /** Palette: a tab, an archived tab, an action (id) or "open" (id is the entered text) was chosen. */
  | { type: 'paletteRun'; kind: 'tab' | 'archived' | 'action' | 'open'; id: string }
  | { type: 'paletteClose' }
  /** Screenshot mode (overlay, Capture.svelte): the visible part, the whole page, or an area of the page (DIP). */
  | { type: 'capture'; kind: 'visible' | 'full' | 'area'; rect?: CaptureRect }
  | { type: 'captureCancel' }
  /** Scrolling in screenshot mode goes to the page under it: the wheel (DOM deltas, pixels) or a key. */
  | { type: 'captureScroll'; x: number; y: number; dx: number; dy: number }
  | { type: 'captureKey'; key: CaptureKey }
  /** The card of the screenshot just taken (overlay, ShotCard.svelte). */
  | { type: 'shotSave' }
  | { type: 'shotClose' }
  | { type: 'download'; id: string; action: 'open' | 'show' | 'cancel' }
  | { type: 'downloadsClear' }
  /** Open the settings window (from the main window or the palette). */
  | { type: 'openSettings'; section?: SettingsSection }
  // Settings window commands:
  | { type: 'settingsReady' }
  | { type: 'setDns'; provider: DnsProvider }
  | { type: 'setProtection'; key: Protection; on: boolean }
  | { type: 'setDownloadsAsk'; ask: boolean }
  /** Auto-archive: after how long unseen tabs go to the archive; or empty the archive. */
  | { type: 'setArchiveAfter'; after: ArchiveAfter }
  | { type: 'archiveClear' }
  | { type: 'chooseDownloadsDir' }
  | { type: 'resetDownloadsDir' }
  | { type: 'closeSettings' }
  /** Import from Arc: pick StorableSidebar.json; import the chosen spaces; close the preview. */
  | { type: 'arcChoose' }
  | { type: 'arcImport'; spaceIds: string[]; unpinned: boolean }
  | { type: 'arcReset' }
  | { type: 'removeExtension'; id: string }
  /** Open the Chrome Web Store in a tab. */
  | { type: 'openWebStore' }
  /** Open "Default apps" in Windows Settings. */
  | { type: 'makeDefaultBrowser' }
  | { type: 'setLanguage'; language: LangSetting }
  /** Check for updates now (settings). */
  | { type: 'updateCheck' }
  /** Download the found version and restart into it (sidebar, settings). */
  | { type: 'updateInstall' }
  /** Hide the update card until the next version (sidebar). */
  | { type: 'updateDismiss' }
  // Welcome / What's new screen (intro.html):
  /** Close the screen: the welcome is done (or skipped), the notes are read. */
  | { type: 'introDone' }
  /** The sidebar's "What's new" card: open the notes, or hide the card until the next version. */
  | { type: 'whatsNewOpen' }
  | { type: 'whatsNewDismiss' }
  // Mini window commands (apply only to the mini window they came from):
  | { type: 'miniReady' }
  | { type: 'miniNavigate'; input: string }
  | { type: 'miniBack' }
  | { type: 'miniReload' }
  | { type: 'miniCopy' }
  | { type: 'miniToSpace' }
  /** The "To which space" menu; x, y — where to show it (below the button). */
  | { type: 'miniSpaceMenu'; x: number; y: number }
  | { type: 'miniClose' }

/**
 * Mini window state for its top bar. A mini window is a separate small window for
 * external links: the site runs in the session of the space that was active when the window opened.
 */
export interface MiniState {
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  /** The space whose cookies the site sees, and where "To space" moves it. */
  workspace: { name: string; color: string }
  /** Incremented when focus should go to the address field (the window was opened empty). */
  focusSeq: number
  lang: Lang
}

/** A tab in the command palette (from all spaces). */
export interface PaletteTab {
  id: string
  title: string
  url: string
  favicon: string | null
  wsName: string
  wsColor: string
  /** A tab from the active space (shown higher up). */
  here: boolean
}

/** An archived tab in the command palette (main/archive.ts). */
export interface PaletteArchived {
  id: string
  title: string
  url: string
  favicon: string | null
  /** Its space; empty if that space is gone (it then returns to the active one). */
  wsName: string
  wsColor: string
  archivedAt: number
}

/** An action in the command palette. */
export interface PaletteAction {
  id: string
  label: string
  /** Keyboard shortcut, if any. */
  hint?: string
  /** Extra words for search. */
  keywords?: string
}

/** What the overlay above the page shows (overlay.html). */
export type OverlayState =
  | { mode: 'find'; query: string; active: number; total: number; /** select the text in the field */ select?: boolean }
  | {
      mode: 'palette'
      tabs: PaletteTab[]
      actions: PaletteAction[]
      /** Archived tabs, newest first. */
      archived: PaletteArchived[]
      /** open counter: resets the field */
      seq: number
    }
  | {
      mode: 'drop'
      tabId: string
      /** Visible panes, relative to the overlay (the page area). */
      panes: PaneRect[]
      /** Already 3 panes: the tab can't be added (only a hint is shown). */
      full: boolean
      color: string
    }
  /** Screenshot mode over the active page; seq: open counter (resets a selection). */
  | { mode: 'capture'; seq: number }
  /** The screenshot just taken (already in the clipboard): a preview (data URL) and whether it was saved. */
  | { mode: 'shot'; preview: string; width: number; height: number; saved: boolean; seq: number }
  | { mode: null }

/** Keys that scroll the page in screenshot mode (Capture.svelte passes them on). */
export const CAPTURE_KEYS = ['PageUp', 'PageDown', 'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'Space'] as const
export type CaptureKey = (typeof CAPTURE_KEYS)[number]

/** An area of the page to take, relative to the page's view (DIP). */
export interface CaptureRect {
  x: number
  y: number
  width: number
  height: number
}

/** The welcome window or "What's new" (main/intro.ts, Intro.svelte). */
export interface IntroState {
  mode: 'welcome' | 'whatsnew'
  lang: Lang
  /** The version running now. */
  version: string
  /** The settings the welcome's steps change (the same as the settings window gets). */
  settings: Omit<SettingsState, 'section' | 'openSeq'>
  /** The active space's colors: the window's side panel is painted with them. */
  theme: SpaceTheme
  /** "What's new": the notes to show, newest first. */
  notes: WhatsNewEntry[]
}

/** A space's look: its accent, gradient, tint, grain (renderer lib/theme.ts). */
export type SpaceTheme = Pick<Workspace, 'color' | 'colors' | 'tint' | 'grain' | 'glass'>

/** The settings commands the welcome window may send too. */
export const INTRO_SETTINGS_COMMANDS = [
  'setLanguage',
  'setDns',
  'setProtection',
  'setArchiveAfter',
  'makeDefaultBrowser',
  'arcChoose',
  'arcImport',
  'arcReset',
] as const

/** What the overlay page receives: the state plus the interface language. */
export type OverlayMessage = OverlayState & { lang: Lang }

export type AddressMode = 'new' | 'edit'

/** A space's colors: at most this many (a gradient), and how strongly they tint the background. */
export const MAX_COLORS = 3
export const TINT_DEFAULT = 0.26
export const TINT_MIN = 0.1
export const TINT_MAX = 0.6
/** The most transparent a space's background may get: the sidebar's text must still read. */
export const GLASS_MAX = 0.7

export const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/**
 * The looks new spaces get, in turn (the first space of a new profile too), and the color picker's
 * presets: a two-color gradient, a
 * little stronger tint than a plain color's and a light grain, as Arc's. Each starts with a preset
 * color (COLORS), which is then the space's accent.
 */
export const SPACE_THEMES: readonly { name: MessageKey; colors: [string, string]; tint: number; grain: number }[] = [
  { name: 'theme.dusk', colors: ['#7c5cff', '#e0559f'], tint: 0.36, grain: 0.25 },
  { name: 'theme.sunset', colors: ['#ff5d6c', '#f5a524'], tint: 0.34, grain: 0.25 },
  { name: 'theme.lagoon', colors: ['#22c3b3', '#3a7bf0'], tint: 0.34, grain: 0.25 },
  { name: 'theme.apricot', colors: ['#f5a524', '#f0509a'], tint: 0.32, grain: 0.25 },
  { name: 'theme.nightSky', colors: ['#3aa8f0', '#7c5cff'], tint: 0.36, grain: 0.25 },
  { name: 'theme.flamingo', colors: ['#f0509a', '#ff8a4c'], tint: 0.34, grain: 0.25 },
  { name: 'theme.mint', colors: ['#7cc46a', '#22c3b3'], tint: 0.32, grain: 0.25 },
  { name: 'theme.slate', colors: ['#9aa0aa', '#5b7ba8'], tint: 0.36, grain: 0.25 },
]

/** The look of the n-th new space (from 0): its color and theme fields. */
export function spaceTheme(n: number): Pick<Workspace, 'color' | 'colors' | 'tint' | 'grain'> {
  const t = SPACE_THEMES[n % SPACE_THEMES.length]
  return { color: t.colors[0], colors: [...t.colors], tint: t.tint, grain: t.grain }
}

/** Preset space colors: Arc import's fallbacks and the colors' names. */
export const COLORS = [
  { key: 'color.violet', value: '#7c5cff' },
  { key: 'color.red', value: '#ff5d6c' },
  { key: 'color.teal', value: '#22c3b3' },
  { key: 'color.amber', value: '#f5a524' },
  { key: 'color.blue', value: '#3aa8f0' },
  { key: 'color.pink', value: '#f0509a' },
  { key: 'color.green', value: '#7cc46a' },
  { key: 'color.gray', value: '#9aa0aa' },
] as const

/** The page preload (preload/protect.ts) asks the main process which protections apply to its frame. */
export const FRAME_PROTECTION = 'nook:frame-protection'

export interface FrameProtection {
  /** Another site's frame: its scripts get no cookies. */
  blockCookies: boolean
  /** The detailed client hints (navigator.userAgentData) come back empty. */
  hideHints: boolean
  /**
   * Fingerprinting protection: the seed of this site's noise (the same within a site, profile and launch
   * of Nook, different across them), or null when off.
   */
  noiseSeed: number | null
}
