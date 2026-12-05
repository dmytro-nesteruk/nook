<script lang="ts">
  import type { UiState } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { keys } from '../lib/platform'
  import { cmd } from '../lib/state.svelte'
  import { swatch } from '../lib/theme'
  import Icon from './Icon.svelte'
  import SpaceGlyph from './SpaceGlyph.svelte'

  let { s }: { s: UiState } = $props()
</script>

<div class="footer">
  <button
    class="add settings"
    title={t('wsBar.settings', { keys: keys('Ctrl+,') })}
    onclick={() => cmd({ type: 'openSettings' })}
  >
    <Icon name="settings" size={15} />
  </button>
  <div class="bar">
    {#each s.workspaces as w, i (w.id)}
      <button
        class="ws"
        class:active={w.id === s.activeWorkspaceId}
        class:temp={w.temporary}
        style:--c={w.color}
        style:--sw={swatch(w)}
        style:--sw-dim={swatch(w, 30)}
        title={(w.temporary ? t('wsBar.tempTitle', { name: w.name }) : w.name) +
          (i < 9 ? ` (${keys(`Ctrl+${i + 1}`)})` : '')}
        onclick={() => cmd({ type: 'switchWorkspace', id: w.id })}
        oncontextmenu={(e) => {
          e.preventDefault()
          cmd({ type: 'workspaceMenu', id: w.id })
        }}
      >
        <SpaceGlyph ws={w} />
      </button>
    {/each}
    <button class="add" title={t('wsBar.newSpace')} onclick={() => cmd({ type: 'addWorkspace' })}>
      <Icon name="plus" size={14} />
    </button>
    {#if !s.workspaces.some((w) => w.temporary)}
      <button
        class="add"
        title={t('wsBar.tempSpace', { keys: keys('Ctrl+Shift+N') })}
        onclick={() => cmd({ type: 'addWorkspace', temporary: true })}
      >
        <Icon name="ghost" size={14} />
      </button>
    {/if}
  </div>
</div>

<style>
  /* Gear on the left, spaces in the center; the right column is empty so the center doesn't shift. */
  .footer {
    display: grid;
    grid-template-columns: 26px 1fr 26px;
    align-items: end;
    gap: 4px;
  }

  .settings {
    margin-bottom: 2px;
    border-radius: 7px;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    padding: 8px 0 2px;
  }

  button {
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--fg-muted);
    font-size: 12px;
    font-weight: 700;
  }

  .ws {
    background: var(--sw-dim);
    color: var(--fg);
    opacity: 0.65;
  }

  .ws:hover {
    opacity: 1;
  }

  .ws.active {
    opacity: 1;
    background: var(--sw);
    box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.85);
  }

  /* Temporary: a dashed ring instead of a solid color. */
  .ws.temp {
    background: none;
    outline: 1.5px dashed var(--c);
    outline-offset: -1.5px;
  }

  .ws.temp.active {
    background: color-mix(in oklab, var(--c) 35%, transparent);
    box-shadow: none;
    outline-color: rgba(255, 255, 255, 0.85);
  }

  .add:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
