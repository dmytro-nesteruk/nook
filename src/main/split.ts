// Split view: 2–3 tabs of a space side by side. A split view is part of the space
// (ws.splits) and is saved along with it; tabs in it remain ordinary tabs.
// The space's active tab is the pane with focus; if it's in a split view, all its panes are visible.
import type { Rectangle } from 'electron'

import { SPLIT_MIN_SHARE, type Split, type Workspace } from '../shared/types'

export const SPLIT_MAX = 3

export function splitOf(ws: Workspace, tabId: string | null): Split | undefined {
  return tabId ? ws.splits.find((s) => s.tabs.includes(tabId)) : undefined
}

const equal = (n: number): number[] => Array.from({ length: n }, () => 1 / n)

/**
 * Tidies up the space's split views after any change to tabs: removes closed,
 * moved and pinned tabs (pinned tabs don't go into split views), dissolves
 * split views with a single tab, normalizes the width fractions.
 */
export function cleanSplits(ws: Workspace): void {
  const usable = new Set(ws.tabs.filter((t) => !t.pinned).map((t) => t.id))
  const seen = new Set<string>()
  ws.splits = ws.splits.filter((split) => {
    const keep = split.tabs
      .map((id, i) => ({ id, size: split.sizes[i] }))
      .filter(({ id }) => {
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
 * Adds a tab to the active tab's split view (or creates a new one). Returns false if not allowed:
 * pinned tabs, the same tab, the split view already has 3 tabs.
 */
export function splitWith(ws: Workspace, activeId: string, tabId: string, newId: () => string): boolean {
  if (activeId === tabId) return false
  const active = ws.tabs.find((t) => t.id === activeId)
  const tab = ws.tabs.find((t) => t.id === tabId)
  if (!active || !tab || active.pinned || tab.pinned) return false
  const target = splitOf(ws, activeId)
  if (target?.tabs.includes(tabId)) return true
  if (target && target.tabs.length >= SPLIT_MAX) return false
  // A tab from another split view moves into this one.
  unsplitTab(ws, tabId)
  if (target) {
    target.tabs.push(tabId)
    target.sizes = equal(target.tabs.length)
  } else {
    ws.splits.push({ id: newId(), tabs: [activeId, tabId], sizes: [0.5, 0.5] })
  }
  return true
}

/**
 * Dragging a tab onto the page: puts tabId to the left or right of the visible pane targetId.
 * A single page becomes a split view; in a split view the tab is inserted (up to 3 panes) or,
 * if it is already there, moved to the new place. Returns false if not allowed or nothing changes.
 */
export function dropBeside(
  ws: Workspace,
  targetId: string,
  side: 'left' | 'right',
  tabId: string,
  newId: () => string,
): boolean {
  if (targetId === tabId) return false
  const tab = ws.tabs.find((t) => t.id === tabId)
  const target = ws.tabs.find((t) => t.id === targetId)
  if (!tab || !target || tab.pinned || target.pinned) return false
  const split = splitOf(ws, targetId)
  const others = (split?.tabs ?? [targetId]).filter((id) => id !== tabId)
  if (others.length >= SPLIT_MAX) return false
  const i = others.indexOf(targetId)
  const order = [...others]
  order.splice(side === 'left' ? i : i + 1, 0, tabId)
  if (split?.tabs.includes(tabId)) {
    // Only the order changes: each pane keeps its width.
    const size = new Map(split.tabs.map((id, k) => [id, split.sizes[k]]))
    if (order.every((id, k) => id === split.tabs[k])) return false
    split.tabs = order
    split.sizes = order.map((id) => size.get(id) ?? 1 / order.length)
    return true
  }
  // A tab from another split view moves into this one.
  unsplitTab(ws, tabId)
  if (split) {
    split.tabs = order
    split.sizes = equal(order.length)
  } else {
    ws.splits.push({ id: newId(), tabs: order, sizes: equal(order.length) })
  }
  return true
}

/** Removes a tab from its split view (the tab stays in the space). */
export function unsplitTab(ws: Workspace, tabId: string): void {
  const split = splitOf(ws, tabId)
  if (!split) return
  split.tabs = split.tabs.filter((id) => id !== tabId)
  split.sizes = equal(split.tabs.length)
  cleanSplits(ws)
}

/**
 * New width fractions from the UI (dragging the divider). We check: as many
 * as there are panes, none narrower than the minimum, summing to 1. Returns false if the data is invalid.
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

/** Pane rectangles: side by side from left to right, with a gap between them. */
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
