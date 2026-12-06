<script lang="ts">
  // "What's new in Nook X": once after an update (shared/whatsnew.ts). The card opens the notes in
  // the intro window; ✕ hides it until the next version. Reading the notes hides it too.
  import { t } from '../lib/i18n.svelte'
  import { cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let { version }: { version: string } = $props()
</script>

<section class="card">
  <button class="open" onclick={() => cmd({ type: 'whatsNewOpen' })}>
    <span class="icon"><Icon name="sparkle" size={14} /></span>
    <span class="text">
      <span class="title">{t('whatsNew.card', { version })}</span>
      <span class="sub">{t('whatsNew.cardSub')}</span>
    </span>
  </button>
  <button class="close" title={t('whatsNew.later')} onclick={() => cmd({ type: 'whatsNewDismiss' })}>
    <Icon name="close" size={12} />
  </button>
</section>

<style>
  /* As the update card (UpdateCard.svelte). */
  .card {
    display: flex;
    align-items: flex-start;
    margin: 6px 0 2px;
    border-radius: 10px;
    background: color-mix(in oklab, var(--ws) 22%, rgba(255, 255, 255, 0.06));
  }

  .card:hover {
    background: color-mix(in oklab, var(--ws) 28%, rgba(255, 255, 255, 0.08));
  }

  button {
    border: 0;
    background: none;
  }

  .open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 4px 8px 10px;
    text-align: left;
  }

  .icon {
    flex: none;
    display: grid;
    place-items: center;
    color: color-mix(in oklab, var(--ws) 60%, white);
  }

  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .title,
  .sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-size: 12px;
    font-weight: 600;
    color: var(--fg);
  }

  .sub {
    font-size: 11px;
    color: var(--fg-muted);
  }

  .close {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 6px 6px 0 0;
    display: grid;
    place-items: center;
    border-radius: 5px;
    color: var(--fg-muted);
  }

  .close:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
