<script lang="ts">
  // The space's icon picker: under the space's header (a click on its icon, or "Icon…" in the space's
  // menu). Picking an icon or "No icon" closes it, so do Escape and a click outside.
  import { onMount } from 'svelte'

  import { SPACE_ICONS, type SpaceIcon } from '../../../shared/space-icons'
  import type { Workspace } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { app, cmd } from '../lib/state.svelte'

  let { ws }: { ws: Workspace } = $props()

  let root = $state<HTMLDivElement>()
  const names = Object.keys(SPACE_ICONS) as SpaceIcon[]

  const close = (): void => {
    app.iconPicker = null
  }

  function pick(icon: SpaceIcon | null): void {
    cmd({ type: 'setWorkspaceIcon', id: ws.id, icon })
    close()
  }

  onMount(() => {
    root?.querySelector<HTMLButtonElement>('.icon.current, .icon')?.focus()
    const onDown = (e: PointerEvent): void => {
      // The header's icon button toggles the picker itself.
      const target = e.target as Element
      if (!root?.contains(target) && !target.closest('[data-icon-toggle]')) close()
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

<div
  class="picker"
  bind:this={root}
  style:--c={ws.color}
  role="dialog"
  aria-label={t('wsIcon.title')}
  tabindex="-1"
  {onkeydown}
>
  <div class="grid">
    {#each names as name (name)}
      <button class="icon" class:current={ws.icon === name} title={name} onclick={() => pick(name)}>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d={SPACE_ICONS[name]} />
        </svg>
      </button>
    {/each}
  </div>
  {#if ws.icon}
    <button class="none" onclick={() => pick(null)}>{t('wsIcon.none')}</button>
  {/if}
</div>

<style>
  .picker {
    margin: 0 2px 8px;
    padding: 6px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.22);
    outline: none;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(28px, 1fr));
    gap: 2px;
  }

  button {
    border: 0;
    background: none;
    color: var(--fg-muted);
  }

  .icon {
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 7px;
  }

  .icon:hover,
  .icon:focus-visible {
    background: var(--hover);
    color: var(--fg);
    outline: none;
  }

  .icon.current {
    background: color-mix(in oklab, var(--c) 35%, transparent);
    color: var(--fg);
  }

  .none {
    width: 100%;
    margin-top: 4px;
    padding: 5px;
    border-radius: 7px;
    font-size: 12px;
  }

  .none:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
