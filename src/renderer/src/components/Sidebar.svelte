<script lang="ts">
  import { untrack } from 'svelte'

  import { SIDEBAR_MAX, SIDEBAR_MIN, SIDEBAR_WIDTH, type UiState, type Workspace } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { spaceIn, spaceOut, switching } from '../lib/space-switch'
  import { app, cmd } from '../lib/state.svelte'
  import AddressBar from './AddressBar.svelte'
  import ColorPicker from './ColorPicker.svelte'
  import Downloads from './Downloads.svelte'
  import Icon from './Icon.svelte'
  import IconPicker from './IconPicker.svelte'
  import PermissionCard from './PermissionCard.svelte'
  import PinnedTree from './PinnedTree.svelte'
  import TabList from './TabList.svelte'
  import TitleBar from './TitleBar.svelte'
  import UpdateCard from './UpdateCard.svelte'
  import WhatsNewCard from './WhatsNewCard.svelte'
  import WorkspaceBar from './WorkspaceBar.svelte'
  import WorkspaceHeader from './WorkspaceHeader.svelte'

  let { s, ws }: { s: UiState; ws: Workspace } = $props()

  const activeTab = $derived(ws.tabs.find((t) => t.id === ws.activeTabId) ?? null)

  // Which way a space switch slides: known before the new space is rendered.
  let shown = untrack(() => ws.id)
  $effect.pre(() => {
    if (ws.id === shown) return
    switching(
      s.workspaces.map((w) => w.id),
      shown,
      ws.id,
    )
    shown = ws.id
  })

  // ---------- Resizing: dragging the right edge ----------

  let resize = $state<{ startX: number; startWidth: number } | null>(null)
  let queued = false

  function down(e: PointerEvent): void {
    if (e.button !== 0) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    resize = { startX: e.clientX, startWidth: s.sidebarWidth }
  }

  function move(e: PointerEvent): void {
    if (!resize) return
    const width = Math.round(resize.startWidth + e.clientX - resize.startX)
    app.sidebarWidth = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, width))
    // The sidebar follows the mouse right away; the main process (the page) gets at most one update per frame.
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      if (resize && app.sidebarWidth !== null) cmd({ type: 'sidebarWidth', width: app.sidebarWidth })
    })
  }

  function up(): void {
    if (!resize) return
    resize = null
    if (app.sidebarWidth !== null) cmd({ type: 'sidebarWidth', width: app.sidebarWidth, done: true })
  }

  /** Double click on the edge: the default width. */
  function reset(): void {
    app.sidebarWidth = SIDEBAR_WIDTH
    cmd({ type: 'sidebarWidth', width: SIDEBAR_WIDTH, done: true })
  }

  // The main process has the new width: the UI goes back to its state.
  $effect(() => {
    if (!resize && app.sidebarWidth === s.sidebarWidth) app.sidebarWidth = null
  })

  function onmouseleave(): void {
    // A temporarily shown sidebar hides as soon as the mouse leaves it (unless typing or resizing is in progress).
    if (s.sidebarHidden && s.peek && !resize && document.activeElement?.tagName !== 'INPUT') {
      cmd({ type: 'peek', on: false })
    }
  }

  function onmouseenter(): void {
    // Back from the title bar's drag area (which counts as leaving): the main process stops waiting
    // for the cursor to leave, and hiding goes by onmouseleave again.
    if (s.sidebarHidden && s.peek) cmd({ type: 'peek', on: true })
  }
</script>

<aside class="sidebar" {onmouseleave} {onmouseenter}>
  <TitleBar {s} />
  <AddressBar {s} tab={activeTab} />
  {#if s.extensionsPartition}
    <!-- Extension buttons of the active space. The component is recreated for each space:
         on a partition change it would stay subscribed to the old one. -->
    {#key s.extensionsPartition}
      <div class="extensions">
        <browser-action-list partition={s.extensionsPartition} alignment="bottom right"></browser-action-list>
      </div>
    {/key}
  {/if}
  <PermissionCard prompts={s.prompts.filter((p) => p.tabId === ws.activeTabId)} />
  <!-- The space's own content. On a switch the old one slides out while the new one slides in
       (lib/space-switch.ts); a keyed each keeps the outgoing one showing its own space meanwhile. -->
  <div class="spaces">
    {#each [ws] as w (w.id)}
      <div class="space" in:spaceIn out:spaceOut>
        <WorkspaceHeader ws={w} hasTabs={w.tabs.some((t) => !t.pinned)} />
        {#if app.iconPicker === w.id && !w.temporary}
          <IconPicker ws={w} />
        {/if}
        {#if app.colorPicker === w.id}
          <ColorPicker ws={w} />
        {/if}
        <div class="scroll">
          <PinnedTree ws={w} {s} />
          <div class="sep"></div>
          <button class="new-tab" onclick={() => (app.focusRequest = 'new')}>
            <Icon name="plus" size={14} />
            {t('sidebar.newTab')}
          </button>
          <TabList tabs={w.tabs.filter((t) => !t.pinned)} ws={w} {s} pinned={false} />
        </div>
      </div>
    {/each}
  </div>
  {#if s.whatsNew}
    <WhatsNewCard version={s.whatsNew} />
  {/if}
  {#if s.update}
    <UpdateCard update={s.update} />
  {/if}
  {#if s.downloads.length}
    <Downloads downloads={s.downloads} />
  {/if}
  <WorkspaceBar {s} />
  <div
    class="resize"
    class:active={!!resize}
    role="separator"
    aria-orientation="vertical"
    title={t('sidebar.resize')}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    ondblclick={reset}
  ></div>
</aside>

<style>
  .sidebar {
    position: relative;
    width: var(--sidebar-width);
    flex: none;
    display: flex;
    flex-direction: column;
    padding: 4px 6px 8px 8px;
  }

  /* The right edge: in the sidebar's own padding (the page starts right after it). */
  .resize {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 6px;
    cursor: ew-resize;
    -webkit-app-region: no-drag;
    z-index: 2;
  }

  .resize::after {
    content: '';
    position: absolute;
    top: 8px;
    bottom: 8px;
    right: 2px;
    width: 2px;
    border-radius: 1px;
    background: transparent;
    transition: background 0.15s;
  }

  .resize:hover::after,
  .resize.active::after {
    background: color-mix(in oklab, var(--ws) 70%, white);
  }

  /* The outgoing and the incoming space in the same cell, one over the other; clipped at the sides. */
  .spaces {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    overflow: hidden;
    /* Room for the scrollbar, which .scroll moves out into the sidebar's padding. */
    margin-right: -4px;
  }

  .space {
    grid-area: 1 / 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding-right: 4px;
  }

  .scroll {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    margin-right: -4px;
    padding-right: 4px;
  }

  .extensions {
    display: flex;
    padding: 2px 4px 4px;
  }

  browser-action-list {
    --browser-action-hover-bg: var(--hover);
  }

  .sep {
    height: 1px;
    margin: 8px 6px;
    background: rgba(255, 255, 255, 0.1);
  }

  .new-tab {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: 9px;
    background: none;
    color: var(--fg-muted);
    text-align: left;
  }

  .new-tab:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
