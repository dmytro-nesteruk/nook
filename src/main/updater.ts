// Self-update from GitHub Releases (electron-updater). Where to look is baked into the build
// by electron-builder (resources/app-update.yml from the publish section of electron-builder.yml).
// The behavior is “confirmation only”: Nook on its own only checks whether a new version exists;
// it downloads and installs it only after “Update”.
// macOS: electron-updater only checks; downloading and replacing the app is mac-update.ts
// (electron-updater's own way, Squirrel.Mac, needs an Apple Developer ID signature).
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { app } from 'electron'
import electronUpdater from 'electron-updater'

import type { UpdateState } from '../shared/types'
import { tr } from './i18n'
import { type UpdateFile, canReplaceApp, downloadAndInstall } from './mac-update'

const { autoUpdater } = electronUpdater

/** The first check runs a little after startup, so it doesn't get in the way of opening tabs. */
const FIRST_CHECK_MS = 15_000
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

/** Whether the releases address is baked into the build (without it electron-updater just errors). */
const IS_MAC = process.platform === 'darwin'

const configured = (): boolean => app.isPackaged && existsSync(join(process.resourcesPath, 'app-update.yml'))

export class Updater {
  private state: UpdateState = {
    status: !app.isPackaged ? 'unsupported' : configured() ? 'idle' : 'unconfigured',
    current: app.getVersion(),
    version: null,
    percent: 0,
    error: null,
    checkedAt: null,
  }
  /** The version whose card was dismissed (“Later”): not shown again until a newer version. */
  private dismissed: string | null = null
  /** macOS: the .zip of the found version (from latest-mac.yml), downloaded by mac-update.ts. */
  private macFile: UpdateFile | null = null

  constructor(private readonly changed: () => void) {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking', error: null }))
    autoUpdater.on('update-available', (info) => {
      this.macFile = info.files.find((f) => f.url.endsWith('.zip')) ?? null
      this.set({ status: 'available', version: info.version, checkedAt: Date.now() })
    })
    autoUpdater.on('update-not-available', () => this.set({ status: 'latest', version: null, checkedAt: Date.now() }))
    autoUpdater.on('download-progress', (p) => this.set({ status: 'downloading', percent: Math.floor(p.percent) }))
    autoUpdater.on('update-downloaded', () => {
      this.set({ status: 'ready', percent: 100 })
      // The user has already agreed (“Update”): silently install and launch the new version.
      // Tabs and spaces are saved when the window closes, just like on a normal exit.
      setImmediate(() => autoUpdater.quitAndInstall(true, true))
    })
    autoUpdater.on('error', (err) => this.set({ status: 'error', error: shortError(err), checkedAt: Date.now() }))
  }

  start(): void {
    if (this.state.status !== 'idle') return
    setTimeout(() => this.check(), FIRST_CHECK_MS)
    setInterval(() => {
      // While downloading, or once a new version has been found, don't check again.
      if (this.state.status !== 'downloading' && this.state.status !== 'available') this.check()
    }, CHECK_EVERY_MS)
  }

  check(): void {
    if (['unsupported', 'unconfigured', 'checking', 'downloading', 'ready'].includes(this.state.status)) return
    autoUpdater.checkForUpdates().catch(() => {}) // the 'error' event has already reported the error
  }

  install(): void {
    if (!this.state.version || this.state.status === 'downloading' || this.state.status === 'ready') return
    if (IS_MAC) return this.installMac(this.state.version)
    this.set({ status: 'downloading', percent: 0, error: null })
    autoUpdater.downloadUpdate().catch(() => {})
  }

  private installMac(version: string): void {
    if (!canReplaceApp()) return this.set({ status: 'error', error: tr('update.macNotWritable') })
    const file = this.macFile
    if (!file) return this.set({ status: 'error', error: tr('update.noReleases') })
    this.set({ status: 'downloading', percent: 0, error: null })
    downloadAndInstall(version, file, (percent) => {
      if (percent !== this.state.percent) this.set({ percent })
    })
      .then(() => this.set({ status: 'ready', percent: 100 }))
      .catch((err: Error) =>
        this.set({
          status: 'error',
          error: /checksum/.test(err.message) ? tr('update.badChecksum') : shortError(err),
        }),
      )
  }

  dismiss(): void {
    this.dismissed = this.state.version
    this.changed()
  }

  get(): UpdateState {
    return { ...this.state }
  }

  /** Card in the sidebar: a new version is available (or downloading) and hasn't been dismissed. */
  card(): UpdateState | null {
    const { status, version } = this.state
    if (!version || version === this.dismissed) return null
    return ['available', 'downloading', 'ready', 'error'].includes(status) ? this.get() : null
  }

  private set(patch: Partial<UpdateState>): void {
    Object.assign(this.state, patch)
    this.changed()
  }
}

/** electron-updater messages can span several screens (including the server response). */
function shortError(err: Error): string {
  const text = String(err?.message ?? err)
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR_/i.test(text)) return tr('update.offline')
  if (/404/.test(text)) return tr('update.noReleases')
  return text.split('\n')[0].slice(0, 200)
}
