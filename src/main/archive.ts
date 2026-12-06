// Auto-archive, as in Arc: an unpinned tab nobody has looked at for a while (12 hours by default)
// closes by itself and goes to the archive, from where it can be brought back.
//
// - Tab.lastSeen: when the tab was last on screen. browser.ts keeps it fresh for the tabs that are
//   never archived (each space's active tab, split views, tabs playing sound) and sets it when a tab
//   stops being active; a tab without it (new, imported) gets it on the first sweep.
// - The archive is its own file, archive.json, rather than part of state.json: state.json is written on
//   every title change, the archive (favicons included) only when it changes. Newest first, at most
//   ARCHIVE_MAX tabs. Temporary spaces are never archived: their tabs are gone with them anyway.
import { ARCHIVE_AFTER, type ArchiveAfter, type ArchivedTab, type Tab, type Workspace } from '../shared/types'
import { JsonFile } from './store'

const HOUR = 60 * 60 * 1000

/** How long each setting lets a tab go unseen. */
export const ARCHIVE_MS: Record<ArchiveAfter, number> = {
  '12h': 12 * HOUR,
  '24h': 24 * HOUR,
  '7d': 7 * 24 * HOUR,
  '30d': 30 * 24 * HOUR,
  never: Infinity,
}

export const ARCHIVE_DEFAULT: ArchiveAfter = '12h'
export const isArchiveAfter = (v: unknown): v is ArchiveAfter => ARCHIVE_AFTER.includes(v as ArchiveAfter)

/** The most archived tabs kept: older ones are forgotten. */
const ARCHIVE_MAX = 100

/**
 * The tabs of a space due for the archive: unpinned, not kept (keep: the tabs that must stay now) and
 * unseen for longer than `after` allows.
 */
export function dueTabs(ws: Workspace, after: ArchiveAfter, now: number, keep: (tab: Tab) => boolean): Tab[] {
  if (ws.temporary) return []
  const limit = ARCHIVE_MS[after]
  return ws.tabs.filter((t) => !t.pinned && !keep(t) && t.lastSeen !== undefined && now - t.lastSeen > limit)
}

const isStr = (v: unknown): v is string => typeof v === 'string'

export class Archive {
  private readonly file = new JsonFile<ArchivedTab[]>('archive.json')
  private items: ArchivedTab[]

  /** onChange: the archive changed (the settings window shows how many tabs are in it). */
  constructor(private readonly onChange: () => void) {
    // Read from disk: anything malformed is dropped.
    const raw = this.file.load()
    this.items = Array.isArray(raw)
      ? raw
          .filter((a) => a && isStr(a.id) && isStr(a.url) && isStr(a.wsId) && Number.isFinite(a.archivedAt))
          .map((a) => ({
            id: a.id,
            url: a.url,
            title: isStr(a.title) ? a.title : '',
            favicon: isStr(a.favicon) ? a.favicon : null,
            wsId: a.wsId,
            archivedAt: a.archivedAt,
          }))
          .slice(0, ARCHIVE_MAX)
      : []
  }

  /** Newest first. */
  list(): readonly ArchivedTab[] {
    return this.items
  }

  add(wsId: string, tab: Tab, now: number): void {
    const { id, url, title, favicon } = tab
    this.items.unshift({ id, url, title, favicon, wsId, archivedAt: now })
    this.items.length = Math.min(this.items.length, ARCHIVE_MAX)
    this.changed()
  }

  /** Takes a tab out of the archive (to open it again). */
  take(id: string): ArchivedTab | null {
    const i = this.items.findIndex((a) => a.id === id)
    if (i < 0) return null
    const [item] = this.items.splice(i, 1)
    this.changed()
    return item
  }

  /** A deleted space's tabs go with it. */
  forget(wsId: string): void {
    const rest = this.items.filter((a) => a.wsId !== wsId)
    if (rest.length === this.items.length) return
    this.items = rest
    this.changed()
  }

  clear(): void {
    this.items = []
    this.changed()
  }

  /** On quit: what is waiting to be saved is written now. */
  flush(): void {
    this.file.flush()
  }

  private changed(): void {
    this.file.save(this.items)
    this.onChange()
  }
}
