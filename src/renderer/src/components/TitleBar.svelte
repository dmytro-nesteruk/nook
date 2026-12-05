<script lang="ts">
  import type { UiState } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { BACK_KEYS, FORWARD_KEYS, isMac, keys } from '../lib/platform'
  import { cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let { s }: { s: UiState } = $props()
</script>

<!-- macOS: the system traffic lights sit on the left (trafficLightPosition in browser.ts), our window buttons aren't needed. -->
<div class="titlebar" class:mac={isMac}>
  <div class="group">
    <button title={t('title.hideSidebar', { keys: keys('Ctrl+S') })} onclick={() => cmd({ type: 'toggleSidebar' })}>
      <Icon name="sidebar" />
    </button>
    <button
      title={t('title.back', { keys: BACK_KEYS })}
      disabled={!s.runtime.canGoBack}
      onclick={() => cmd({ type: 'back' })}
    >
      <Icon name="back" />
    </button>
    <button
      title={t('title.forward', { keys: FORWARD_KEYS })}
      disabled={!s.runtime.canGoForward}
      onclick={() => cmd({ type: 'forward' })}
    >
      <Icon name="forward" />
    </button>
    <button title={t('title.reload', { keys: keys('Ctrl+R') })} onclick={() => cmd({ type: 'reload' })}>
      <Icon name="reload" />
    </button>
  </div>
  {#if !isMac}
    <div class="group">
      <button title={t('title.minimize')} onclick={() => cmd({ type: 'window', action: 'minimize' })}>
        <Icon name="minimize" size={14} />
      </button>
      <button
        title={s.runtime.maximized ? t('title.restore') : t('title.maximize')}
        onclick={() => cmd({ type: 'window', action: 'maximize' })}
      >
        <Icon name={s.runtime.maximized ? 'restore' : 'maximize'} size={14} />
      </button>
      <button class="close" title={t('title.close')} onclick={() => cmd({ type: 'window', action: 'close' })}>
        <Icon name="close" size={14} />
      </button>
    </div>
  {/if}
</div>

<style>
  .titlebar {
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    -webkit-app-region: drag;
  }

  .titlebar.mac {
    padding-left: 70px;
  }

  .group {
    display: flex;
    gap: 2px;
  }

  button {
    -webkit-app-region: no-drag;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--fg-muted);
    display: grid;
    place-items: center;
  }

  button:hover:not(:disabled) {
    background: var(--hover);
    color: var(--fg);
  }

  button:disabled {
    opacity: 0.35;
  }

  .close:hover {
    background: #e5484d !important;
    color: #fff !important;
  }
</style>
