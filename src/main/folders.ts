// Folders in a space's pinned section, as in Arc: named, nested, collapsible.
//
// Data (part of the space, saved with it):
// - ws.folders — the folders; parentId is the folder they are in (null: the top level);
// - tab.folderId — the folder of a pinned tab (none: the top level);
// - ws.pinnedOrder — folder and pinned tab ids; the order of siblings is their order in this list
//   (the position among non-siblings doesn't matter).
// normalizeFolders keeps it consistent after any change and lays out the pinned tabs in ws.tabs
// in the order they are shown (depth first), so Ctrl+Tab etc. follow what is on screen.
import type { Folder, Workspace } from '../shared/types'

/** The folder an item (folder or pinned tab) is in; null — the top level, undefined — not a pinned item. */
export function parentOf(ws: Workspace, id: string): string | null | undefined {
  const folder = ws.folders.find((f) => f.id === id)
  if (folder) return folder.parentId
  const tab = ws.tabs.find((t) => t.id === id && t.pinned)
  return tab ? (tab.folderId ?? null) : undefined
}

/** The items of a folder (null — the top level) in display order. */
export function childrenOf(ws: Workspace, parentId: string | null): string[] {
  return ws.pinnedOrder.filter((id) => parentOf(ws, id) === parentId)
}

/** Whether id is the folder folderId itself or lies (at any depth) inside it. */
export function isInside(ws: Workspace, id: string, folderId: string): boolean {
  for (let cur: string | null | undefined = id; cur; cur = parentOf(ws, cur)) if (cur === folderId) return true
  return false
}

/** Everything inside a folder, at any depth (without the folder itself). */
export function contentsOf(ws: Workspace, folderId: string): { folders: string[]; tabs: string[] } {
  const folders: string[] = []
  const tabs: string[] = []
  const walk = (parent: string): void => {
    for (const id of childrenOf(ws, parent)) {
      if (ws.folders.some((f) => f.id === id)) {
        folders.push(id)
        walk(id)
      } else tabs.push(id)
    }
  }
  walk(folderId)
  return { folders, tabs }
}

/** Folders as "path" labels for menus: [{ folder, depth }] in display order. */
export function folderTree(ws: Workspace): { folder: Folder; depth: number }[] {
  const out: { folder: Folder; depth: number }[] = []
  const walk = (parent: string | null, depth: number): void => {
    for (const id of childrenOf(ws, parent)) {
      const folder = ws.folders.find((f) => f.id === id)
      if (!folder) continue
      out.push({ folder, depth })
      walk(id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

/**
 * Moves a folder or a tab into parentId (null — the top level), before the sibling beforeId
 * (null — at the end). An unpinned tab becomes pinned. A folder can't go into itself or its descendants.
 */
export function placePinned(ws: Workspace, id: string, parentId: string | null, beforeId: string | null): boolean {
  if (parentId && !ws.folders.some((f) => f.id === parentId)) return false
  const folder = ws.folders.find((f) => f.id === id)
  const tab = folder ? undefined : ws.tabs.find((t) => t.id === id)
  if (!folder && !tab) return false
  if (folder) {
    if (parentId && isInside(ws, parentId, folder.id)) return false
    folder.parentId = parentId
  } else if (tab) {
    if (!tab.pinned) {
      tab.pinned = true
      tab.pinnedUrl = tab.url
    }
    tab.folderId = parentId ?? undefined
  }
  // "Before itself": stay in place (before whatever followed it).
  if (beforeId === id) beforeId = ws.pinnedOrder[ws.pinnedOrder.indexOf(id) + 1] ?? null
  ws.pinnedOrder = ws.pinnedOrder.filter((x) => x !== id)
  const at = beforeId ? ws.pinnedOrder.indexOf(beforeId) : -1
  if (at >= 0) ws.pinnedOrder.splice(at, 0, id)
  else ws.pinnedOrder.push(id)
  normalizeFolders(ws)
  return true
}

/** Repairs folders and the order after any change (and after loading from disk). */
export function normalizeFolders(ws: Workspace): void {
  const byId = new Map(ws.folders.map((f) => [f.id, f]))
  // Parents that don't exist, and cycles (A in B in A), go to the top level.
  for (const f of ws.folders) {
    if (f.parentId !== null && !byId.has(f.parentId)) f.parentId = null
    const seen = new Set([f.id])
    for (let p = f.parentId; p; p = byId.get(p)?.parentId ?? null) {
      if (seen.has(p)) {
        f.parentId = null
        break
      }
      seen.add(p)
    }
  }
  for (const t of ws.tabs) if (t.folderId !== undefined && (!t.pinned || !byId.has(t.folderId))) delete t.folderId

  // The order: only existing items, each once; new ones (just pinned, just created) at the end.
  const pinned = ws.tabs.filter((t) => t.pinned)
  const valid = new Set([...byId.keys(), ...pinned.map((t) => t.id)])
  const seen = new Set<string>()
  ws.pinnedOrder = ws.pinnedOrder.filter((id) => valid.has(id) && !seen.has(id) && !!seen.add(id))
  for (const id of valid) if (!seen.has(id)) ws.pinnedOrder.push(id)

  // Pinned tabs in ws.tabs in display order (depth first), then the regular ones as they are.
  const order: string[] = []
  const walk = (parent: string | null): void => {
    for (const id of childrenOf(ws, parent)) {
      if (byId.has(id)) walk(id)
      else order.push(id)
    }
  }
  walk(null)
  if (ws.tabs.slice(0, order.length).some((t, i) => t.id !== order[i])) {
    const tabById = new Map(ws.tabs.map((t) => [t.id, t]))
    ws.tabs = [...order.map((id) => tabById.get(id)!), ...ws.tabs.filter((t) => !t.pinned)]
  }
}
