<script lang="ts">
  import { SIDEBAR_SLIDE_MS, SIDEBAR_WIDTH, SPLIT_MIN_SHARE } from '../../shared/types'
  import Sidebar from './components/Sidebar.svelte'
  import { t } from './lib/i18n.svelte'
  import { isMac } from './lib/platform'
  import { bgIn, bgOut } from './lib/space-switch'
  import { app, cmd } from './lib/state.svelte'
  import { GRAIN_STRENGTH, background, grain, inkOn } from './lib/theme'

  const s = $derived(app.s)
  const ws = $derived(s ? (s.workspaces.find((w) => w.id === s.activeWorkspaceId) ?? s.workspaces[0]) : null)
  const sidebarVisible = $derived(!!s && (!s.sidebarHidden || s.peek))
  const sidebarWidth = $derived(app.sidebarWidth ?? s?.sidebarWidth ?? SIDEBAR_WIDTH)

  // Split view dividers: in the gaps between panes (pages sit on top of the UI,
  // so only these gaps are reachable). While dragging, the main process re-lays out the panes live.
  const panes = $derived(s?.runtime.panes ?? [])
  const split = $derived(ws && panes.length > 1 ? ws.splits.find((sp) => sp.tabs.includes(panes[0].tabId)) : undefined)
  const dividers = $derived(
    panes.slice(1).map((p, i) => {
      const left = panes[i].x + panes[i].width
      return { i, x: left, y: p.y, width: p.x - left, height: p.height }
    }),
  )

  let drag: { i: number; startX: number; widths: number[]; splitId: string } | null = $state(null)
  let pending: number[] | null = null

  function send(sizes: number[]): void {
    // At most once per frame: one update per frame is enough for the main process.
    const first = !pending
    pending = sizes
    if (!first) return
    requestAnimationFrame(() => {
      if (drag && pending) cmd({ type: 'resizeSplit', splitId: drag.splitId, sizes: pending })
      pending = null
    })
  }

  function down(e: PointerEvent, i: number): void {
    if (e.button !== 0 || !split) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag = { i, startX: e.clientX, widths: panes.map((p) => p.width), splitId: split.id }
  }

  function move(e: PointerEvent): void {
    if (!drag) return
    const { i, widths } = drag
    const total = widths.reduce((a, w) => a + w, 0)
    const min = SPLIT_MIN_SHARE * total
    const pair = widths[i] + widths[i + 1]
    const left = Math.min(pair - min, Math.max(min, widths[i] + e.clientX - drag.startX))
    const next = [...widths]
    next[i] = left
    next[i + 1] = pair - left
    send(next.map((w) => w / total))
  }

  function up(): void {
    drag = null
  }

  /** Double click: equal panes. */
  function equalize(): void {
    if (split) cmd({ type: 'resizeSplit', splitId: split.id, sizes: split.tabs.map(() => 1 / split.tabs.length) })
  }

  cmd({ type: 'ready' })
</script>

{#if s && ws}
  <div
    class="root"
    class:still={s.reducedMotion}
    class:frost={ws.frost}
    style:--ws={ws.color}
    style:--on-ws={inkOn(ws.color)}
    style:--sidebar-width="{sidebarWidth}px"
    style:--slide="{SIDEBAR_SLIDE_MS}ms"
  >
    <!-- The background (lib/theme.ts), a layer per space: on a switch the new one fades in over the
         old one (lib/space-switch.ts); the keyed each keeps the old one with its own colors meanwhile. -->
    {#each [ws] as w (w.id)}
      <div class="bg" style:background={background(w)} in:bgIn out:bgOut></div>
    {/each}
    {#if ws.grain}
      {@const tile = grain()}
      <!-- Film grain (lib/theme.ts): over the background, under everything else. -->
      <div
        class="grain"
        style:opacity={ws.grain * GRAIN_STRENGTH}
        style:background-image={tile.url}
        style:background-size="{tile.size}px {tile.size}px"
      ></div>
    {/if}
    <!-- The sidebar slides out to the left when hidden (the main process moves the page along with it). -->
    <div class="side" class:hidden={!sidebarVisible} inert={!sidebarVisible}>
      <Sidebar {s} {ws} />
    </div>
    {#if !sidebarVisible}
      <!-- The page sits 8px from the window's left edge; hovering over that edge shows the sidebar
           temporarily. Fixed at the edge, not next to the sliding sidebar: otherwise it would pass
           under the mouse right after clicking "hide" and show the sidebar again. -->
      <div class="edge"></div>
      <div class="peek-zone" role="presentation" onmouseenter={() => cmd({ type: 'peek', on: true })}></div>
    {/if}
    <main class="main">
      <!-- Frame around the focused pane: slightly larger than the pane itself, so only the
           border in the gap between pages is visible (pages sit on top of the UI). -->
      {#each s.runtime.panes as pane (pane.tabId)}
        {#if pane.tabId === ws.activeTabId}
          <div
            class="pane-focus"
            style:left="{pane.x - 2}px"
            style:top="{pane.y - 2}px"
            style:width="{pane.width + 4}px"
            style:height="{pane.height + 4}px"
          ></div>
        {/if}
      {/each}
      {#each dividers as d (d.i)}
        <div
          class="divider"
          class:dragging={drag?.i === d.i}
          style:left="{d.x}px"
          style:top="{d.y}px"
          style:width="{d.width}px"
          style:height="{d.height}px"
          role="separator"
          aria-orientation="vertical"
          title={t('split.dividerTitle')}
          onpointerdown={(e) => down(e, d.i)}
          onpointermove={move}
          onpointerup={up}
          onpointercancel={up}
          ondblclick={equalize}
        ></div>
      {/each}
      {#if !ws.activeTabId}
        <div class="empty">
          <div class="logo">Nook</div>
          <p>{t('app.emptySpace', { name: ws.name })}</p>
          <p class="hint">
            {#if isMac}<kbd>⌘</kbd> <kbd>T</kbd>{:else}<kbd>Ctrl</kbd> + <kbd>T</kbd>{/if}
            {t('app.emptyHint')}
          </p>
        </div>
      {/if}
    </main>
  </div>
{/if}

<style>
  .root {
    height: 100%;
    display: flex;
    position: relative;
    /* Its own stacking context: the background layers (z-index -2) and the grain (-1) under the content. */
    isolation: isolate;
  }

  .bg {
    position: absolute;
    inset: 0;
    z-index: -2;
    pointer-events: none;
  }

  .grain {
    position: absolute;
    inset: 0;
    z-index: -1;
    mix-blend-mode: overlay;
    pointer-events: none;
    transition: opacity 0.3s;
  }

  .side {
    flex: none;
    display: flex;
    transition: margin-left var(--slide) cubic-bezier(0.33, 1, 0.68, 1); /* ease-out cubic, as in browser.ts */
  }

  .side.hidden {
    margin-left: calc(-1 * var(--sidebar-width));
  }

  .still .side {
    transition: none;
  }

  .edge {
    width: 8px;
    flex: none;
  }

  .peek-zone {
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    width: 8px;
    z-index: 1;
  }

  .main {
    flex: 1;
    position: relative;
    -webkit-app-region: drag;
  }

  /* Pane coordinates are relative to the window corner, so the frame is fixed relative to the window. */
  .pane-focus {
    position: fixed;
    border: 2px solid color-mix(in oklab, var(--ws) 75%, white);
    border-radius: 12px;
    pointer-events: none;
  }

  /* The window is dragged by empty areas (app-region: drag); the divider is excluded from that. */
  .divider {
    position: fixed;
    -webkit-app-region: no-drag;
    cursor: col-resize;
    display: grid;
    place-items: center;
  }

  .divider::after {
    content: '';
    width: 3px;
    height: 40px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.18);
    transition:
      background 0.15s,
      height 0.15s;
  }

  .divider:hover::after,
  .divider.dragging::after {
    height: 80px;
    background: color-mix(in oklab, var(--ws) 70%, white);
  }

  .empty {
    position: absolute;
    inset: 8px 8px 8px 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.22);
    color: var(--fg-muted);
  }

  .logo {
    font-size: 40px;
    font-weight: 700;
    letter-spacing: -1px;
    color: color-mix(in oklab, var(--ws) 60%, white);
    margin-bottom: 8px;
  }

  p {
    margin: 0;
  }

  kbd {
    padding: 1px 6px;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.1);
    font-family: inherit;
    font-size: 12px;
  }
</style>
