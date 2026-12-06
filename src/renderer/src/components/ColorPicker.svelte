<script lang="ts">
  // The space's color picker, as in Arc: under the space's header ("Color…" in the space's menu).
  // Up to 3 dots on a color wheel (more than one: the window background becomes a gradient), the tint,
  // transparency, grain and the preset looks (gradients, as new spaces get). Changes show live: they go to the main process at most once a frame.
  import { onMount, untrack } from 'svelte'

  import {
    GLASS_MAX,
    MAX_COLORS,
    SPACE_THEMES,
    TINT_DEFAULT,
    TINT_MAX,
    TINT_MIN,
    type Workspace,
  } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { app, cmd } from '../lib/state.svelte'
  import { hexToHs, hslToHex } from '../lib/theme'
  import Icon from './Icon.svelte'

  let { ws }: { ws: Workspace } = $props()

  /** The wheel's size and how far from its rim a dot's center may go. */
  const SIZE = 150
  const R = SIZE / 2 - 8

  // Local copies: the wheel follows the mouse at once, the main process catches up.
  let colors = $state<string[]>(untrack(() => (ws.colors && ws.colors.length > 1 ? [...ws.colors] : [ws.color])))
  let tint = $state(untrack(() => ws.tint ?? TINT_DEFAULT))
  let glass = $state(untrack(() => ws.glass ?? 0))
  let grain = $state(untrack(() => ws.grain ?? 0))
  let mica = $state(untrack(() => !!ws.mica))
  let frost = $state(untrack(() => !!ws.frost))
  let selected = $state(0)
  let dragging = $state(false)
  let root = $state<HTMLDivElement>()
  let wheel = $state<HTMLDivElement>()

  const dots = $derived(
    colors.map((c) => {
      const { h, s } = hexToHs(c)
      const r = s * R
      return { x: SIZE / 2 + r * Math.cos((h * Math.PI) / 180), y: SIZE / 2 + r * Math.sin((h * Math.PI) / 180) }
    }),
  )

  let queued = false
  function send(): void {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      cmd({ type: 'setWorkspaceTheme', id: ws.id, colors: [...colors], tint, glass, grain, mica, frost })
    })
  }

  /** The selected dot goes to where the pointer is (inside the wheel). */
  function moveTo(e: PointerEvent): void {
    if (!wheel) return
    const box = wheel.getBoundingClientRect()
    const dx = e.clientX - box.left - SIZE / 2
    const dy = e.clientY - box.top - SIZE / 2
    const h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
    const s = Math.min(1, Math.hypot(dx, dy) / R)
    colors[selected] = hslToHex(h, s)
    send()
  }

  function down(e: PointerEvent, index?: number): void {
    if (e.button !== 0) return
    e.preventDefault()
    if (index !== undefined) selected = index
    wheel?.setPointerCapture(e.pointerId)
    dragging = true
    // On a dot: just grab it. On the wheel: the selected dot jumps there.
    if (index === undefined) moveTo(e)
  }

  function move(e: PointerEvent): void {
    if (dragging) moveTo(e)
  }

  function up(): void {
    dragging = false
  }

  function add(): void {
    if (colors.length >= MAX_COLORS) return
    // A new color across the wheel from the last one, so the gradient is visible at once.
    const { h, s } = hexToHs(colors[colors.length - 1])
    colors.push(hslToHex((h + 360 / (MAX_COLORS + 1)) % 360, Math.max(s, 0.6)))
    selected = colors.length - 1
    send()
  }

  function remove(): void {
    if (colors.length < 2) return
    colors.splice(selected, 1)
    selected = Math.min(selected, colors.length - 1)
    send()
  }

  /** A preset look: its gradient, tint and grain (glass and the rest stay). */
  function preset(p: (typeof SPACE_THEMES)[number]): void {
    colors = [...p.colors]
    tint = p.tint
    grain = p.grain
    selected = 0
    send()
  }

  const isPreset = (p: (typeof SPACE_THEMES)[number]): boolean =>
    colors.length === p.colors.length && p.colors.every((c, i) => colors[i].toLowerCase() === c)

  const close = (): void => {
    app.colorPicker = null
  }

  onMount(() => {
    const onDown = (e: PointerEvent): void => {
      if (!root?.contains(e.target as Node)) close()
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  })

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
    }
  }
</script>

<div class="picker" bind:this={root} role="dialog" aria-label={t('wsColor.title')} tabindex="-1" {onkeydown}>
  <div
    class="wheel"
    class:dragging
    bind:this={wheel}
    style:width="{SIZE}px"
    style:height="{SIZE}px"
    role="presentation"
    onpointerdown={(e) => down(e)}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
  >
    {#each dots as d, i (i)}
      <button
        class="dot"
        class:selected={i === selected}
        style:left="{d.x}px"
        style:top="{d.y}px"
        style:background={colors[i]}
        aria-label={colors[i]}
        onpointerdown={(e) => {
          e.stopPropagation()
          down(e, i)
        }}
      ></button>
    {/each}
  </div>

  <div class="row">
    <span class="label">{t('wsColor.colors')}</span>
    <span class="swatches">
      {#each colors as c, i (i)}
        <button
          class="swatch"
          class:selected={i === selected}
          style:background={c}
          aria-label={c}
          onclick={() => (selected = i)}
        ></button>
      {/each}
    </span>
    <button class="tool" title={t('wsColor.remove')} disabled={colors.length < 2} onclick={remove}>
      <Icon name="minus" size={14} />
    </button>
    <button class="tool" title={t('wsColor.add')} disabled={colors.length >= MAX_COLORS} onclick={add}>
      <Icon name="plus" size={14} />
    </button>
  </div>

  <label class="row tint">
    <span class="label">{t('wsColor.tint')}</span>
    <input type="range" min={TINT_MIN} max={TINT_MAX} step="0.01" bind:value={tint} oninput={send} />
  </label>
  {#if app.s?.canGlass}
    <label class="row tint">
      <span class="label">{t('wsColor.glass')}</span>
      <input type="range" min="0" max={GLASS_MAX} step="0.01" bind:value={glass} oninput={send} />
    </label>
    {#if app.s.canMica && glass > 0}
      <!-- What shows through: the windows behind, blurred, or only the wallpaper's tint. -->
      <div class="row">
        <span class="label">{t('wsColor.material')}</span>
        <span class="segments" role="radiogroup" aria-label={t('wsColor.material')}>
          {#each [false, true] as m (m)}
            <button
              role="radio"
              aria-checked={mica === m}
              class:on={mica === m}
              onclick={() => {
                mica = m
                send()
              }}>{t(m ? 'wsColor.mica' : 'wsColor.acrylic')}</button
            >
          {/each}
        </span>
      </div>
    {/if}
  {/if}
  <label class="row tint">
    <span class="label">{t('wsColor.grain')}</span>
    <input type="range" min="0" max="1" step="0.01" bind:value={grain} oninput={send} />
  </label>
  <label class="row">
    <span class="label">{t('wsColor.frost')}</span>
    <input class="switch" type="checkbox" bind:checked={frost} onchange={send} />
  </label>

  <div class="presets" role="group" aria-label={t('wsColor.presets')}>
    {#each SPACE_THEMES as p (p.name)}
      <button
        class="swatch"
        class:selected={isPreset(p)}
        style:background="linear-gradient(135deg, {p.colors[0]}, {p.colors[1]})"
        title={t(p.name)}
        aria-label={t(p.name)}
        onclick={() => preset(p)}
      ></button>
    {/each}
  </div>

  <button class="done" onclick={close}>{t('wsColor.done')}</button>
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    margin: 0 2px 8px;
    padding: 12px 10px 8px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.22);
    outline: none;
  }

  /* Hue around (red on the right, clockwise), gray in the middle: saturation grows to the rim. */
  .wheel {
    position: relative;
    align-self: center;
    border-radius: 50%;
    background:
      radial-gradient(circle closest-side, hsl(0 0% 62%), transparent),
      conic-gradient(
        from 90deg,
        hsl(0 100% 62%),
        hsl(60 100% 62%),
        hsl(120 100% 62%),
        hsl(180 100% 62%),
        hsl(240 100% 62%),
        hsl(300 100% 62%),
        hsl(360 100% 62%)
      );
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
    cursor: crosshair;
    touch-action: none;
  }

  .dot {
    position: absolute;
    width: 16px;
    height: 16px;
    margin: -8px 0 0 -8px;
    padding: 0;
    border: 2px solid rgba(255, 255, 255, 0.85);
    border-radius: 50%;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
    cursor: grab;
  }

  .dot.selected {
    width: 20px;
    height: 20px;
    margin: -10px 0 0 -10px;
    border: 3px solid white;
    z-index: 1;
  }

  .wheel.dragging,
  .wheel.dragging .dot {
    cursor: grabbing;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .label {
    flex: 1;
    color: var(--fg-muted);
    font-size: 12px;
  }

  .swatches,
  .presets {
    display: flex;
    gap: 5px;
  }

  .presets {
    justify-content: space-between;
  }

  .swatch {
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.15);
  }

  .swatch.selected {
    box-shadow:
      0 0 0 2px #1b1a20,
      0 0 0 3.5px white;
  }

  .tool {
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: var(--hover);
    color: var(--fg);
  }

  .tool:hover:not(:disabled) {
    background: var(--active);
  }

  .tool:disabled {
    opacity: 0.35;
  }

  .tint input {
    flex: 1.4;
    min-width: 0;
    accent-color: white;
  }

  .segments {
    display: flex;
    padding: 2px;
    border-radius: 7px;
    background: rgba(0, 0, 0, 0.25);
  }

  .segments button {
    padding: 2px 8px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--fg-muted);
    font-size: 12px;
  }

  .segments button.on {
    background: var(--active);
    color: var(--fg);
  }

  /* A switch drawn over the checkbox. */
  .switch {
    appearance: none;
    position: relative;
    width: 30px;
    height: 17px;
    margin: 0;
    border-radius: 9px;
    background: rgba(255, 255, 255, 0.16);
    transition: background 0.15s;
  }

  .switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: white;
    transition: transform 0.15s;
  }

  .switch:checked {
    background: color-mix(in oklab, var(--ws) 80%, white);
  }

  .switch:checked::after {
    transform: translateX(13px);
  }

  .done {
    padding: 5px;
    border: 0;
    border-radius: 7px;
    background: var(--hover);
    color: var(--fg);
    font-size: 12px;
  }

  .done:hover {
    background: var(--active);
  }
</style>
