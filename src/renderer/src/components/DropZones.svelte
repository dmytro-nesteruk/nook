<script lang="ts">
  // Drop zones over the page while a tab is dragged from the list (browser.ts, startTabDrag).
  // The half of the pane under the cursor lights up: dropping puts the tab on that side of it.
  import type { OverlayState, PaneRect } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { cmd } from '../lib/state.svelte'

  let { s }: { s: Extract<OverlayState, { mode: 'drop' }> } = $props()

  let hover = $state<{ tabId: string; side: 'left' | 'right' } | null>(null)

  /** The pane of the dragged tab itself takes nothing; neither does anything when there are already 3 panes. */
  const accepts = (p: PaneRect): boolean => !s.full && p.tabId !== s.tabId

  function over(e: DragEvent, p: PaneRect): void {
    if (!accepts(p)) return
    e.preventDefault() // allows the drop here
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    hover = { tabId: p.tabId, side: e.clientX < p.x + p.width / 2 ? 'left' : 'right' }
  }

  function drop(e: DragEvent): void {
    e.preventDefault()
    if (hover) cmd({ type: 'dropTab', tabId: s.tabId, targetId: hover.tabId, side: hover.side })
    hover = null
  }
</script>

<div
  class="zones"
  style:--ws={s.color}
  role="presentation"
  ondragleave={(e) => e.target === e.currentTarget && (hover = null)}
>
  {#each s.panes as p (p.tabId)}
    <div
      class="pane"
      style:left="{p.x}px"
      style:top="{p.y}px"
      style:width="{p.width}px"
      style:height="{p.height}px"
      role="presentation"
      ondragover={(e) => over(e, p)}
      ondragleave={() => hover?.tabId === p.tabId && (hover = null)}
      ondrop={drop}
    >
      {#if hover?.tabId === p.tabId}
        <div class="half" class:right={hover.side === 'right'}></div>
      {/if}
    </div>
  {/each}
  {#if s.full}
    <div class="full">{t('drop.full')}</div>
  {/if}
</div>

<style>
  .zones {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.12);
  }

  .pane {
    position: absolute;
  }

  /* Where the tab will go: half of the pane, in the space's color. */
  .half {
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: 6px;
    width: calc(50% - 9px);
    border: 2px solid color-mix(in oklab, var(--ws) 75%, white);
    border-radius: 10px;
    background: color-mix(in oklab, var(--ws) 35%, transparent);
    pointer-events: none;
  }

  .half.right {
    left: auto;
    right: 6px;
  }

  .full {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    padding: 10px 16px;
    border-radius: 10px;
    background: rgba(27, 26, 32, 0.92);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    color: var(--fg-muted);
  }
</style>
