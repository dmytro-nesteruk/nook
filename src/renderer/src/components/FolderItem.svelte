<script lang="ts">
  // A folder row in the pinned section: click — open/close, double click or the menu — rename,
  // right click — the folder menu. Dragged like a tab (PinnedTree handles the drop).
  import { tick } from 'svelte'

  import type { Folder } from '../../../shared/types'
  import { folding } from '../lib/fold'
  import { t } from '../lib/i18n.svelte'
  import { app, cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let { folder, count }: { folder: Folder; count: number } = $props()

  let editing = $state(false)
  let draft = $state('')
  let input = $state<HTMLInputElement>()

  function toggle(): void {
    if (editing) return
    folding()
    cmd({ type: 'folderToggle', id: folder.id })
  }

  // A new folder (or "Rename" in its menu): the main process asks to edit the name.
  $effect(() => {
    if (app.renameRequest && app.renameRequest === folder.id) {
      app.renameRequest = null
      start()
    }
  })

  function start(): void {
    draft = folder.name
    editing = true
    void tick().then(() => {
      input?.focus()
      input?.select()
    })
  }

  function commit(): void {
    if (!editing) return
    editing = false
    const name = draft.trim()
    if (name && name !== folder.name) cmd({ type: 'folderRename', id: folder.id, name })
  }

  function onkeydown(e: KeyboardEvent): void {
    // Not up to the row: there Enter opens/closes the folder.
    e.stopPropagation()
    if (e.key === 'Enter') commit()
    else if (e.key === 'Escape') editing = false
  }

  function ondragstart(e: DragEvent): void {
    if (editing) return e.preventDefault()
    app.dragging = folder.id
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }
</script>

<div
  class="folder"
  class:dragging={app.dragging === folder.id}
  data-id={folder.id}
  draggable={!editing}
  role="button"
  tabindex="-1"
  aria-expanded={!folder.collapsed}
  onclick={toggle}
  onkeydown={(e) => e.key === 'Enter' && toggle()}
  ondblclick={(e) => {
    e.stopPropagation()
    start()
  }}
  oncontextmenu={(e) => {
    e.preventDefault()
    cmd({ type: 'folderMenu', id: folder.id })
  }}
  {ondragstart}
  ondragend={() => (app.dragging = null)}
>
  <span class="chevron" class:open={!folder.collapsed}><Icon name="forward" size={12} /></span>
  <span class="icon"><Icon name="folder" size={15} /></span>
  {#if editing}
    <input
      bind:this={input}
      bind:value={draft}
      onblur={commit}
      {onkeydown}
      onclick={(e) => e.stopPropagation()}
      maxlength="60"
      spellcheck="false"
    />
  {:else}
    <span class="title">{folder.name}</span>
    {#if folder.collapsed}
      <span class="count">{count || t('folder.empty')}</span>
    {/if}
  {/if}
</div>

<style>
  .folder {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 6px 0 4px;
    border-radius: 9px;
    color: var(--fg-muted);
    outline: none;
  }

  .folder:hover {
    background: var(--hover);
    color: var(--fg);
  }

  .folder.dragging {
    opacity: 0.4;
  }

  .chevron {
    width: 14px;
    flex: none;
    display: grid;
    place-items: center;
    transition: transform 0.15s;
  }

  .chevron.open {
    transform: rotate(90deg);
  }

  .icon {
    width: 16px;
    flex: none;
    display: grid;
    place-items: center;
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 500;
  }

  .count {
    flex: none;
    font-size: 11px;
    opacity: 0.7;
  }

  input {
    flex: 1;
    min-width: 0;
    height: 24px;
    padding: 0 6px;
    border: 1px solid color-mix(in oklab, var(--ws) 60%, white);
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.25);
    color: var(--fg);
    font: inherit;
    font-size: 13px;
    outline: none;
  }
</style>
