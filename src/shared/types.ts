// Типи, спільні для головного процесу та інтерфейсу.

import type { Lang, LangSetting, MessageKey } from './i18n'

export interface Tab {
  id: string
  url: string
  title: string
  /** Фавіконка як data: URL (інтерфейс сам нічого не завантажує з мережі). */
  favicon: string | null
  pinned: boolean
  /** Адреса, до якої повертається закріплена вкладка після вивантаження. */
  pinnedUrl?: string
}

/** Дозволи, про які ми питаємо користувача. */
export type PermissionKey = 'camera' | 'microphone' | 'geolocation' | 'notifications' | 'clipboard-read' | 'midi'

export const PERMISSION_KEYS: readonly PermissionKey[] = ['camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read', 'midi']

/** Translation key of a permission's name (perm.camera, …). */
export const permissionMessage = (key: PermissionKey): MessageKey => `perm.${key}`

/** Translation key of a permission's short name (permName.camera, …), e.g. for menus. */
export const permissionName = (key: PermissionKey): MessageKey => `permName.${key}`

/** Збережені рішення одного сайту. */
export type SitePermissions = Partial<Record<PermissionKey, 'allow' | 'deny'>>

/** Запит дозволу, що чекає на відповідь користувача. */
export interface PermissionPrompt {
  id: string
  tabId: string
  /** Хто просить: origin, наприклад https://meet.google.com */
  origin: string
  keys: PermissionKey[]
}

export interface Workspace {
  id: string
  name: string
  color: string
  activeTabId: string | null
  tabs: Tab[]
  /** origin → збережені рішення щодо дозволів (окремо для кожного простору). */
  permissions: Record<string, SitePermissions>
  /** Розділення: групи вкладок, показаних поруч. */
  splits: Split[]
  /**
   * Тимчасовий простір: сесія лише в пам'яті, на диск не зберігається, усе стирається
   * при закритті простору або браузера.
   */
  temporary?: boolean
}

/** Найвужча панель розділення — частка його ширини. */
export const SPLIT_MIN_SHARE = 0.15

/** Розділення (split view): 2–3 вкладки поруч зліва направо. */
export interface Split {
  id: string
  /** Вкладки зліва направо. */
  tabs: string[]
  /** Частки ширини (сума — 1), по одній на вкладку. */
  sizes: number[]
}

/** Панель розділення на екрані (координати у вікні) — для рамки активної панелі й розділювачів. */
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

/** Те, що зберігається на диску між запусками. */
export type DnsProvider = 'quad9' | 'mullvad' | 'cloudflare' | 'system'

export const DNS_PROVIDERS: readonly DnsProvider[] = ['quad9', 'mullvad', 'cloudflare', 'system']

/** Provider names; 'system' has no brand and is translated (dns.system). */
export const DNS_NAMES: Record<Exclude<DnsProvider, 'system'>, string> = {
  quad9: 'Quad9',
  mullvad: 'Mullvad',
  cloudflare: 'Cloudflare',
}

export interface PersistedState {
  version: 1
  activeWorkspaceId: string
  sidebarHidden: boolean
  workspaces: Workspace[]
  /** Сайти, де блокування реклами вимкнене (хост без www.; покриває й піддомени). */
  adblockAllowlist: string[]
  /** Сервер для зашифрованого DNS (див. main/dns.ts). */
  dns: DnsProvider
  downloads: DownloadSettings
  /** Interface language; 'system' follows Windows. */
  language: LangSetting
  window?: WindowBounds
  windowMaximized?: boolean
}

/** Те, що головний процес надсилає інтерфейсу. */
export interface UiState {
  activeWorkspaceId: string
  sidebarHidden: boolean
  /** Панель тимчасово показана, хоча вона прихована. */
  peek: boolean
  workspaces: Workspace[]
  /** Запити дозволів, що чекають на відповідь. */
  prompts: PermissionPrompt[]
  /** Завантаження цього запуску (новіші першими). */
  downloads: DownloadInfo[]
  /**
   * Сесія (partition) активного простору для кнопок розширень; null — кнопок немає
   * (розширень не встановлено або простір тимчасовий).
   */
  extensionsPartition: string | null
  /** Resolved interface language. */
  lang: Lang
  /** Картка «є нова версія» в бічній панелі; null — показувати нічого. */
  update: UpdateState | null
  runtime: {
    loading: string[]
    loaded: string[]
    canGoBack: boolean
    canGoForward: boolean
    maximized: boolean
    /** tabId → скільки унікальних адрес заблоковано на поточній сторінці вкладки */
    blocked: Record<string, number>
    /** Блокування вимкнене для сайту активної вкладки */
    adblockOff: boolean
    /** Панелі розділення активної вкладки (порожньо — розділення немає). */
    panes: PaneRect[]
  }
}

/**
 * Самооновлення (GitHub Releases). Нічого не завантажується й не встановлюється без
 * «Оновити» від користувача.
 * - unsupported — Nook запущено з коду, а не встановлено;
 * - unconfigured — збірка без адреси випусків (publish в electron-builder.yml);
 * - idle — ще не перевіряли; latest — новішої версії немає.
 */
export type UpdateStatus = 'unsupported' | 'unconfigured' | 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error'

export interface UpdateState {
  status: UpdateStatus
  /** Версія, що працює зараз. */
  current: string
  /** Знайдена новіша версія (або null). */
  version: string | null
  /** Відсотки завантаження (0–100). */
  percent: number
  error: string | null
  /** Коли перевіряли востаннє (мс), null — ще ні. */
  checkedAt: number | null
}

/** Куди зберігати завантаження. */
export interface DownloadSettings {
  /** true — щоразу питати (діалог «Зберегти як»). */
  ask: boolean
  /** Папка для збереження; null — системна «Завантаження». */
  dir: string | null
}

export type SettingsSection = 'general' | 'privacy' | 'downloads' | 'extensions'

/** Встановлене розширення (для списку в налаштуваннях). */
export interface ExtensionInfo {
  id: string
  name: string
  version: string
  description: string
  /** Іконка як data: URL. */
  icon: string | null
}

/** Чи Nook — браузер за замовчуванням; 'unavailable' — запуск із коду (Nook не встановлений). */
export type DefaultBrowserStatus = 'yes' | 'no' | 'unavailable'

/** Те, що головний процес надсилає вікну налаштувань. */
export interface SettingsState {
  /** Розділ, на якому відкрити вікно; застосовується лише з новим openSeq. */
  section: SettingsSection
  openSeq: number
  dns: DnsProvider
  downloads: DownloadSettings
  /** Системна папка «Завантаження» (показуємо, коли своя не вибрана). */
  systemDownloadsDir: string
  /** Вибраної папки немає на диску: Nook питатиме, куди зберегти. */
  downloadsDirMissing: boolean
  defaultBrowser: DefaultBrowserStatus
  extensions: ExtensionInfo[]
  update: UpdateState
  language: LangSetting
  lang: Lang
  /** The language 'system' resolves to. */
  systemLang: Lang
}

/** Завантаження файлу. Живе лише в пам'яті: історія завантажень на диск не пишеться. */
export interface DownloadInfo {
  id: string
  filename: string
  /** Байт отримано / усього (0 — сервер не повідомив розмір). */
  received: number
  total: number
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted'
}

/** Команди інтерфейсу до головного процесу. */
export type Command =
  | { type: 'ready' }
  | { type: 'navigate'; input: string }
  | { type: 'newTab'; input: string }
  | { type: 'activateTab'; tabId: string }
  | { type: 'closeTab'; tabId: string }
  | { type: 'clearTabs' }
  | { type: 'moveTab'; tabId: string; pinned: boolean; index: number }
  | { type: 'tabMenu'; tabId: string }
  /** Ctrl+клік: показати вкладку поруч з активною (розділення). */
  | { type: 'splitTab'; tabId: string }
  | { type: 'resizeSplit'; splitId: string; sizes: number[] }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'reload' }
  | { type: 'switchWorkspace'; id: string }
  | { type: 'addWorkspace'; temporary?: boolean }
  | { type: 'renameWorkspace'; id: string; name: string }
  | { type: 'workspaceMenu'; id: string }
  | { type: 'shieldMenu' }
  | { type: 'permissionDecision'; id: string; allow: boolean; remember: boolean }
  | { type: 'toggleSidebar' }
  | { type: 'peek'; on: boolean }
  | { type: 'window'; action: 'minimize' | 'maximize' | 'close' }
  /** Пошук на сторінці: новий текст (dir не задано) або наступний/попередній збіг. */
  | { type: 'find'; text: string; dir?: 1 | -1 }
  | { type: 'findClose' }
  /** Палітра: вибрано вкладку, дію (id) або «відкрити» (id — введений текст). */
  | { type: 'paletteRun'; kind: 'tab' | 'action' | 'open'; id: string }
  | { type: 'paletteClose' }
  | { type: 'download'; id: string; action: 'open' | 'show' | 'cancel' }
  | { type: 'downloadsClear' }
  /** Відкрити вікно налаштувань (з головного вікна чи палітри). */
  | { type: 'openSettings'; section?: SettingsSection }
  // Команди вікна налаштувань:
  | { type: 'settingsReady' }
  | { type: 'setDns'; provider: DnsProvider }
  | { type: 'setDownloadsAsk'; ask: boolean }
  | { type: 'chooseDownloadsDir' }
  | { type: 'resetDownloadsDir' }
  | { type: 'closeSettings' }
  | { type: 'removeExtension'; id: string }
  /** Відкрити Chrome Web Store у вкладці. */
  | { type: 'openWebStore' }
  /** Відкрити «Програми за замовчуванням» у Параметрах Windows. */
  | { type: 'makeDefaultBrowser' }
  | { type: 'setLanguage'; language: LangSetting }
  /** Перевірити оновлення зараз (налаштування). */
  | { type: 'updateCheck' }
  /** Завантажити знайдену версію й перезапуститися в неї (бічна панель, налаштування). */
  | { type: 'updateInstall' }
  /** Сховати картку оновлення до наступної версії (бічна панель). */
  | { type: 'updateDismiss' }
  // Команди міні-вікна (стосуються лише того міні-вікна, з якого прийшли):
  | { type: 'miniReady' }
  | { type: 'miniNavigate'; input: string }
  | { type: 'miniBack' }
  | { type: 'miniReload' }
  | { type: 'miniCopy' }
  | { type: 'miniToSpace' }
  /** Меню «У який простір»; x, y — де його показати (під кнопкою). */
  | { type: 'miniSpaceMenu'; x: number; y: number }
  | { type: 'miniClose' }

/**
 * Стан міні-вікна для його верхньої смуги. Міні-вікно — окреме маленьке вікно для
 * посилань ззовні: сайт у сесії простору, який був активним, коли вікно відкрилося.
 */
export interface MiniState {
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  /** Простір, чиї cookies бачить сайт і куди його перенесе «У простір». */
  workspace: { name: string; color: string }
  /** Збільшується, коли треба поставити фокус в адресу (вікно відкрили порожнім). */
  focusSeq: number
  lang: Lang
}

/** Вкладка в палітрі команд (з усіх просторів). */
export interface PaletteTab {
  id: string
  title: string
  url: string
  favicon: string | null
  wsName: string
  wsColor: string
  /** Вкладка з активного простору (показуємо вище). */
  here: boolean
}

/** Дія в палітрі команд. */
export interface PaletteAction {
  id: string
  label: string
  /** Сполучення клавіш, якщо є. */
  hint?: string
  /** Додаткові слова для пошуку. */
  keywords?: string
}

/** Що показує верхній шар над сторінкою (overlay.html). */
export type OverlayState =
  | { mode: 'find'; query: string; active: number; total: number; /** виділити текст у полі */ select?: boolean }
  | { mode: 'palette'; tabs: PaletteTab[]; actions: PaletteAction[]; /** номер відкриття: скидає поле */ seq: number }
  | { mode: null }

/** What the overlay page receives: the state plus the interface language. */
export type OverlayMessage = OverlayState & { lang: Lang }

export type AddressMode = 'new' | 'edit'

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
