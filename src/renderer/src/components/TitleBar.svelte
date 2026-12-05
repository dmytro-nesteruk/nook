<script lang="ts">
  import type { UiState } from '../../../shared/types'
  import { cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let { s }: { s: UiState } = $props()
</script>

<div class="titlebar">
  <div class="group">
    <button title="Сховати панель (Ctrl+S)" onclick={() => cmd({ type: 'toggleSidebar' })}>
      <Icon name="sidebar" />
    </button>
    <button title="Назад (Alt+←)" disabled={!s.runtime.canGoBack} onclick={() => cmd({ type: 'back' })}>
      <Icon name="back" />
    </button>
    <button title="Вперед (Alt+→)" disabled={!s.runtime.canGoForward} onclick={() => cmd({ type: 'forward' })}>
      <Icon name="forward" />
    </button>
    <button title="Перезавантажити (Ctrl+R)" onclick={() => cmd({ type: 'reload' })}>
      <Icon name="reload" />
    </button>
  </div>
  <div class="group">
    <button title="Згорнути" onclick={() => cmd({ type: 'window', action: 'minimize' })}>
      <Icon name="minimize" size={14} />
    </button>
    <button
      title={s.runtime.maximized ? 'Відновити' : 'Розгорнути'}
      onclick={() => cmd({ type: 'window', action: 'maximize' })}
    >
      <Icon name={s.runtime.maximized ? 'restore' : 'maximize'} size={14} />
    </button>
    <button class="close" title="Закрити" onclick={() => cmd({ type: 'window', action: 'close' })}>
      <Icon name="close" size={14} />
    </button>
  </div>
</div>

<style>
  .titlebar {
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    -webkit-app-region: drag;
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
