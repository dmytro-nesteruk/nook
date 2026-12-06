<script lang="ts">
  // The screenshot just taken (main/capture.ts): it is in the clipboard already; the card shows its
  // preview in the page's corner for a few seconds, with "Save". Hovering keeps it.
  import type { OverlayState } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { leaveMs, riseIn } from '../lib/pop'
  import { cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let { s }: { s: Extract<OverlayState, { mode: 'shot' }> } = $props()

  /** How long the card stays: untouched, and after "Saved". */
  const STAY_MS = 6000
  const SAVED_MS = 2000

  const cardIn = riseIn()

  let hover = $state(false)
  let saving = $state(false)
  /** Playing its way out (then the main process hides the overlay). */
  let leaving = $state(false)

  function dismiss(): void {
    if (leaving) return
    leaving = true
    setTimeout(() => cmd({ type: 'shotClose' }), leaveMs())
  }

  // The timer restarts with every new state (a new screenshot, "Saved") and doesn't run while the
  // cursor is on the card or the save dialog is open.
  $effect(() => {
    void s.seq
    saving = false
    leaving = false
  })
  $effect(() => {
    void s.seq
    const ms = s.saved ? SAVED_MS : STAY_MS
    if (hover || saving) return
    const timer = setTimeout(dismiss, ms)
    return () => clearTimeout(timer)
  })

  function save(): void {
    saving = true
    cmd({ type: 'shotSave' })
  }
</script>

<div
  class="card"
  class:leaving
  in:cardIn
  role="status"
  onpointerenter={() => (hover = true)}
  onpointerleave={() => (hover = false)}
>
  <img src={s.preview} alt="" />
  <div class="row">
    <span class="done" title={`${s.width} × ${s.height}`}>
      <Icon name="check" size={14} />
      {t(s.saved ? 'shot.saved' : 'shot.copied')}
    </span>
    {#if !s.saved}
      <button class="save" disabled={saving} onclick={save}>{t('shot.save')}</button>
    {/if}
    <button class="close" title={t('shot.close')} aria-label={t('shot.close')} onclick={dismiss}>
      <Icon name="close" size={14} />
    </button>
  </div>
</div>

<style>
  /* The overlay is the card's size plus 12 px for its shadow (main/capture.ts, cardBounds). */
  .card {
    position: absolute;
    right: 12px;
    bottom: 12px;
    width: 248px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: #24222b;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    transform-origin: bottom right;
  }

  .card.leaving {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
    transition:
      opacity 0.15s,
      transform 0.15s;
  }

  @media (prefers-reduced-motion: reduce) {
    .card.leaving {
      transition: none;
    }
  }

  img {
    display: block;
    width: 100%;
    border-radius: 6px;
    background: #fff;
  }

  .row {
    height: 30px;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .done {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--fg-muted);
    overflow: hidden;
    white-space: nowrap;
  }

  button {
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 0;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.08);
  }

  button:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.15);
  }

  .save {
    padding: 0 10px;
  }

  .save:disabled {
    opacity: 0.6;
  }

  .close {
    width: 28px;
    background: none;
  }
</style>
