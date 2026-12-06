<script lang="ts">
  import { tick } from 'svelte'

  import type { Workspace } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { app, cmd } from '../lib/state.svelte'
  import { swatch } from '../lib/theme'
  import Icon from './Icon.svelte'
  import SpaceGlyph from './SpaceGlyph.svelte'

  let { ws, hasTabs }: { ws: Workspace; hasTabs: boolean } = $props()

  let editing = $state(false)
  let draft = $state('')
  let input = $state<HTMLInputElement>()

  $effect(() => {
    if (app.renameRequest && app.renameRequest === ws.id) {
      app.renameRequest = null
      start()
    }
  })

  function start(): void {
    draft = ws.name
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
    if (name && name !== ws.name) cmd({ type: 'renameWorkspace', id: ws.id, name })
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter') commit()
    else if (e.key === 'Escape') {
      draft = ws.name
      editing = false
    }
  }
</script>

<div class="header">
  {#if ws.temporary}
    <span class="dot" style:background={swatch(ws)}></span>
  {:else}
    <!-- The space's icon (or its color dot): opens the icon picker under the header. -->
    <button
      class="glyph"
      class:open={app.iconPicker === ws.id}
      style:color={ws.color}
      data-icon-toggle
      title={t('wsIcon.change')}
      onclick={() => {
        app.colorPicker = null
        app.iconPicker = app.iconPicker === ws.id ? null : ws.id
      }}
    >
      {#if ws.icon}
        <SpaceGlyph {ws} size={15} />
      {:else}
        <span class="dot" style:background={swatch(ws)}></span>
      {/if}
    </button>
  {/if}
  {#if editing}
    <input bind:this={input} bind:value={draft} onblur={commit} {onkeydown} maxlength="40" spellcheck="false" />
  {:else}
    <button class="name" ondblclick={start} title={t('wsHeader.renameTitle')}>{ws.name}</button>
  {/if}
  <!-- New folder at the top of the pinned ones: shown while the sidebar's space is hovered (the
       pinned rows may leave no empty spot to right-click). -->
  <button
    class="new-folder"
    title={t('folder.new')}
    aria-label={t('folder.new')}
    onclick={() => cmd({ type: 'folderNew', parentId: null })}
  >
    <Icon name="folderPlus" size={14} />
  </button>
  {#if hasTabs}
    <button class="clear" title={t('wsHeader.clearTitle')} onclick={() => cmd({ type: 'clearTabs' })}>
      {t('wsHeader.clear')}
    </button>
  {/if}
</div>
{#if ws.temporary}
  <p class="hint">{t('wsHeader.tempHint')}</p>
{/if}

<style>
  .hint {
    margin: -2px 6px 8px;
    color: var(--fg-muted);
    font-size: 12px;
    line-height: 1.4;
  }

  .header {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 28px;
    padding: 0 6px;
    margin-bottom: 4px;
  }

  .glyph {
    width: 22px;
    height: 22px;
    margin: 0 -7px 0 -7px;
    flex: none;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
  }

  .glyph:hover,
  .glyph.open {
    background: var(--hover);
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }

  .name {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  input {
    flex: 1;
    min-width: 0;
    height: 24px;
    padding: 0 6px;
    border: 1px solid color-mix(in oklab, var(--ws) 70%, white);
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.35);
    font-weight: 600;
    outline: none;
  }

  .new-folder {
    width: 24px;
    height: 24px;
    flex: none;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--fg-muted);
    opacity: 0;
    transition: opacity 0.15s;
  }

  :global(.space:hover) .new-folder,
  .new-folder:focus-visible {
    opacity: 1;
  }

  .new-folder:hover {
    background: var(--hover);
    color: var(--fg);
  }

  @media (prefers-reduced-motion: reduce) {
    .new-folder {
      transition: none;
    }
  }

  .clear {
    border: 0;
    border-radius: 6px;
    padding: 2px 6px;
    background: none;
    color: var(--fg-muted);
    font-size: 12px;
  }

  .clear:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
