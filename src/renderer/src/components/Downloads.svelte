<script lang="ts">
  import type { DownloadInfo } from '../../../shared/types'
  import { formatBytes } from '../lib/format'
  import { t } from '../lib/i18n.svelte'
  import { cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let { downloads }: { downloads: DownloadInfo[] } = $props()

  /** How many rows to show while the list is collapsed. */
  const COLLAPSED = 3
  let expanded = $state(false)
  const shown = $derived(expanded ? downloads : downloads.slice(0, COLLAPSED))
  const hasFinished = $derived(downloads.some((d) => d.state !== 'progressing'))

  function status(d: DownloadInfo): string {
    switch (d.state) {
      case 'completed':
        return formatBytes(d.received)
      case 'cancelled':
        return t('dl.cancelled')
      case 'interrupted':
        return t('dl.interrupted')
      default:
        return d.total
          ? t('dl.progress', { received: formatBytes(d.received), total: formatBytes(d.total) })
          : formatBytes(d.received)
    }
  }

  const act = (d: DownloadInfo, action: 'open' | 'show' | 'cancel'): void => cmd({ type: 'download', id: d.id, action })
</script>

<section>
  <header>
    <span class="title">{t('dl.title')}</span>
    {#if hasFinished}
      <button class="link" title={t('dl.clearTitle')} onclick={() => cmd({ type: 'downloadsClear' })}>
        {t('dl.clear')}
      </button>
    {/if}
    <button class="icon" title={t('dl.settings')} onclick={() => cmd({ type: 'openSettings', section: 'downloads' })}>
      <Icon name="settings" size={13} />
    </button>
  </header>
  {#each shown as d (d.id)}
    <div
      class="item"
      class:done={d.state === 'completed'}
      class:failed={d.state === 'cancelled' || d.state === 'interrupted'}
    >
      <button
        class="main"
        title={d.state === 'completed' ? t('dl.open', { name: d.filename }) : d.filename}
        disabled={d.state !== 'completed'}
        onclick={() => act(d, 'open')}
      >
        <Icon name="file" size={16} />
        <span class="text">
          <span class="name">{d.filename}</span>
          <span class="status">{status(d)}</span>
        </span>
      </button>
      {#if d.state === 'progressing'}
        <button class="icon" title={t('dl.cancel')} onclick={() => act(d, 'cancel')}
          ><Icon name="close" size={13} /></button
        >
      {:else if d.state === 'completed'}
        <button class="icon" title={t('dl.show')} onclick={() => act(d, 'show')}
          ><Icon name="folder" size={13} /></button
        >
      {/if}
      {#if d.state === 'progressing'}
        <div class="bar" class:unknown={!d.total}>
          <div style:width={d.total ? `${(100 * d.received) / d.total}%` : '30%'}></div>
        </div>
      {/if}
    </div>
  {/each}
  {#if downloads.length > COLLAPSED}
    <button class="link more" onclick={() => (expanded = !expanded)}>
      {expanded ? t('dl.collapse') : t('dl.more', { n: downloads.length - COLLAPSED })}
    </button>
  {/if}
</section>

<style>
  section {
    margin: 6px 0 2px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
  }

  header {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 0 4px 6px;
    color: var(--fg-muted);
    font-size: 12px;
  }

  .title {
    flex: 1;
  }

  header .icon {
    width: 22px;
    height: 22px;
  }

  .link {
    border: 0;
    border-radius: 6px;
    padding: 2px 6px;
    background: none;
    color: var(--fg-muted);
    font-size: 12px;
  }

  .link:hover {
    background: var(--hover);
    color: var(--fg);
  }

  .more {
    margin: 2px 0 0 4px;
  }

  .item {
    position: relative;
    display: flex;
    align-items: center;
    border-radius: 9px;
  }

  .item:hover {
    background: var(--hover);
  }

  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 5px 4px 5px 10px;
    border: 0;
    background: none;
    text-align: left;
    color: var(--fg-muted);
  }

  .main:disabled {
    opacity: 1;
  }

  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .name {
    color: var(--fg);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .failed .name {
    color: var(--fg-muted);
    text-decoration: line-through;
  }

  .status {
    font-size: 11px;
  }

  .icon {
    width: 26px;
    height: 26px;
    margin-right: 4px;
    display: grid;
    place-items: center;
    flex: none;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--fg-muted);
  }

  .icon:hover {
    background: var(--active);
    color: var(--fg);
  }

  .bar {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 1px;
    height: 2px;
    border-radius: 1px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
  }

  .bar div {
    height: 100%;
    background: var(--ws, #7c5cff);
    transition: width 0.25s linear;
  }

  /* Unknown size: a bar sliding back and forth. */
  .bar.unknown div {
    animation: slide 1.2s ease-in-out infinite alternate;
  }

  @keyframes slide {
    from {
      margin-left: 0;
    }
    to {
      margin-left: 70%;
    }
  }
</style>
