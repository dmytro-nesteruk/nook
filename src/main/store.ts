// State storage (spaces, tabs, window) in a JSON file in the userData directory.
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { app } from 'electron'

import type { PersistedState } from '../shared/types'

const file = (): string => join(app.getPath('userData'), 'state.json')

let timer: NodeJS.Timeout | undefined
let pending: PersistedState | null = null

/** Returns the raw data from disk, or null. The caller validates it. */
export function load(): unknown {
  try {
    return JSON.parse(readFileSync(file(), 'utf8'))
  } catch {
    return null
  }
}

function flush(): void {
  timer = undefined
  if (!pending) return
  const tmp = file() + '.tmp'
  try {
    // Write to a temporary file and rename it, so a crash doesn't corrupt the state.
    writeFileSync(tmp, JSON.stringify(pending))
    renameSync(tmp, file())
  } catch (err) {
    console.error('Failed to save the state:', err)
  }
  pending = null
}

/** Debounced saving: frequent changes (titles, URLs) are merged into a single write. */
export function save(state: PersistedState): void {
  pending = state
  clearTimeout(timer)
  timer = setTimeout(flush, 400)
}

export function saveNow(state: PersistedState): void {
  pending = state
  clearTimeout(timer)
  flush()
}
