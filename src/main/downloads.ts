// Завантаження файлів. Кожен простір має свою сесію, тож слухаємо will-download у кожній.
// Файли зберігаємо одразу у вибрану папку (за замовчуванням — системна «Завантаження»,
// без діалогу, як у Chrome) або щоразу питаємо, куди — залежно від налаштувань;
// список живе лише в пам'яті — історія завантажень на диск не пишеться.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { app, shell } from 'electron'
import type { DownloadItem, Session } from 'electron'
import type { DownloadInfo, DownloadSettings } from '../shared/types'
import { tr } from './i18n'

/** Скільки завершених завантажень тримати в списку. */
const KEEP = 20
/** Прогрес надсилаємо інтерфейсу не частіше (updated приходить дуже часто). */
const PROGRESS_MS = 250

interface Entry {
  info: DownloadInfo
  item: DownloadItem
  path: string
}

export class Downloads {
  private readonly entries: Entry[] = []
  private readonly sessions = new WeakSet<Session>()
  /** Шляхи, які вже зайняті завантаженнями, що ще не дописані на диск. */
  private readonly reserved = new Set<string>()
  private progressTimer: NodeJS.Timeout | undefined

  /** Остання папка, яку вибрали в діалозі (лише в пам'яті): діалог відкриється в ній. */
  private lastDir: string | null = null

  /**
   * onChange — список змінився (новий файл, прогрес, завершення);
   * settings — поточні налаштування (читаємо щоразу: їх можна змінити будь-коли).
   */
  constructor(
    private readonly onChange: () => void,
    private readonly settings: () => DownloadSettings,
  ) {}

  list(): DownloadInfo[] {
    return this.entries.map((e) => e.info)
  }

  attach(ses: Session): void {
    if (this.sessions.has(ses)) return
    this.sessions.add(ses)
    ses.on('will-download', (_e, item) => this.start(item))
  }

  /** Папка для збереження без питань; null — треба спитати користувача. */
  private targetDir(): string | null {
    const { ask, dir } = this.settings()
    if (ask) return null
    if (!dir) return app.getPath('downloads')
    // Вибраної папки немає (від'єднали диск, видалили) — не зберігаємо кудись мовчки, а питаємо.
    return existsSync(dir) ? dir : null
  }

  private start(item: DownloadItem): void {
    const dir = this.targetDir()
    if (dir) {
      // Шлях, заданий тут (синхронно, у will-download), вимикає діалог «Зберегти як».
      const path = this.freePath(dir, item.getFilename())
      item.setSavePath(path)
      this.reserved.add(path)
    } else {
      // Шлях не задано — Electron сам покаже діалог із цими параметрами.
      const base = this.lastDir ?? this.settings().dir ?? app.getPath('downloads')
      item.setSaveDialogOptions({ title: tr('downloads.saveTitle'), defaultPath: join(base, item.getFilename()) })
    }

    // Запис у списку з'являється, щойно відомий шлях: одразу, або після діалогу.
    // Якщо в діалозі натиснули «Скасувати», шляху так і не буде — і запису теж.
    let entry: Entry | null = null
    const tracked = (): Entry | null => {
      if (entry) return entry
      const path = item.getSavePath()
      if (!path) return null
      if (!dir) this.lastDir = dirname(path)
      entry = {
        item,
        path,
        info: { id: randomUUID(), filename: basename(path), received: 0, total: item.getTotalBytes(), state: 'progressing' },
      }
      this.entries.unshift(entry)
      this.trim()
      this.onChange()
      return entry
    }
    tracked()

    item.on('updated', (_e, state) => {
      const e = tracked()
      if (!e) return
      e.info.received = item.getReceivedBytes()
      e.info.total = item.getTotalBytes()
      // 'interrupted' тут — тимчасовий обрив, Chromium ще може відновити; остаточний стан — у done.
      e.info.state = state === 'interrupted' ? 'interrupted' : 'progressing'
      this.progressTimer ??= setTimeout(() => {
        this.progressTimer = undefined
        this.onChange()
      }, PROGRESS_MS)
    })
    item.once('done', (_e, state) => {
      const e = tracked()
      if (!e) return
      this.reserved.delete(e.path)
      e.info.received = item.getReceivedBytes()
      e.info.state = state
      this.onChange()
    })
  }

  /** Вільна назва в папці: file.pdf, file (1).pdf, file (2).pdf… */
  private freePath(dir: string, filename: string): string {
    const ext = extname(filename)
    const base = filename.slice(0, filename.length - ext.length) || 'download'
    for (let n = 0; ; n++) {
      const path = join(dir, n === 0 ? `${base}${ext}` : `${base} (${n})${ext}`)
      if (!existsSync(path) && !this.reserved.has(path)) return path
    }
  }
  /** Лишає не більше KEEP записів: активні не чіпаємо, найстаріші завершені прибираємо. */
  private trim(): void {
    for (let i = this.entries.length - 1; i >= 0 && this.entries.length > KEEP; i--) {
      if (this.entries[i].info.state !== 'progressing') this.entries.splice(i, 1)
    }
  }

  run(id: string, action: 'open' | 'show' | 'cancel'): void {
    const e = this.entries.find((x) => x.info.id === id)
    if (!e) return
    if (action === 'cancel') {
      if (e.info.state === 'progressing') e.item.cancel()
    } else if (e.info.state === 'completed' && existsSync(e.path)) {
      if (action === 'open') void shell.openPath(e.path)
      else shell.showItemInFolder(e.path)
    }
  }

  /** Прибирає зі списку все, що вже не вантажиться (самі файли лишаються на диску). */
  clear(): void {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      if (this.entries[i].info.state !== 'progressing') this.entries.splice(i, 1)
    }
    this.onChange()
  }
}
