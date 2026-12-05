// Самооновлення з GitHub Releases (electron-updater). Куди дивитися, electron-builder
// вшиває у збірку (resources/app-update.yml з розділу publish у electron-builder.yml).
// Поведінка — «лише з підтвердженням»: Nook сам лише перевіряє, чи є нова версія;
// завантажує й встановлює її тільки після «Оновити».
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '../shared/types'
import { tr } from './i18n'

const { autoUpdater } = electronUpdater

/** Перша перевірка — трохи згодом після запуску, щоб не заважати відкриттю вкладок. */
const FIRST_CHECK_MS = 15_000
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

/** Чи вшита у збірку адреса випусків (без неї electron-updater лише видасть помилку). */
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
  /** Версія, картку якої сховали («Пізніше»): до нової версії не показуємо. */
  private dismissed: string | null = null

  constructor(private readonly changed: () => void) {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking', error: null }))
    autoUpdater.on('update-available', (info) => this.set({ status: 'available', version: info.version, checkedAt: Date.now() }))
    autoUpdater.on('update-not-available', () => this.set({ status: 'latest', version: null, checkedAt: Date.now() }))
    autoUpdater.on('download-progress', (p) => this.set({ status: 'downloading', percent: Math.floor(p.percent) }))
    autoUpdater.on('update-downloaded', () => {
      this.set({ status: 'ready', percent: 100 })
      // Користувач уже погодився («Оновити»): тихо встановлюємо й запускаємо нову версію.
      // Вкладки й простори зберігаються при закритті вікна, як і при звичайному виході.
      setImmediate(() => autoUpdater.quitAndInstall(true, true))
    })
    autoUpdater.on('error', (err) => this.set({ status: 'error', error: shortError(err), checkedAt: Date.now() }))
  }

  start(): void {
    if (this.state.status !== 'idle') return
    setTimeout(() => this.check(), FIRST_CHECK_MS)
    setInterval(() => {
      // Під час завантаження чи коли нову версію вже знайдено, повторно не питаємо.
      if (this.state.status !== 'downloading' && this.state.status !== 'available') this.check()
    }, CHECK_EVERY_MS)
  }

  check(): void {
    if (['unsupported', 'unconfigured', 'checking', 'downloading', 'ready'].includes(this.state.status)) return
    autoUpdater.checkForUpdates().catch(() => {}) // помилку вже показала подія 'error'
  }

  install(): void {
    if (!this.state.version || this.state.status === 'downloading' || this.state.status === 'ready') return
    this.set({ status: 'downloading', percent: 0, error: null })
    autoUpdater.downloadUpdate().catch(() => {})
  }

  dismiss(): void {
    this.dismissed = this.state.version
    this.changed()
  }

  get(): UpdateState {
    return { ...this.state }
  }

  /** Картка в бічній панелі: є нова версія (або вона вантажиться), і її не сховали. */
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

/** Повідомлення electron-updater бувають на кілька екранів (з відповіддю сервера). */
function shortError(err: Error): string {
  const text = String(err?.message ?? err)
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR_/i.test(text)) return tr('update.offline')
  if (/404/.test(text)) return tr('update.noReleases')
  return text.split('\n')[0].slice(0, 200)
}
