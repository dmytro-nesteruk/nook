<script lang="ts">
  // Split view in the tab list: one row containing the pane tabs from left to right.
  // Clicking a part focuses that pane; the menu and middle click act on the specific tab.
  import type { Split, Tab } from '../../../shared/types'
  import { firstGrapheme, prettyUrl } from '../lib/format'
  import { app, cmd } from '../lib/state.svelte'

  let {
    split,
    tabs,
    activeTabId,
    loading,
    dropBefore,
  }: { split: Split; tabs: Tab[]; activeTabId: string | null; loading: string[]; dropBefore: boolean } = $props()

  const members = $derived(split.tabs.map((id) => tabs.find((t) => t.id === id)).filter((t): t is Tab => !!t))
  const active = $derived(!!activeTabId && split.tabs.includes(activeTabId))
  /** Drag the split view as its first tab: the main process moves the whole group. */
  const dragId = $derived(members[0]?.id ?? '')

  function ondragstart(e: DragEvent): void {
    app.dragging = dragId
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }
</script>

<div
  class="tab split"
  class:active
  class:dragging={app.dragging === dragId}
  class:drop-before={dropBefore}
  data-id={dragId}
  draggable="true"
  role="group"
  {ondragstart}
  ondragend={() => (app.dragging = null)}
>
  {#each members as tab (tab.id)}
    {@const title = tab.title || prettyUrl(tab.url)}
    <button
      class="part"
      class:focused={active && tab.id === activeTabId}
      class:loading={loading.includes(tab.id)}
      title={`${title}\n${tab.url}`}
      onclick={() => cmd({ type: 'activateTab', tabId: tab.id })}
      onmousedown={(e) => {
        if (e.button === 1) e.preventDefault()
      }}
      onauxclick={(e) => {
        if (e.button === 1) cmd({ type: 'closeTab', tabId: tab.id })
      }}
      oncontextmenu={(e) => {
        e.preventDefault()
        cmd({ type: 'tabMenu', tabId: tab.id })
      }}
    >
      <span class="icon">
        {#if tab.favicon}
          <img src={tab.favicon} alt="" draggable="false" />
        {:else}
          <span class="letter">{firstGrapheme(prettyUrl(tab.url))}</span>
        {/if}
      </span>
      <span class="title">{title}</span>
    </button>
  {/each}
</div>

<style>
  .split {
    position: relative;
    display: flex;
    gap: 2px;
    height: 34px;
    padding: 3px;
    border-radius: 9px;
  }

  .split:hover {
    background: var(--hover);
  }

  .split.active {
    background: var(--active);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  }

  .split.dragging {
    opacity: 0.4;
  }

  .split.drop-before::before {
    content: '';
    position: absolute;
    left: 6px;
    right: 6px;
    top: -2px;
    height: 2px;
    border-radius: 1px;
    background: color-mix(in oklab, var(--ws) 70%, white);
  }

  .part {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 7px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--fg-muted);
    text-align: left;
  }

  .part:hover {
    background: var(--hover);
    color: var(--fg);
  }

  /* The currently focused pane. */
  .part.focused {
    background: rgba(255, 255, 255, 0.1);
    color: var(--fg);
  }

  .icon {
    width: 16px;
    height: 16px;
    flex: none;
    display: grid;
    place-items: center;
  }

  .loading .icon {
    animation: pulse 1s ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      opacity: 0.3;
    }
  }

  img {
    width: 16px;
    height: 16px;
    border-radius: 3px;
  }

  .letter {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    background: color-mix(in oklab, var(--ws) 55%, #333);
    color: var(--fg);
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    text-align: center;
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
  }
</style>
