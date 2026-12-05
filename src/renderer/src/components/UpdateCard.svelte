<script lang="ts">
  // Картка «Доступна нова версія» над завантаженнями. Нічого не відбувається без «Оновити»:
  // тоді Nook завантажує версію й перезапускається в неї (вкладки й простори зберігаються).
  import { t } from '../lib/i18n.svelte'
  import type { UpdateState } from '../../../shared/types'
  import { cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let { update }: { update: UpdateState } = $props()
  const busy = $derived(update.status === 'downloading' || update.status === 'ready')
</script>

<section class="update">
  <div class="row">
    <span class="icon"><Icon name="download" size={14} /></span>
    <span class="title">
      {#if update.status === 'error'}{t('update.failed')}{:else}Nook {update.version}{/if}
    </span>
    {#if !busy}
      <button class="close" title={t('update.later')} onclick={() => cmd({ type: 'updateDismiss' })}>
        <Icon name="close" size={12} />
      </button>
    {/if}
  </div>
  <div class="row">
    {#if update.status === 'downloading'}
      <span class="bar"><span style:width="{update.percent}%"></span></span>
      <span class="sub">{update.percent}%</span>
    {:else if update.status === 'ready'}
      <span class="sub grow">{t('update.restartingShort')}</span>
    {:else}
      <span class="sub grow" title={update.error ?? ''}>
        {update.status === 'error' ? update.error : t('update.tabsStay')}
      </span>
      <button class="go" onclick={() => cmd({ type: 'updateInstall' })}>
        {update.status === 'error' ? t('update.retry') : t('update.install')}
      </button>
    {/if}
  </div>
</section>

<style>
  .update {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 6px 0 2px;
    padding: 8px 6px 8px 10px;
    border-radius: 10px;
    background: color-mix(in oklab, var(--ws) 22%, rgba(255, 255, 255, 0.06));
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 20px;
  }

  .icon {
    flex: none;
    display: grid;
    place-items: center;
    color: color-mix(in oklab, var(--ws) 60%, white);
  }

  .title {
    flex: 1;
    font-size: 12px;
    font-weight: 600;
    color: var(--fg);
  }

  .sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
    color: var(--fg-muted);
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  .bar {
    flex: 1;
    height: 3px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    background: color-mix(in oklab, var(--ws) 70%, white);
    transition: width 0.2s;
  }

  .go {
    flex: none;
    padding: 4px 10px;
    border: 0;
    border-radius: 6px;
    background: color-mix(in oklab, var(--ws) 70%, #222);
    color: white;
    font-size: 12px;
  }

  .go:hover {
    background: color-mix(in oklab, var(--ws) 85%, #222);
  }

  .close {
    flex: none;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--fg-muted);
  }

  .close:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
