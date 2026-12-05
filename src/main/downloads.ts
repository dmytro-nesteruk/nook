// File downloads. Each space has its own session, so we listen for will-download in each one.
// Files are saved straight to the chosen folder (by default the system "Downloads" folder,
// without a dialog, like Chrome) or we ask where every time — depending on settings;
// the list lives only in memory — download history is never written to disk.
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'

import { app, shell } from 'electron'
import type { DownloadItem, Session } from 'electron'

import type { DownloadInfo, DownloadSettings } from '../shared/types'
import { tr } from './i18n'

/** How many finished downloads to keep in the list. */
const KEEP = 20
/** Progress is sent to the UI no more often than this (updated fires very often). */
const PROGRESS_MS = 250

interface Entry {
  info: DownloadInfo
  item: DownloadItem
  path: string
}

export class Downloads {
  private readonly entries: Entry[] = []
  private readonly sessions = new WeakSet<Session>()
  /** Paths already taken by downloads that haven't finished writing to disk yet. */
  private readonly reserved = new Set<string>()
  private progressTimer: NodeJS.Timeout | undefined

  /** The last folder chosen in the dialog (memory only): the dialog will open in it. */
  private lastDir: string | null = null

  /**
   * onChange — the list changed (new file, progress, completion);
   * settings — current settings (read every time: they can change at any moment).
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

  /** Folder to save to without asking; null means the user must be asked. */
  private targetDir(): string | null {
    const { ask, dir } = this.settings()
    if (ask) return null
    if (!dir) return app.getPath('downloads')
    // The chosen folder is missing (drive disconnected, folder deleted) — don't silently save somewhere else, ask instead.
    return existsSync(dir) ? dir : null
  }

  private start(item: DownloadItem): void {
    const dir = this.targetDir()
    if (dir) {
      // A path set here (synchronously, in will-download) disables the "Save as" dialog.
      const path = this.freePath(dir, item.getFilename())
      item.setSavePath(path)
      this.reserved.add(path)
    } else {
      // No path set — Electron shows the dialog itself with these options.
      const base = this.lastDir ?? this.settings().dir ?? app.getPath('downloads')
      item.setSaveDialogOptions({ title: tr('downloads.saveTitle'), defaultPath: join(base, item.getFilename()) })
    }

    // The list entry appears as soon as the path is known: right away, or after the dialog.
    // If "Cancel" was pressed in the dialog, there will never be a path — and no entry either.
    let entry: Entry | null = null
    const tracked = (): Entry | null => {
      if (entry) return entry
      const path = item.getSavePath()
      if (!path) return null
      if (!dir) this.lastDir = dirname(path)
      entry = {
        item,
        path,
        info: {
          id: randomUUID(),
          filename: basename(path),
          received: 0,
          total: item.getTotalBytes(),
          state: 'progressing',
        },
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
      // 'interrupted' here is a temporary break that Chromium may still resume; the final state comes in done.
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

  /** A free name in the folder: file.pdf, file (1).pdf, file (2).pdf… */
  private freePath(dir: string, filename: string): string {
    const ext = extname(filename)
    const base = filename.slice(0, filename.length - ext.length) || 'download'
    for (let n = 0; ; n++) {
      const path = join(dir, n === 0 ? `${base}${ext}` : `${base} (${n})${ext}`)
      if (!existsSync(path) && !this.reserved.has(path)) return path
    }
  }
  /** Keeps at most KEEP entries: active ones are left alone, the oldest finished ones are removed. */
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

  /** Removes everything that is no longer downloading from the list (the files themselves stay on disk). */
  clear(): void {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      if (this.entries[i].info.state !== 'progressing') this.entries.splice(i, 1)
    }
    this.onChange()
  }
}
