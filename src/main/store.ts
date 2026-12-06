// Files of Nook's own data in the userData directory: the state (spaces, tabs, window) in state.json,
// the tab archive in archive.json (archive.ts).
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { app } from 'electron'

import type { PersistedState } from '../shared/types'

/** A JSON file, saved debounced and atomically. */
export class JsonFile<T> {
  private timer: NodeJS.Timeout | undefined
  private pending: T | null = null

  constructor(private readonly name: string) {}

  private get path(): string {
    return join(app.getPath('userData'), this.name)
  }

  /** Returns the raw data from disk, or null. The caller validates it. */
  load(): unknown {
    try {
      return JSON.parse(readFileSync(this.path, 'utf8'))
    } catch {
      return null
    }
  }

  /** Writes what is waiting to be saved now. */
  flush(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.pending === null) return
    const tmp = this.path + '.tmp'
    try {
      // Write to a temporary file and rename it, so a crash doesn't corrupt the data.
      writeFileSync(tmp, JSON.stringify(this.pending))
      renameSync(tmp, this.path)
    } catch (err) {
      console.error(`Failed to save ${this.name}:`, err)
    }
    this.pending = null
  }

  /** Debounced saving: frequent changes (titles, URLs) are merged into a single write. */
  save(data: T): void {
    this.pending = data
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 400)
  }

  saveNow(data: T): void {
    this.pending = data
    this.flush()
  }
}

const state = new JsonFile<PersistedState>('state.json')

export const load = (): unknown => state.load()
export const save = (data: PersistedState): void => state.save(data)
export const saveNow = (data: PersistedState): void => state.saveNow(data)
