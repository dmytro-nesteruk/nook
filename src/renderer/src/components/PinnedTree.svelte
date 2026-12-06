<script lang="ts">
  // The pinned section: folders (nested, collapsible) and pinned tabs, as in Arc. The structure lives in
  // the space (folders, tab.folderId, pinnedOrder; src/main/folders.ts); here it is drawn as indented rows.
  // Drag and drop: a tab or folder goes before/after a row or into a folder; a regular tab dragged here
  // becomes pinned.
  import type { Folder, Tab, UiState, Workspace } from '../../../shared/types'
  import { fold } from '../lib/fold'
  import { t } from '../lib/i18n.svelte'
  import { app, cmd } from '../lib/state.svelte'
  import FolderItem from './FolderItem.svelte'
  import Icon from './Icon.svelte'
  import TabItem from './TabItem.svelte'

  let { ws, s }: { ws: Workspace; s: UiState } = $props()

  type Row = {
    key: string
    id: string
    depth: number
    parentId: string | null
    folder?: Folder
    tab?: Tab
    /** folders: tabs inside at any depth */
    count: number
  }

  const folders = $derived(new Map(ws.folders.map((f) => [f.id, f])))
  const pinned = $derived(new Map(ws.tabs.filter((tab) => tab.pinned).map((tab) => [tab.id, tab])))
  const parentOf = (id: string): string | null => folders.get(id)?.parentId ?? pinned.get(id)?.folderId ?? null
  const childrenOf = (parent: string | null): string[] =>
    ws.pinnedOrder.filter((id) => (folders.has(id) || pinned.has(id)) && parentOf(id) === parent)
  const inside = (id: string, folderId: string): boolean => {
    for (let cur: string | null = id; cur; cur = parentOf(cur)) if (cur === folderId) return true
    return false
  }
  const countTabs = (folderId: string): number =>
    childrenOf(folderId).reduce((n, id) => n + (folders.has(id) ? countTabs(id) : 1), 0)

  const rows = $derived.by(() => {
    const out: Row[] = []
    const walk = (parent: string | null, depth: number): void => {
      for (const id of childrenOf(parent)) {
        const folder = folders.get(id)
        if (!folder) {
          out.push({ key: id, id, depth, parentId: parent, tab: pinned.get(id), count: 0 })
          continue
        }
        out.push({ key: id, id, depth, parentId: parent, folder, count: countTabs(id) })
        if (!folder.collapsed) walk(id, depth + 1)
        else if (ws.activeTabId && pinned.has(ws.activeTabId) && inside(ws.activeTabId, id)) {
          // As in Arc: the active tab stays visible under its closed folder. The same key as when the folder
          // is open (it is shown only once either way): the row stays in place instead of sliding out and in.
          const tab = pinned.get(ws.activeTabId)
          out.push({
            key: ws.activeTabId,
            id: ws.activeTabId,
            depth: depth + 1,
            parentId: parentOf(ws.activeTabId),
            tab,
            count: 0,
          })
        }
      }
    }
    walk(null, 0)
    return out
  })

  // ---------- Drag and drop ----------

  type Target = {
    parentId: string | null
    beforeId: string | null
    mark: { key: string; pos: 'before' | 'after' | 'into' }
  }
  let target = $state<Target | null>(null)
  let list = $state<HTMLDivElement>()

  $effect(() => {
    if (!app.dragging) target = null
  })

  const nextSibling = (row: Row): string | null => {
    const sibs = childrenOf(row.parentId)
    return sibs[sibs.indexOf(row.id) + 1] ?? null
  }
  const before = (row: Row): Target => ({
    parentId: row.parentId,
    beforeId: row.id,
    mark: { key: row.key, pos: 'before' },
  })
  const after = (row: Row): Target => ({
    parentId: row.parentId,
    beforeId: nextSibling(row),
    mark: { key: row.key, pos: 'after' },
  })

  function targetAt(y: number): Target | null {
    const els = [...(list?.querySelectorAll<HTMLElement>('[data-row]') ?? [])]
    for (const el of els) {
      const r = el.getBoundingClientRect()
      if (y > r.bottom) continue
      const row = rows[Number(el.dataset.row)]
      if (!row) return null
      const rel = (y - r.top) / r.height
      if (row.folder) {
        if (rel < 0.25) return before(row)
        if (rel > 0.75) {
          const first = childrenOf(row.id)[0]
          if (!row.folder.collapsed && first)
            return { parentId: row.id, beforeId: first, mark: { key: row.key, pos: 'after' } }
          return after(row)
        }
        return { parentId: row.id, beforeId: null, mark: { key: row.key, pos: 'into' } }
      }
      return rel < 0.5 ? before(row) : after(row)
    }
    // Below the last row: the end of the top level.
    return { parentId: null, beforeId: null, mark: { key: 'end', pos: 'after' } }
  }

  /** A folder can't go into itself or its subfolders. */
  const allowed = (dragged: string, tgt: Target): boolean =>
    !(folders.has(dragged) && tgt.parentId !== null && inside(tgt.parentId, dragged))

  function ondragover(e: DragEvent): void {
    const dragged = app.dragging
    if (!dragged) return
    const tgt = targetAt(e.clientY)
    if (!tgt || !allowed(dragged, tgt) || tgt.mark.key === dragged) {
      target = null
      return
    }
    e.preventDefault()
    target = tgt
  }

  function ondrop(e: DragEvent): void {
    const dragged = app.dragging
    if (!dragged || !target) return
    e.preventDefault()
    cmd({ type: 'pinnedMove', id: dragged, parentId: target.parentId, beforeId: target.beforeId })
    app.dragging = null
    target = null
  }

  function ondragleave(e: DragEvent): void {
    if (!list?.contains(e.relatedTarget as Node | null)) target = null
  }

  function oncontextmenu(e: MouseEvent): void {
    // Right click on an empty spot (not on a row): "New folder".
    if ((e.target as HTMLElement).closest('[data-row]')) return
    e.preventDefault()
    cmd({ type: 'pinnedMenu' })
  }
</script>

<div class="tree" bind:this={list} role="tree" tabindex="-1" {ondragover} {ondrop} {ondragleave} {oncontextmenu}>
  {#each rows as row, i (row.key)}
    {@const mark = target?.mark.key === row.key ? target.mark.pos : null}
    <div
      class="row"
      data-row={i}
      style:--depth={row.depth}
      class:mark-before={mark === 'before'}
      class:mark-after={mark === 'after'}
      class:mark-into={mark === 'into'}
      role="treeitem"
      aria-selected={row.id === ws.activeTabId}
      transition:fold
    >
      {#if row.folder}
        <FolderItem folder={row.folder} count={row.count} />
      {:else if row.tab}
        <TabItem
          tab={row.tab}
          active={row.tab.id === ws.activeTabId}
          loading={s.runtime.loading.includes(row.tab.id)}
          loaded={s.runtime.loaded.includes(row.tab.id)}
          prompting={s.prompts.some((p) => p.tabId === row.tab?.id)}
          dropBefore={false}
        />
      {/if}
    </div>
  {/each}
  {#if rows.length === 0}
    <div class="hint" class:mark={!!target}>{t('tabs.pinHint')}</div>
  {:else if target?.mark.key === 'end'}
    <div class="end"></div>
  {:else if !app.dragging}
    <!-- Once the pinned rows fill the section there's no empty spot left to right-click for a folder:
         this row shows up when the section is hovered (its place is kept, nothing jumps). -->
    <button class="add-folder" onclick={() => cmd({ type: 'folderNew', parentId: null })}>
      <Icon name="plus" size={13} />
      {t('folder.new')}
    </button>
  {/if}
</div>

<style>
  .tree {
    display: flex;
    flex-direction: column;
    gap: 2px;
    outline: none;
  }

  .row {
    position: relative;
    padding-left: calc(var(--depth) * 14px);
  }

  /* Where the dragged item will go: a line before/after the row (at the row's depth) or the folder lit up. */
  .row.mark-before::before,
  .row.mark-after::after {
    content: '';
    position: absolute;
    left: calc(var(--depth) * 14px + 6px);
    right: 6px;
    height: 2px;
    border-radius: 1px;
    background: color-mix(in oklab, var(--ws) 70%, white);
    z-index: 1;
  }

  .row.mark-before::before {
    top: -2px;
  }

  .row.mark-after::after {
    bottom: -2px;
  }

  .row.mark-into :global(.folder) {
    background: color-mix(in oklab, var(--ws) 35%, transparent);
    box-shadow: inset 0 0 0 2px color-mix(in oklab, var(--ws) 75%, white);
    color: var(--fg);
  }

  .hint {
    padding: 8px 10px;
    border: 1px dashed rgba(255, 255, 255, 0.14);
    border-radius: 9px;
    color: var(--fg-muted);
    font-size: 12px;
  }

  .hint.mark {
    border-color: color-mix(in oklab, var(--ws) 70%, white);
  }

  .add-folder {
    height: 24px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--fg-muted);
    font-size: 12px;
    text-align: left;
    opacity: 0;
    transition: opacity 0.15s;
  }

  .tree:hover .add-folder,
  .add-folder:focus-visible {
    opacity: 1;
  }

  .add-folder:hover {
    background: var(--hover);
    color: var(--fg);
  }

  @media (prefers-reduced-motion: reduce) {
    .add-folder {
      transition: none;
    }
  }

  .end {
    height: 2px;
    margin: 0 6px;
    border-radius: 1px;
    background: color-mix(in oklab, var(--ws) 70%, white);
  }
</style>
