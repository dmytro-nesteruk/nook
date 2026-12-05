// Розширення Chrome (з Chrome Web Store).
//
// Electron уміє завантажувати розширення, але не знає про вкладки, кнопки розширень і магазин.
// Це додають дві бібліотеки:
//   electron-chrome-extensions — chrome.tabs, chrome.windows, кнопки й спливні вікна розширень;
//   electron-chrome-web-store  — кнопка «Додати в Chrome» у магазині та оновлення розширень.
//
// Розширення працює лише в тій сесії, куди його завантажили, а в Nook кожен простір — окрема
// сесія. Тож файли розширення на диску одні (userData/Extensions), а завантажуємо їх у кожен
// постійний простір, і кожен простір має власну копію даних розширення (входи, налаштування).
// У тимчасовий простір розширення не потрапляють: Electron не підтримує їх у сесіях без диска.
import { join } from 'node:path'
import { app, nativeImage, session } from 'electron'
import type { BaseWindow, ContextMenuParams, MenuItem, Session, WebContents } from 'electron'
import type { ExtensionInfo } from '../shared/types'
import { ElectronChromeExtensions } from 'electron-chrome-extensions'
import { installChromeWebStore, installExtension, uninstallExtension } from 'electron-chrome-web-store'

export interface InstallRequest {
  name: string
  /** Розширення просить доступ до всіх сайтів (читати й змінювати їхні сторінки). */
  allSites: boolean
}

/** Що розширенням потрібно від браузера. */
export interface ExtensionsHost {
  /** chrome.tabs.create / chrome.windows.create: нова вкладка в просторі цієї сесії. */
  createTab(ses: Session, url: string | undefined, active: boolean): [WebContents, BaseWindow] | null
  selectTab(tab: WebContents): void
  removeTab(tab: WebContents): void
  /** Запитати користувача перед встановленням із магазину. */
  confirmInstall(request: InstallRequest): Promise<boolean>
  /** Набір розширень змінився (оновити кнопки в інтерфейсі). */
  changed(): void
}

export class Extensions {
  /** Сесія → готовність (розширення з диска завантажені). */
  private readonly sessions = new Map<Session, Promise<void>>()
  /** Сесії, в яких розширення вже завантажені: лише туди поширюємо щойно встановлені. */
  private readonly loaded = new Set<Session>()
  private updaterStarted = false
  /** Сесія → вкладка, яку Nook зараз показує активною (див. addTab). */
  private readonly active = new Map<Session, WebContents>()
  /** Поки Nook сам додає чи вибирає вкладку, «вибір» від бібліотеки не передаємо назад. */
  private quiet = false
  private readonly path = join(app.getPath('userData'), 'Extensions')

  constructor(private readonly host: ExtensionsHost) {
    // Іконки кнопок розширень інтерфейс бере за адресами crx:// у своїй (типовій) сесії.
    ElectronChromeExtensions.handleCRXProtocol(session.defaultSession)
  }

  /**
   * Вмикає розширення в сесії простору й завантажує встановлені. Чекати варто до першої
   * сторінки: інакше на ній не буде скриптів розширень (наприклад, автозаповнення паролів).
   */
  attach(ses: Session): Promise<void> {
    const existing = this.sessions.get(ses)
    if (existing) return existing

    const host = this.host
    new ElectronChromeExtensions({
      session: ses,
      async createTab(details) {
        const created = host.createTab(ses, details.url, details.active !== false)
        if (!created) throw new Error('Nook: не вдалося відкрити вкладку')
        return created
      },
      // Вікна розширень (наприклад, «відкріпити» Bitwarden) поки відкриваємо вкладкою.
      async createWindow(details) {
        const url = Array.isArray(details.url) ? details.url[0] : details.url
        const created = host.createTab(ses, url, true)
        if (!created) throw new Error('Nook: не вдалося відкрити вікно')
        return created[1]
      },
      // Сюди приходить і chrome.tabs.update({ active: true }) від розширення (це передаємо),
      // і власні рішення бібліотеки, коли Nook додає чи вибирає вкладку (їх глушимо).
      selectTab: (tab) => {
        if (!this.quiet) host.selectTab(tab)
      },
      removeTab: (tab) => host.removeTab(tab),
    })

    // Встановили в одному просторі — завантажуємо і в інші.
    ses.extensions.on('extension-loaded', (_e, ext) => {
      this.spread(ext.id, ses)
      host.changed()
    })
    ses.extensions.on('extension-unloaded', () => host.changed())

    const ready = installChromeWebStore({
      session: ses,
      extensionsPath: this.path,
      // Оновлення (перевірка щокілька годин) — одне на всю програму: файли на диску спільні.
      autoUpdate: !this.updaterStarted,
      beforeInstall: async (details) => ({
        action: (await host.confirmInstall({
          name: details.localizedName,
          allSites: requestsAllSites(details.manifest),
        }))
          ? 'allow'
          : 'deny',
      }),
    })
      .catch((err) => console.warn('Розширення: не вдалося завантажити', err))
      .then(() => {
        this.loaded.add(ses)
        host.changed()
      })
    this.updaterStarted = true
    this.sessions.set(ses, ready)
    return ready
  }

  /** Повідомляє розширенням про нову вкладку (для chrome.tabs). */
  /**
   * Бібліотека вважає кожну додану вкладку активною. Фонова вкладка не має ставати активною
   * ні в Nook, ні для розширень: після додавання повертаємо їм справжню активну.
   */
  addTab(tab: WebContents, window: BaseWindow): void {
    const ext = ElectronChromeExtensions.fromSession(tab.session)
    if (!ext) return
    this.silently(() => {
      ext.addTab(tab, window)
      const active = this.active.get(tab.session)
      if (active && active !== tab && !active.isDestroyed()) ext.selectTab(active)
    })
  }

  selectTab(tab: WebContents): void {
    if (tab.isDestroyed()) return
    this.active.set(tab.session, tab)
    this.silently(() => ElectronChromeExtensions.fromSession(tab.session)?.selectTab(tab))
  }

  private silently(fn: () => void): void {
    this.quiet = true
    try {
      fn()
    } finally {
      this.quiet = false
    }
  }

  removeTab(tab: WebContents): void {
    if (!tab.isDestroyed()) ElectronChromeExtensions.fromSession(tab.session)?.removeTab(tab)
  }

  /** Список для налаштувань: назва, версія, опис, іконка. */
  info(): ExtensionInfo[] {
    return this.list().map((ext) => {
      const description = String(ext.manifest.description ?? '')
      return {
        id: ext.id,
        name: ext.name,
        version: ext.version,
        // Неперекладений ключ (__MSG_…__) не показуємо.
        description: description.startsWith('__MSG_') ? '' : description.slice(0, 200),
        icon: this.icon(ext),
      }
    })
  }

  /** Пункти контекстного меню, які додали розширення (chrome.contextMenus). */
  menuItems(tab: WebContents, params: ContextMenuParams): MenuItem[] {
    return ElectronChromeExtensions.fromSession(tab.session)?.getContextMenuItems(tab, params) ?? []
  }

  private readonly icons = new Map<string, string | null>()

  /** Іконка розширення з manifest.icons (найменша не менша за 32 px), як data: URL. */
  private icon(ext: Electron.Extension): string | null {
    const key = `${ext.id}@${ext.version}`
    const cached = this.icons.get(key)
    if (cached !== undefined) return cached
    const icons = (ext.manifest.icons ?? {}) as Record<string, string>
    const sizes = Object.keys(icons).map(Number).sort((a, b) => a - b)
    const size = sizes.find((s) => s >= 32) ?? sizes.at(-1)
    let url: string | null = null
    if (size) {
      const image = nativeImage.createFromPath(join(ext.path, icons[String(size)]))
      if (!image.isEmpty()) url = image.resize({ width: 32, height: 32, quality: 'best' }).toDataURL()
    }
    this.icons.set(key, url)
    return url
  }

  /** Встановлені розширення (однакові в усіх просторах). */
  list(): Electron.Extension[] {
    const first = [...this.loaded][0]
    return first ? first.extensions.getAllExtensions() : []
  }

  /** Видаляє розширення з усіх просторів і з диска. */
  async uninstall(id: string): Promise<void> {
    for (const ses of this.sessions.keys()) {
      if (ses.extensions.getExtension(id)) ses.extensions.removeExtension(id)
    }
    const any = [...this.sessions.keys()][0]
    if (any) await uninstallExtension(id, { session: any, extensionsPath: this.path })
  }

  private spread(id: string, from: Session): void {
    for (const ses of this.loaded) {
      if (ses === from || ses.extensions.getExtension(id)) continue
      // Файли вже на диску: installExtension лише завантажить їх у цю сесію.
      void installExtension(id, { session: ses, extensionsPath: this.path }).catch((err) =>
        console.warn(`Розширення ${id}: не вдалося завантажити в простір`, err),
      )
    }
  }
}

/** Чи просить розширення доступ до всіх сайтів (<all_urls>, *://*\/* тощо). */
function requestsAllSites(manifest: chrome.runtime.Manifest): boolean {
  const m = manifest as { host_permissions?: string[]; permissions?: string[]; content_scripts?: { matches?: string[] }[] }
  const patterns = [
    ...(m.host_permissions ?? []),
    ...(m.permissions ?? []),
    ...(m.content_scripts ?? []).flatMap((c) => c.matches ?? []),
  ]
  return patterns.some((p) => p === '<all_urls>' || /^(\*|https?):\/\/\*\//.test(p))
}
