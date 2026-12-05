<script lang="ts">
  import type { MiniState } from '../../shared/types'
  import Icon from './components/Icon.svelte'
  import { setLang, t } from './lib/i18n.svelte'
  import { BACK_KEYS, isMac, keys } from './lib/platform'

  let s = $state<MiniState | null>(null)
  let input = $state<HTMLInputElement>()
  let editing = $state(false)
  let text = $state('')
  let copied = $state(false)
  let lastFocus = 0
  let copiedTimer: ReturnType<typeof setTimeout> | undefined

  const cmd = window.nook.cmd
  window.nook.on('mini', (next) => {
    setLang(next.lang)
    s = next
    if (!editing) text = next.url
    // The main process asks to focus the address field (empty window, Ctrl+L).
    if (next.focusSeq !== lastFocus) {
      lastFocus = next.focusSeq
      queueMicrotask(() => {
        input?.focus()
        input?.select()
      })
    }
  })
  cmd({ type: 'miniReady' })

  /** Without focus, show only the domain: that way you can see where the link leads. */
  function hostOf(url: string): string {
    try {
      return new URL(url).host.replace(/^www\./, '')
    } catch {
      return url
    }
  }

  function onfocus(): void {
    editing = true
    text = s?.url ?? ''
    queueMicrotask(() => input?.select())
  }

  function onblur(): void {
    editing = false
    text = s?.url ?? ''
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter' && text.trim()) {
      cmd({ type: 'miniNavigate', input: text.trim() })
      input?.blur()
    } else if (e.key === 'Escape') {
      input?.blur()
    }
  }

  /** Spaces menu under the ▾ button (from its bottom-left corner). */
  function spaceMenu(e: MouseEvent): void {
    const r = (e.currentTarget as HTMLElement).closest('.split')!.getBoundingClientRect()
    cmd({ type: 'miniSpaceMenu', x: r.left, y: r.bottom + 4 })
  }

  function copy(): void {
    cmd({ type: 'miniCopy' })
    copied = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied = false), 1500)
  }
</script>

<div class="bar" class:mac={isMac}>
  <button
    class="icon"
    title={t('mini.back', { keys: BACK_KEYS })}
    disabled={!s?.canGoBack}
    onclick={() => cmd({ type: 'miniBack' })}
  >
    <Icon name="back" size={16} />
  </button>
  <button class="icon" title={t('mini.reload', { keys: keys('Ctrl+R') })} onclick={() => cmd({ type: 'miniReload' })}>
    <Icon name="reload" size={15} />
  </button>

  <input
    bind:this={input}
    class="address"
    spellcheck="false"
    placeholder={t('mini.placeholder')}
    title={s?.title || s?.url || ''}
    value={editing ? text : hostOf(s?.url ?? '')}
    oninput={(e) => (text = e.currentTarget.value)}
    {onfocus}
    {onblur}
    {onkeydown}
  />

  <div class="spacer"></div>

  {#if s?.url}
    <button class="icon" title={copied ? t('mini.copied') : t('mini.copyLink')} onclick={copy}>
      <Icon name={copied ? 'clipboard' : 'link'} size={15} />
    </button>
    <!-- Split button: the main part moves to the window's space, ▾ picks another space. -->
    <div class="split">
      <button
        class="space"
        title={t('mini.toSpaceTitle', { name: s.workspace.name, keys: keys('Ctrl+O') })}
        onclick={() => cmd({ type: 'miniToSpace' })}
      >
        <span class="dot" style:background={s.workspace.color}></span>
        {t('mini.toSpace')}
        <Icon name="expand" size={13} />
      </button>
      <button class="more" title={t('mini.chooseSpace')} onclick={spaceMenu}>
        <Icon name="down" size={13} />
      </button>
    </div>
  {/if}
  <!-- The ✕ button comes last, as in the settings window (drag regions apply in document order).
       macOS has the system traffic lights instead. -->
  {#if !isMac}
    <button class="close" title={t('mini.close', { keys: keys('Ctrl+W') })} onclick={() => cmd({ type: 'miniClose' })}>
      <Icon name="close" size={16} />
    </button>
  {/if}

  {#if s?.loading}<div class="progress"></div>{/if}
</div>

<style>
  /* The whole bar is a window drag region; the buttons and address are not. */
  .bar {
    position: relative;
    height: 40px;
    display: flex;
    align-items: center;
    gap: 2px;
    padding-left: 6px;
    -webkit-app-region: drag;
  }

  /* Room for the traffic lights (trafficLightPosition in mini-window.ts) and a gap on the right. */
  .bar.mac {
    padding: 0 8px 0 76px;
  }

  button,
  input {
    -webkit-app-region: no-drag;
  }

  .icon {
    width: 30px;
    height: 30px;
    flex: none;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--fg-muted);
  }

  .icon:hover:not(:disabled) {
    background: var(--hover);
    color: var(--fg);
  }

  .icon:disabled {
    opacity: 0.35;
  }

  .address {
    flex: 0 1 420px;
    min-width: 80px;
    height: 28px;
    margin-left: 6px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.05);
    outline: none;
    text-overflow: ellipsis;
  }

  .address:not(:focus) {
    color: var(--fg-muted);
  }

  .address:hover:not(:focus) {
    background: var(--hover);
  }

  .address:focus {
    border-color: var(--accent);
    background: rgba(0, 0, 0, 0.25);
    user-select: text;
  }

  /* Empty space between the address and the buttons: handy for dragging the window. */
  .spacer {
    flex: 1;
    min-width: 12px;
  }

  .split {
    flex: none;
    display: flex;
    gap: 1px;
    margin: 0 4px;
  }

  .space,
  .more {
    height: 28px;
    display: flex;
    align-items: center;
    border: 0;
    background: var(--active);
  }

  .space {
    gap: 7px;
    padding: 0 9px 0 10px;
    border-radius: 7px 0 0 7px;
    white-space: nowrap;
  }

  .more {
    padding: 0 6px;
    border-radius: 0 7px 7px 0;
    color: var(--fg-muted);
  }

  .space:hover,
  .more:hover {
    background: rgba(255, 255, 255, 0.18);
    color: var(--fg);
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .close {
    width: 46px;
    height: 40px;
    flex: none;
    display: grid;
    place-items: center;
    border: 0;
    background: none;
    color: var(--fg-muted);
  }

  .close:hover {
    background: #c42b1c;
    color: #fff;
  }

  /* Thin loading bar at the bottom of the bar. */
  .progress {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 2px;
    width: 30%;
    background: var(--accent);
    animation: slide 1.1s ease-in-out infinite;
  }

  @keyframes slide {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(340%);
    }
  }
</style>
