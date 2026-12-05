<script lang="ts">
  import { tick } from 'svelte'
  import type { Workspace } from '../../../shared/types'
  import { app, cmd } from '../lib/state.svelte'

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
  <span class="dot" style:background={ws.color}></span>
  {#if editing}
    <input bind:this={input} bind:value={draft} onblur={commit} {onkeydown} maxlength="40" spellcheck="false" />
  {:else}
    <button class="name" ondblclick={start} title="Двічі клацніть, щоб перейменувати">{ws.name}</button>
  {/if}
  {#if hasTabs}
    <button class="clear" title="Закрити всі незакріплені вкладки" onclick={() => cmd({ type: 'clearTabs' })}>
      Очистити
    </button>
  {/if}
</div>
{#if ws.temporary}
  <p class="hint">Нічого не зберігається: вкладки, cookies і дані сайтів зітруться, коли ви закриєте цей простір або Nook.</p>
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
