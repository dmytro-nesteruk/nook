// Блокування реклами і трекерів через двигун Ghostery (списки EasyList, EasyPrivacy, uBlock Origin).
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, ipcMain, net, webContents } from 'electron'
import type { Session } from 'electron'
import { ElectronBlocker } from '@ghostery/adblocker-electron'

const IPC_INJECT = '@ghostery/adblocker/inject-cosmetic-filters'
const IPC_MUTATION = '@ghostery/adblocker/is-mutation-observer-enabled'

/** Скільки вважаємо списки свіжими, перш ніж завантажити нові. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000
/** Скільки при першому запуску (ще немає кешу) чекаємо на завантаження списків. */
const FIRST_RUN_TIMEOUT_MS = 10_000

const cacheFile = (): string => join(app.getPath('userData'), 'adblock-engine.bin')

let blocker: ElectronBlocker | null = null
/** Усі сесії, яким потрібне блокування (зокрема ті, що з'явилися до готовності двигуна). */
const sessions = new Set<Session>()

/** Завантажує свіжі списки, будує двигун і зберігає його в кеш. */
async function download(): Promise<ElectronBlocker | null> {
  try {
    const fresh = await ElectronBlocker.fromPrebuiltAdsAndTracking((url) => net.fetch(url))
    await writeFile(cacheFile(), fresh.serialize())
    return fresh
  } catch (err) {
    console.warn('Не вдалося завантажити списки блокування:', err)
    return null
  }
}

async function isFresh(path: string): Promise<boolean> {
  try {
    return Date.now() - (await stat(path)).mtimeMs < MAX_AGE_MS
  } catch {
    return false
  }
}

// ---------- Винятки (сайти, де блокування вимкнене) ----------

let allowlist = new Set<string>()

export function setAllowlist(hosts: Iterable<string>): void {
  allowlist = new Set(hosts)
}

/** Запис у винятках, що покриває адресу (сам хост або батьківський домен), або null. */
export function allowlistEntry(url: string): string | null {
  let host: string
  try {
    host = new URL(url).hostname
  } catch {
    return null
  }
  for (let h = host; h; ) {
    if (allowlist.has(h)) return h
    const dot = h.indexOf('.')
    if (dot < 0) return null
    h = h.slice(dot + 1)
  }
  return null
}

/**
 * Адреса сторінки, якій належить запит. Беремо адресу вкладки, а не referrer:
 * так запити з iframe і запити без referrer теж прив'язуються до правильного сайту.
 */
function pageUrl(details: { url: string; resourceType?: string; webContentsId?: number }): string {
  if (details.resourceType === 'mainFrame') return details.url
  const wc = details.webContentsId === undefined ? undefined : webContents.fromId(details.webContentsId)
  return wc && !wc.isDestroyed() ? wc.getURL() : ''
}

// ---------- Лічильник ----------

let blockedListener: (webContentsId: number, url: string) => void = () => {}

/** Викликається для кожного заблокованого (або підміненого заглушкою) запиту. */
export function onBlocked(listener: (webContentsId: number, url: string) => void): void {
  blockedListener = listener
}

// ---------- Етапи мережевого конвеєра (їх викликає privacy.ts) ----------
//
// Electron дозволяє лише один обробник onBeforeRequest/onHeadersReceived на сесію, тому
// ними володіє privacy.ts, а звідси він викликає етапи блокування. Ghostery сам нічого
// не реєструє: enableBlockingInSession() ми не викликаємо, бо він затер би наші обробники.

type BeforeRequestDetails = Parameters<ElectronBlocker['onBeforeRequest']>[0]
type BeforeRequestCallback = Parameters<ElectronBlocker['onBeforeRequest']>[1]
type HeadersDetails = Parameters<ElectronBlocker['onHeadersReceived']>[0]
type HeadersCallback = Parameters<ElectronBlocker['onHeadersReceived']>[1]

/** Мережеві фільтри: блокує або підміняє заглушкою рекламу й трекери, рахує заблоковане. */
export function filterRequest(details: BeforeRequestDetails, callback: BeforeRequestCallback): void {
  const b = blocker
  if (!b || allowlistEntry(pageUrl(details))) return callback({})
  b.onBeforeRequest(details, (response) => {
    if ((response.cancel || response.redirectURL) && details.webContentsId !== undefined) {
      blockedListener(details.webContentsId, details.url)
    }
    callback(response)
  })
}

/** Заголовки відповіді: Ghostery додає CSP-правила зі списків до сторінок і фреймів. */
export function filterHeaders(details: HeadersDetails, callback: HeadersCallback): void {
  const b = blocker
  if (!b || allowlistEntry(pageUrl(details))) return callback({})
  b.onHeadersReceived(details, callback)
}

// ---------- Косметичні фільтри (ховають рекламні блоки на сторінці) ----------

/** Preload-скрипт Ghostery: просить у головного процесу CSS для сторінки і вставляє його. */
const COSMETIC_PRELOAD = require.resolve('@ghostery/adblocker-electron-preload')
const cosmeticSessions = new WeakSet<Session>()
let ipcReady = false

function attach(ses: Session): void {
  const b = blocker
  if (!b || cosmeticSessions.has(ses)) return
  cosmeticSessions.add(ses)
  ses.registerPreloadScript({ type: 'frame', filePath: COSMETIC_PRELOAD })
  // IPC-обробники спільні для всіх сесій, тож реєструємо їх один раз.
  if (ipcReady) return
  ipcReady = true
  ipcMain.handle(IPC_INJECT, (event, url: string, msg) => {
    if (!blocker || allowlistEntry(event.sender.getURL())) return
    return blocker.onInjectCosmeticFilters(event, url, msg)
  })
  ipcMain.handle(IPC_MUTATION, (event) => blocker?.onIsMutationObserverEnabled(event) ?? false)
}

function setBlocker(b: ElectronBlocker): void {
  blocker = b
  for (const ses of sessions) attach(ses)
}

/**
 * Готує двигун до старту браузера. Якщо є кеш, бере його одразу (захист з першої секунди),
 * а застарілий кеш оновлює у фоні: нові списки запрацюють з наступного запуску.
 */
export async function initAdblock(): Promise<void> {
  const path = cacheFile()
  const cached = await readFile(path)
    .then((buf) => ElectronBlocker.deserialize(buf))
    .catch(() => null)

  if (cached) {
    setBlocker(cached)
    if (!(await isFresh(path))) void download()
    return
  }

  // Перший запуск: чекаємо на списки, але не довше за тайм-аут. Якщо не встигли,
  // двигун підключиться до всіх сесій, щойно завантажиться.
  const pending = download().then((b) => {
    if (b && !blocker) setBlocker(b)
  })
  await Promise.race([pending, new Promise((r) => setTimeout(r, FIRST_RUN_TIMEOUT_MS))])
}

/** Вмикає косметичні фільтри в сесії (зараз або щойно двигун буде готовий). */
export function enableAdblock(ses: Session): void {
  sessions.add(ses)
  attach(ses)
}
