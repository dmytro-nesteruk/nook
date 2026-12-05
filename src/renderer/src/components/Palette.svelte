<script lang="ts">
  import { tick } from 'svelte'

  import type { OverlayState } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { type PaletteItem, buildItems } from '../lib/palette'
  import Icon from './Icon.svelte'

  let { s }: { s: Extract<OverlayState, { mode: 'palette' }> } = $props()

  let query = $state('')
  let selected = $state(0)
  let input = $state<HTMLInputElement>()
  let list = $state<HTMLDivElement>()

  // Every open (new seq): empty field with focus.
  $effect(() => {
    void s.seq
    query = ''
    selected = 0
    void tick().then(() => input?.focus())
  })

  const items = $derived(buildItems(query, s.tabs, s.actions))
  const cmd = window.nook.cmd

  function run(item: PaletteItem | undefined): void {
    if (item) cmd({ type: 'paletteRun', kind: item.kind, id: item.id })
  }

  function move(delta: number): void {
    if (!items.length) return
    selected = (selected + delta + items.length) % items.length
    void tick().then(() => list?.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }))
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown') move(1)
    else if (e.key === 'ArrowUp') move(-1)
    else if (e.key === 'Enter') run(items[selected])
    else if (e.key === 'Escape') cmd({ type: 'paletteClose' })
    else return
    e.preventDefault()
  }
</script>

<!-- Backdrop: clicking outside the card closes the palette. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onmousedown={(e) => e.target === e.currentTarget && cmd({ type: 'paletteClose' })}>
  <div class="card">
    <div class="search">
      <Icon name="search" size={16} />
      <input
        bind:this={input}
        bind:value={query}
        oninput={() => (selected = 0)}
        {onkeydown}
        placeholder={t('palette.placeholder')}
        spellcheck="false"
      />
    </div>
    {#if items.length}
      <div class="list" bind:this={list}>
        {#each items as item, i (item.kind + item.id)}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div class="row" class:sel={i === selected} onmousemove={() => (selected = i)} onclick={() => run(item)}>
            <span class="icon">
              {#if item.kind === 'tab'}
                {#if item.favicon}<img src={item.favicon} alt="" />{:else}<span
                    class="dot"
                    style:background={item.color}
                  ></span>{/if}
              {:else if item.kind === 'open'}
                <Icon name="search" size={14} />
              {:else}
                <Icon name="bolt" size={14} />
              {/if}
            </span>
            <span class="label">{item.label}</span>
            {#if item.kind === 'action'}
              {#if item.hint}<kbd>{item.hint}</kbd>{/if}
            {:else}
              <span class="detail">{item.detail}</span>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding-top: 16vh;
    background: rgba(10, 8, 16, 0.28);
  }

  .card {
    width: 600px;
    max-width: calc(100% - 32px);
    border-radius: 14px;
    background: #24222b;
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 52px;
    padding: 0 16px;
    color: var(--fg-muted);
  }

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: none;
    outline: none;
    font-size: 16px;
    color: var(--fg);
    user-select: text;
  }

  input::placeholder {
    color: var(--fg-muted);
  }

  .list {
    max-height: min(400px, 52vh);
    overflow-y: auto;
    padding: 6px;
    border-top: 1px solid rgba(255, 255, 255, 0.07);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 38px;
    padding: 0 10px;
    border-radius: 8px;
  }

  .row.sel {
    background: rgba(255, 255, 255, 0.09);
  }

  .icon {
    width: 18px;
    display: grid;
    place-items: center;
    flex: none;
    color: var(--fg-muted);
  }

  .icon img {
    width: 16px;
    height: 16px;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail {
    flex: 0 1 auto;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--fg-muted);
    font-size: 12px;
  }

  kbd {
    flex: none;
    padding: 1px 6px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.07);
    color: var(--fg-muted);
    font-family: inherit;
    font-size: 11px;
    line-height: 18px;
  }
</style>
