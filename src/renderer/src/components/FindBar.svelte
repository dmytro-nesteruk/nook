<script lang="ts">
  import { t } from '../lib/i18n.svelte'
  import { tick } from 'svelte'
  import type { OverlayState } from '../../../shared/types'
  import Icon from './Icon.svelte'

  let { s }: { s: Extract<OverlayState, { mode: 'find' }> } = $props()

  let text = $state('')
  let input = $state<HTMLInputElement>()

  // Відкриття (Ctrl+F): поле отримує попередній запит, фокус і виділення.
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
    !text ? '' : s.query !== text ? '' : s.total === 0 ? t('find.noMatches') : t('find.count', { active: s.active, total: s.total }),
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
    /* Шар 68 px заввишки: картка 44 px притиснута до низу з відступом 12 px, зверху місце для тіні. */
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
