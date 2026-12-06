<script lang="ts">
  import { tick } from 'svelte'

  import type { AddressMode, Tab, UiState } from '../../../shared/types'
  import { prettyUrl } from '../lib/format'
  import { t } from '../lib/i18n.svelte'
  import { app, cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'
  import SitePanel from './SitePanel.svelte'

  let { s, tab }: { s: UiState; tab: Tab | null } = $props()

  let input = $state<HTMLInputElement>()
  let mode = $state<AddressMode>('edit')
  let focused = $state(false)
  let draft = $state('')
  /** The site panel (the button beside the shield). */
  let panel = $state(false)

  // Show the shield only for regular sites and only when the field is not being edited.
  const showShield = $derived(!focused && !!tab && /^https?:/i.test(tab.url))
  const blockedCount = $derived(tab ? (s.runtime.blocked[tab.id] ?? 0) : 0)
  const blockedLabel = $derived(blockedCount > 999 ? `${Math.floor(blockedCount / 1000)}k` : String(blockedCount))

  // Another tab or the field being edited: the panel belongs to the page it was opened for.
  // (By the id: every state update brings a new tab object, the same tab.)
  const tabId = $derived(tab?.id)
  $effect(() => {
    void tabId
    panel = false
  })
  $effect(() => {
    if (!showShield) panel = false
  })

  // When the field is not focused, show only the domain; when focused, the full address or the typed text.
  const shown = $derived(focused ? draft : tab && tab.url !== 'about:blank' ? prettyUrl(tab.url) : '')

  // Ctrl+T / Ctrl+L from the main process.
  $effect(() => {
    const request = app.focusRequest
    if (!request) return
    app.focusRequest = null
    mode = request
    draft = request === 'new' ? '' : (tab?.url ?? '')
    void tick().then(() => {
      input?.focus()
      input?.select()
    })
  })

  function onfocus(): void {
    focused = true
    // Empty tab (e.g. "New tab beside"): the field is empty, type the address right away.
    if (mode === 'edit') draft = tab?.url === 'about:blank' ? '' : (tab?.url ?? '')
    void tick().then(() => input?.select())
  }

  function onblur(): void {
    focused = false
    mode = 'edit'
    if (s.sidebarHidden && s.peek) cmd({ type: 'peek', on: false })
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      const value = draft.trim()
      if (value) cmd(mode === 'new' ? { type: 'newTab', input: value } : { type: 'navigate', input: value })
      input?.blur()
    } else if (e.key === 'Escape') {
      input?.blur()
    }
  }
</script>

<div class="address" class:new={focused && mode === 'new'}>
  <input
    bind:this={input}
    value={shown}
    oninput={(e) => (draft = e.currentTarget.value)}
    {onfocus}
    {onblur}
    {onkeydown}
    spellcheck="false"
    placeholder={focused && mode === 'new' ? t('address.newTab') : t('address.placeholder')}
  />
  {#if showShield}
    <button
      class="shield"
      data-site-toggle
      class:off={s.runtime.adblockOff}
      title={s.runtime.adblockOff ? t('address.adblockOff') : t('address.blocked', { count: blockedCount })}
      onclick={() => (panel = !panel)}
    >
      <Icon name={s.runtime.adblockOff ? 'shieldOff' : 'shield'} size={14} />
      {#if !s.runtime.adblockOff && blockedCount > 0}<span>{blockedLabel}</span>{/if}
    </button>
    <button
      class="site-button"
      data-site-toggle
      class:open={panel}
      title={t('site.controls')}
      aria-label={t('site.controls')}
      aria-expanded={panel}
      onclick={() => (panel = !panel)}
    >
      <Icon name="siteControls" size={14} />
    </button>
  {/if}
  {#if panel && tab && showShield}
    <SitePanel {s} {tab} onclose={() => (panel = false)} />
  {/if}
</div>

<style>
  .address {
    position: relative;
    margin: 4px 0 10px;
  }

  .shield {
    position: absolute;
    top: 5px;
    right: 31px;
    height: 24px;
    min-width: 24px;
    padding: 0 6px;
    display: flex;
    align-items: center;
    gap: 4px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: color-mix(in oklab, var(--ws) 55%, white);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .shield:hover,
  .site-button:hover,
  .site-button.open {
    background: var(--hover);
  }

  .site-button {
    position: absolute;
    top: 5px;
    right: 5px;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--fg-muted);
  }

  .site-button:hover,
  .site-button.open {
    color: inherit;
  }

  .shield.off {
    color: var(--fg-muted);
  }

  input {
    width: 100%;
    height: 34px;
    padding: 0 86px 0 12px;
    border: 1px solid transparent;
    border-radius: 9px;
    background: rgba(255, 255, 255, 0.08);
    outline: none;
    user-select: text;
  }

  input::placeholder {
    color: var(--fg-muted);
  }

  input:focus {
    background: rgba(0, 0, 0, 0.35);
    border-color: color-mix(in oklab, var(--ws) 70%, white);
  }

  .new input {
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--ws) 35%, transparent);
  }
</style>
