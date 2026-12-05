<script lang="ts">
  import { tick } from 'svelte'

  import type { OverlayState } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import Icon from './Icon.svelte'

  let { s }: { s: Extract<OverlayState, { mode: 'find' }> } = $props()

  let text = $state('')
  let input = $state<HTMLInputElement>()

  // On open (Ctrl+F): the field gets the previous query, focus and selection.
  $effect(() => {
    if (!s.select) return
    text = s.query
    void tick().then(() => {
      input?.focus()
      input?.select()
    })
  })

  const cmd = window.nook.cmd
  const step = (dir: 1 | -1): void => cmd({ type: 'find', text, dir })

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      step(e.shiftKey ? -1 : 1)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cmd({ type: 'findClose' })
    }
  }

  const status = $derived(
    !text
      ? ''
      : s.query !== text
        ? ''
        : s.total === 0
          ? t('find.noMatches')
          : t('find.count', { active: s.active, total: s.total }),
  )
</script>

<div class="card" class:none={!!text && s.query === text && s.total === 0}>
  <input
    bind:this={input}
    bind:value={text}
    oninput={() => cmd({ type: 'find', text })}
    {onkeydown}
    placeholder={t('find.placeholder')}
    spellcheck="false"
  />
  <span class="status">{status}</span>
  <button title={t('find.prev')} disabled={!s.total} onclick={() => step(-1)}>
    <Icon name="up" size={14} />
  </button>
  <button title={t('find.next')} disabled={!s.total} onclick={() => step(1)}>
    <Icon name="down" size={14} />
  </button>
  <button title={t('find.close')} onclick={() => cmd({ type: 'findClose' })}>
    <Icon name="close" size={14} />
  </button>
</div>

<style>
  .card {
    width: 360px;
    max-width: calc(100% - 24px);
    height: 44px;
    /* Overlay is 68 px tall: the 44 px card sits at the bottom with a 12 px inset, room for the shadow above. */
    margin: 12px auto 0;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 6px 0 12px;
    border-radius: 12px;
    background: #24222b;
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 0 10px rgba(0, 0, 0, 0.3);
  }

  input {
    flex: 1;
    min-width: 0;
    height: 30px;
    border: 0;
    background: none;
    outline: none;
    user-select: text;
  }

  input::placeholder {
    color: var(--fg-muted);
  }

  .status {
    flex: none;
    padding: 0 6px;
    color: var(--fg-muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .none .status {
    color: #ff8a8a;
  }

  button {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--fg-muted);
  }

  button:hover:not(:disabled) {
    background: var(--hover);
    color: var(--fg);
  }

  button:disabled {
    opacity: 0.35;
  }
</style>
