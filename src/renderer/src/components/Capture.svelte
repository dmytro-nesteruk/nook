<script lang="ts">
  // Screenshot mode (main/capture.ts): the overlay covers the active page. Dragging takes that area;
  // the bar at the bottom takes the visible part or the whole page; Esc leaves. The picture itself is
  // taken by the main process from the page's view: nothing of this overlay gets into it.
  import type { CaptureKey, OverlayState } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { dimIn, riseIn } from '../lib/pop'
  import { cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let { s }: { s: Extract<OverlayState, { mode: 'capture' }> } = $props()

  /** Where the drag started and where the cursor is now (the overlay's coordinates are the page's). */
  let from = $state<{ x: number; y: number } | null>(null)
  let to = $state<{ x: number; y: number } | null>(null)

  // Every start (new seq): no selection.
  $effect(() => {
    void s.seq
    from = to = null
  })

  const rect = $derived(
    from && to
      ? {
          x: Math.min(from.x, to.x),
          y: Math.min(from.y, to.y),
          width: Math.abs(to.x - from.x),
          height: Math.abs(to.y - from.y),
        }
      : null,
  )
  /** A click without a drag selects nothing. */
  const MIN = 4

  function down(e: PointerEvent): void {
    if (e.button !== 0) return
    if (e.currentTarget instanceof Element) e.currentTarget.setPointerCapture(e.pointerId)
    from = to = { x: e.clientX, y: e.clientY }
  }

  function move(e: PointerEvent): void {
    // Kept inside the page.
    if (from) to = { x: clamp(e.clientX, innerWidth), y: clamp(e.clientY, innerHeight) }
  }

  function up(): void {
    const r = rect
    from = to = null
    if (r && r.width >= MIN && r.height >= MIN) cmd({ type: 'capture', kind: 'area', rect: r })
  }

  /** The bar is centred by its transform: the transition keeps that. */
  const barIn = riseIn('translateX(-50%)')

  const clamp = (v: number, max: number): number => Math.min(Math.max(v, 0), max)

  // The overlay covers the page, so its wheel and scrolling keys are passed on to it: the area to
  // take can be scrolled to. Lines and pages (deltaMode 1, 2) become pixels.
  // (No preventDefault: Svelte listens to the wheel passively, and the overlay has nothing to scroll.)
  function onwheel(e: WheelEvent): void {
    const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1
    cmd({ type: 'captureScroll', x: e.clientX, y: e.clientY, dx: e.deltaX * k, dy: e.deltaY * k })
  }

  /** DOM key → Electron's keyCode for the keys that scroll. */
  const SCROLL_KEYS: Record<string, CaptureKey> = {
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Home: 'Home',
    End: 'End',
    ' ': 'Space',
  }

  function onkeydown(e: KeyboardEvent): void {
    const scrollKey = SCROLL_KEYS[e.key]
    if (scrollKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      cmd({ type: 'captureKey', key: scrollKey })
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (from) from = to = null
      else cmd({ type: 'captureCancel' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      cmd({ type: 'capture', kind: 'visible' })
    }
  }
</script>

<svelte:window {onkeydown} />

<div
  in:dimIn
  class="layer"
  class:selecting={!!rect}
  role="presentation"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={() => (from = to = null)}
  {onwheel}
>
  {#if rect}
    <div
      class="sel"
      style:left="{rect.x}px"
      style:top="{rect.y}px"
      style:width="{rect.width}px"
      style:height="{rect.height}px"
    >
      <span class="size" class:inside={rect.y < 26}>{Math.round(rect.width)} × {Math.round(rect.height)}</span>
    </div>
  {/if}
</div>

<div class="bar" class:hidden={!!rect} in:barIn>
  <span class="hint">{t('capture.hint')}</span>
  <button onclick={() => cmd({ type: 'capture', kind: 'visible' })}>
    <Icon name="maximize" size={14} />
    {t('capture.visible')}
  </button>
  <button onclick={() => cmd({ type: 'capture', kind: 'full' })}>
    <Icon name="file" size={14} />
    {t('capture.full')}
  </button>
  <button
    class="close"
    title={t('capture.cancel')}
    aria-label={t('capture.cancel')}
    onclick={() => cmd({ type: 'captureCancel' })}
  >
    <Icon name="close" size={14} />
  </button>
</div>

<style>
  .layer {
    position: fixed;
    inset: 0;
    cursor: crosshair;
    background: rgba(0, 0, 0, 0.28);
  }

  /* While selecting, the dimming is around the selection: its shadow covers the rest. */
  .layer.selecting {
    background: none;
  }

  .sel {
    position: absolute;
    /* White with a dark line outside: seen on light and dark pages alike. */
    border: 1px solid rgba(255, 255, 255, 0.9);
    outline: 1px solid rgba(0, 0, 0, 0.35);
    box-shadow: 0 0 0 100vmax rgba(0, 0, 0, 0.38);
  }

  .size {
    position: absolute;
    left: -1px;
    bottom: calc(100% + 6px);
    padding: 2px 6px;
    border-radius: 5px;
    background: rgba(20, 19, 24, 0.85);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .size.inside {
    bottom: auto;
    top: 6px;
    left: 6px;
  }

  .bar {
    position: fixed;
    left: 50%;
    bottom: 16px;
    transform: translateX(-50%);
    max-width: calc(100% - 24px);
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 5px 5px 5px 12px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: #24222b;
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.45);
    white-space: nowrap;
  }

  /* Out of the way while dragging (an area can go under it). */
  .bar.hidden {
    opacity: 0;
    transition: opacity 0.12s;
    pointer-events: none;
  }

  .hint {
    margin-right: 6px;
    color: var(--fg-muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  button {
    height: 30px;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.07);
  }

  button:hover {
    background: rgba(255, 255, 255, 0.14);
  }

  .close {
    width: 30px;
    padding: 0;
    justify-content: center;
    background: none;
  }
</style>
