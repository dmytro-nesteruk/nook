// Зберігання стану (простори, вкладки, вікно) у JSON-файлі в каталозі userData.
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { PersistedState } from '../shared/types'

const file = (): string => join(app.getPath('userData'), 'state.json')

let timer: NodeJS.Timeout | undefined
let pending: PersistedState | null = null

/** Повертає сирі дані з диска або null. Перевіряє їх викликач. */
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
    // Пишемо у тимчасовий файл і перейменовуємо, щоб збій не зіпсував стан.
    writeFileSync(tmp, JSON.stringify(pending))
    renameSync(tmp, file())
  } catch (err) {
    console.error('Не вдалося зберегти стан:', err)
  }
  pending = null
}

/** Відкладене збереження: часті зміни (заголовки, URL) зливаються в один запис. */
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
