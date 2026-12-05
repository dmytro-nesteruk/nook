// Розділення (split view): 2–3 вкладки простору поруч. Розділення — частина простору
// (ws.splits) і зберігається разом із ним; вкладки в ньому лишаються звичайними вкладками.
// Активна вкладка простору — та панель, де фокус; якщо вона в розділенні, видно всі його панелі.
import type { Rectangle } from 'electron'
import { SPLIT_MIN_SHARE, type Split, type Workspace } from '../shared/types'

export const SPLIT_MAX = 3

export function splitOf(ws: Workspace, tabId: string | null): Split | undefined {
  return tabId ? ws.splits.find((s) => s.tabs.includes(tabId)) : undefined
}

const equal = (n: number): number[] => Array.from({ length: n }, () => 1 / n)

/**
 * Приводить розділення простору до ладу після будь-якої зміни вкладок: прибирає закриті,
 * перенесені й закріплені вкладки (закріплені в розділення не входять), розпускає
 * розділення з однією вкладкою, вирівнює частки ширини.
 */
export function cleanSplits(ws: Workspace): void {
  const usable = new Set(ws.tabs.filter((t) => !t.pinned).map((t) => t.id))
  const seen = new Set<string>()
  ws.splits = ws.splits.filter((split) => {
    const keep = split.tabs.map((id, i) => ({ id, size: split.sizes[i] })).filter(({ id }) => {
      if (!usable.has(id) || seen.has(id)) return false
      seen.add(id)
      return true
    })
    if (keep.length < 2) return false
    if (keep.length !== split.tabs.length) {
      split.tabs = keep.map((k) => k.id)
      split.sizes = equal(keep.length)
    }
    return true
  })
}

/**
 * Додає вкладку до розділення з активною (або створює нове). Повертає false, якщо не можна:
 * закріплені вкладки, та сама вкладка, розділення вже має 3 вкладки.
 */
export function splitWith(ws: Workspace, activeId: string, tabId: string, newId: () => string): boolean {
  if (activeId === tabId) return false
  const active = ws.tabs.find((t) => t.id === activeId)
  const tab = ws.tabs.find((t) => t.id === tabId)
  if (!active || !tab || active.pinned || tab.pinned) return false
  const target = splitOf(ws, activeId)
  if (target?.tabs.includes(tabId)) return true
  if (target && target.tabs.length >= SPLIT_MAX) return false
  // Вкладка з іншого розділення переходить у це.
  unsplitTab(ws, tabId)
  if (target) {
    target.tabs.push(tabId)
    target.sizes = equal(target.tabs.length)
  } else {
    ws.splits.push({ id: newId(), tabs: [activeId, tabId], sizes: [0.5, 0.5] })
  }
  return true
}

/** Прибирає вкладку з її розділення (вкладка лишається у просторі). */
export function unsplitTab(ws: Workspace, tabId: string): void {
  const split = splitOf(ws, tabId)
  if (!split) return
  split.tabs = split.tabs.filter((id) => id !== tabId)
  split.sizes = equal(split.tabs.length)
  cleanSplits(ws)
}

/**
 * Нові частки ширини від інтерфейсу (перетягування роздільника). Перевіряємо: стільки ж,
 * скільки панелей, кожна не вужча за мінімум, сума — 1. Повертає false, якщо дані негодящі.
 */
export function resizeSplit(split: Split, sizes: unknown): boolean {
  if (!Array.isArray(sizes) || sizes.length !== split.tabs.length) return false
  if (!sizes.every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0)) return false
  const sum = sizes.reduce((a: number, x: number) => a + x, 0)
  const clamped = sizes.map((x: number) => Math.max(SPLIT_MIN_SHARE, x / sum))
  const total = clamped.reduce((a, x) => a + x, 0)
  split.sizes = clamped.map((x) => x / total)
  return true
}

/** Прямокутники панелей: поруч зліва направо, між ними проміжок gap. */
export function paneRects(bounds: Rectangle, split: Split, gap: number): Rectangle[] {
  const n = split.tabs.length
  const total = Math.max(0, bounds.width - gap * (n - 1))
  const rects: Rectangle[] = []
  let x = bounds.x
  split.sizes.forEach((share, i) => {
    const width = i === n - 1 ? bounds.x + bounds.width - x : Math.round(total * share)
    rects.push({ x, y: bounds.y, width: Math.max(0, width), height: bounds.height })
    x += width + gap
  })
  return rects
}
