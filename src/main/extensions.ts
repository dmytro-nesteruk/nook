// Chrome extensions (from the Chrome Web Store).
//
// Electron can load extensions, but knows nothing about tabs, extension buttons or the store.
// Two libraries add that:
//   electron-chrome-extensions — chrome.tabs, chrome.windows, extension buttons and popups;
//   electron-chrome-web-store  — the "Add to Chrome" button in the store, and extension updates.
//
// An extension works only in the session it was loaded into, and in Nook each space is a separate
// session. So there is one set of extension files on disk (userData/Extensions), but we load them into every
// persistent space, and each space has its own copy of the extension's data (logins, settings).
// Extensions don't go into temporary spaces: Electron doesn't support them in sessions without a disk.
import { join } from 'node:path'

import { app, nativeImage, session } from 'electron'
import type { BaseWindow, ContextMenuParams, MenuItem, Session, WebContents } from 'electron'
import { ElectronChromeExtensions } from 'electron-chrome-extensions'
import { installChromeWebStore, installExtension, uninstallExtension } from 'electron-chrome-web-store'

import type { ExtensionInfo } from '../shared/types'

export interface InstallRequest {
  name: string
  /** The extension requests access to all sites (to read and change their pages). */
  allSites: boolean
}

/** What extensions need from the browser. */
export interface ExtensionsHost {
  /** chrome.tabs.create / chrome.windows.create: a new tab in this session's space. */
  createTab(ses: Session, url: string | undefined, active: boolean): [WebContents, BaseWindow] | null
  selectTab(tab: WebContents): void
  removeTab(tab: WebContents): void
  /** Ask the user before installing from the store. */
  confirmInstall(request: InstallRequest): Promise<boolean>
  /** The set of extensions changed (update the buttons in the UI). */
  changed(): void
}

export class Extensions {
  /** Session → readiness (extensions from disk are loaded). */
  private readonly sessions = new Map<Session, Promise<void>>()
  /** Sessions where extensions are already loaded: newly installed ones are propagated only there. */
  private readonly loaded = new Set<Session>()
  private updaterStarted = false
  /** Session → the tab Nook currently shows as active (see addTab). */
  private readonly active = new Map<Session, WebContents>()
  /** While Nook itself adds or selects a tab, the library's "selection" is not passed back. */
  private quiet = false
  private readonly path = join(app.getPath('userData'), 'Extensions')

  constructor(private readonly host: ExtensionsHost) {
    // The UI fetches extension button icons via crx:// addresses in its own (default) session.
    ElectronChromeExtensions.handleCRXProtocol(session.defaultSession)
  }

  /**
   * Enables extensions in the space's session and loads the installed ones. Worth awaiting before the first
   * page: otherwise it won't have extension scripts (for example, password autofill).
   */
  attach(ses: Session): Promise<void> {
    const existing = this.sessions.get(ses)
    if (existing) return existing

    const host = this.host
    new ElectronChromeExtensions({
      session: ses,
      async createTab(details) {
        const created = host.createTab(ses, details.url, details.active !== false)
        if (!created) throw new Error('Nook: failed to open a tab')
        return created
      },
      // Extension windows (for example, Bitwarden's "pop out") are opened as a tab for now.
      async createWindow(details) {
        const url = Array.isArray(details.url) ? details.url[0] : details.url
        const created = host.createTab(ses, url, true)
        if (!created) throw new Error('Nook: failed to open a window')
        return created[1]
      },
      // This receives both chrome.tabs.update({ active: true }) from an extension (passed on)
      // and the library's own decisions when Nook adds or selects a tab (suppressed).
      selectTab: (tab) => {
        if (!this.quiet) host.selectTab(tab)
      },
      removeTab: (tab) => host.removeTab(tab),
    })

    // Installed in one space — load it into the others too.
    ses.extensions.on('extension-loaded', (_e, ext) => {
      this.spread(ext.id, ses)
      host.changed()
    })
    ses.extensions.on('extension-unloaded', () => host.changed())

    const ready = installChromeWebStore({
      session: ses,
      extensionsPath: this.path,
      // Updates (checked every few hours) — one for the whole app: the files on disk are shared.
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
      .catch((err) => console.warn('Extensions: failed to load', err))
      .then(() => {
        this.loaded.add(ses)
        host.changed()
      })
    this.updaterStarted = true
    this.sessions.set(ses, ready)
    return ready
  }

  /** Tells extensions about a new tab (for chrome.tabs). */
  /**
   * The library treats every added tab as active. A background tab must not become active
   * either in Nook or for extensions: after adding, we give them back the real active one.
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

  /** List for settings: name, version, description, icon. */
  info(): ExtensionInfo[] {
    return this.list().map((ext) => {
      const description = String(ext.manifest.description ?? '')
      return {
        id: ext.id,
        name: ext.name,
        version: ext.version,
        // An untranslated key (__MSG_…__) is not shown.
        description: description.startsWith('__MSG_') ? '' : description.slice(0, 200),
        icon: this.icon(ext),
      }
    })
  }

  /** Context menu items added by extensions (chrome.contextMenus). */
  menuItems(tab: WebContents, params: ContextMenuParams): MenuItem[] {
    return ElectronChromeExtensions.fromSession(tab.session)?.getContextMenuItems(tab, params) ?? []
  }

  private readonly icons = new Map<string, string | null>()

  /** Extension icon from manifest.icons (the smallest one not under 32 px), as a data: URL. */
  private icon(ext: Electron.Extension): string | null {
    const key = `${ext.id}@${ext.version}`
    const cached = this.icons.get(key)
    if (cached !== undefined) return cached
    const icons = (ext.manifest.icons ?? {}) as Record<string, string>
    const sizes = Object.keys(icons)
      .map(Number)
      .sort((a, b) => a - b)
    const size = sizes.find((s) => s >= 32) ?? sizes.at(-1)
    let url: string | null = null
    if (size) {
      const image = nativeImage.createFromPath(join(ext.path, icons[String(size)]))
      if (!image.isEmpty()) url = image.resize({ width: 32, height: 32, quality: 'best' }).toDataURL()
    }
    this.icons.set(key, url)
    return url
  }

  /** Installed extensions (the same in all spaces). */
  list(): Electron.Extension[] {
    const first = [...this.loaded][0]
    return first ? first.extensions.getAllExtensions() : []
  }

  /** Removes the extension from all spaces and from disk. */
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
      // The files are already on disk: installExtension will just load them into this session.
      void installExtension(id, { session: ses, extensionsPath: this.path }).catch((err) =>
        console.warn(`Extension ${id}: failed to load into a space`, err),
      )
    }
  }
}

/** Whether the extension requests access to all sites (<all_urls>, *://*\/* etc.). */
function requestsAllSites(manifest: chrome.runtime.Manifest): boolean {
  const m = manifest as {
    host_permissions?: string[]
    permissions?: string[]
    content_scripts?: { matches?: string[] }[]
  }
  const patterns = [
    ...(m.host_permissions ?? []),
    ...(m.permissions ?? []),
    ...(m.content_scripts ?? []).flatMap((c) => c.matches ?? []),
  ]
  return patterns.some((p) => p === '<all_urls>' || /^(\*|https?):\/\/\*\//.test(p))
}
