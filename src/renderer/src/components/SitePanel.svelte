<script lang="ts">
  // The site panel, as Arc's site controls: opened by the button beside the shield in the address bar.
  // A row of actions on the active tab, the site's tracking protection, the connection. It floats over
  // the sidebar under the address bar: the page lies on top of the UI, the panel can't go past the sidebar.
  import { onMount } from 'svelte'

  import {
    PERMISSION_KEYS,
    type PermissionKey,
    type SiteAction,
    type Tab,
    type UiState,
    permissionName,
  } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { popIn, popOut } from '../lib/pop'
  import { cmd } from '../lib/state.svelte'
  import Icon, { type IconName } from './Icon.svelte'

  let { s, tab, onclose }: { s: UiState; tab: Tab; onclose: () => void } = $props()

  let root = $state<HTMLDivElement>()
  let copied = $state(false)

  const blocked = $derived(s.runtime.blocked[tab.id] ?? 0)
  const secure = $derived(/^https:/i.test(tab.url))
  const host = $derived.by(() => {
    try {
      return new URL(tab.url).hostname.replace(/^www\./, '')
    } catch {
      return ''
    }
  })

  const run = (action: SiteAction, close = true): void => {
    cmd({ type: 'siteAction', action })
    if (close) onclose()
  }

  /** The usual permissions always; the rarer ones once the site has asked for them. */
  const USUAL: PermissionKey[] = ['camera', 'microphone', 'geolocation', 'notifications']
  const PERM_ICON: Record<PermissionKey, IconName> = {
    camera: 'camera',
    microphone: 'mic',
    geolocation: 'location',
    notifications: 'bell',
    'clipboard-read': 'clipboard',
    midi: 'music',
  }
  const perms = $derived(s.runtime.site?.permissions ?? {})
  const permKeys = $derived(PERMISSION_KEYS.filter((k) => USUAL.includes(k) || perms[k]))

  /** Ask → allowed → blocked → ask. */
  function cycle(key: PermissionKey): void {
    const now = perms[key]
    cmd({ type: 'setPermission', key, value: now === undefined ? 'allow' : now === 'allow' ? 'deny' : null })
  }

  const actions: { action: SiteAction; icon: IconName; label: () => string }[] = [
    { action: 'pin', icon: 'pin', label: () => t(tab.pinned ? 'site.unpin' : 'site.pin') },
    { action: 'screenshot', icon: 'photo', label: () => t('site.screenshot') },
    { action: 'copyLink', icon: 'link', label: () => t(copied ? 'site.copied' : 'site.copyLink') },
    { action: 'find', icon: 'search', label: () => t('site.find') },
  ]

  function onAction(action: SiteAction): void {
    if (action !== 'copyLink') return run(action)
    // The panel stays a moment to show the link is copied.
    run(action, false)
    copied = true
    setTimeout(onclose, 700)
  }

  onMount(() => {
    root?.focus()
    // Closes on a click elsewhere in the sidebar, and when focus goes to the page (a click on it).
    const onDown = (e: PointerEvent): void => {
      if (!root?.contains(e.target as Node) && !(e.target as Element).closest?.('[data-site-toggle]')) onclose()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('blur', onclose)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('blur', onclose)
    }
  })

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onclose()
    }
  }
</script>

<div
  class="panel"
  in:popIn
  out:popOut
  bind:this={root}
  role="dialog"
  aria-label={t('site.controls')}
  tabindex="-1"
  {onkeydown}
>
  <div class="actions">
    {#each actions as a (a.action)}
      <button
        class="tile"
        class:on={(a.action === 'pin' && tab.pinned) || (a.action === 'copyLink' && copied)}
        title={a.label()}
        aria-label={a.label()}
        onclick={() => onAction(a.action)}
      >
        <Icon name={a.action === 'copyLink' && copied ? 'check' : a.icon} size={17} />
      </button>
    {/each}
  </div>

  <div class="heading">{t('site.settings')}</div>
  <button class="row" onclick={() => run('protection', false)}>
    <span class="badge" class:off={s.runtime.adblockOff}>
      <Icon name={s.runtime.adblockOff ? 'shieldOff' : 'shield'} size={16} />
    </span>
    <span class="text">
      <span class="name">{t('site.protection')}</span>
      <span class="state">
        {s.runtime.adblockOff ? t('site.protectionOff', { site: host }) : t('site.protectionOn', { count: blocked })}
      </span>
    </span>
  </button>

  {#if s.runtime.site}
    <div class="heading">{t('site.permissions')}</div>
    <div class="perms">
      {#each permKeys as key (key)}
        {@const state = perms[key] ?? 'ask'}
        {@const label = t('site.perm.change', { name: t(permissionName(key)), state: t(`site.perm.${state}`) })}
        <button class="perm" title={label} aria-label={label} onclick={() => cycle(key)}>
          <Icon name={PERM_ICON[key]} size={15} />
          <span class="pname">{t(permissionName(key))}</span>
          <span class="pill {state}">{t(`site.perm.${state}`)}</span>
        </button>
      {/each}
    </div>
  {/if}

  <div class="footer">
    <span class="conn" class:insecure={!secure}>
      <Icon name={secure ? 'lock' : 'lockOpen'} size={13} />
      {t(secure ? 'site.secure' : 'site.insecure')}
    </span>
  </div>
</div>

<style>
  .panel {
    position: absolute;
    top: 40px;
    right: 0;
    left: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 12px;
    background: color-mix(in oklab, var(--ws) 12%, #1d1c22);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
    outline: none;
    /* It grows out of its button (the address bar's right end). */
    transform-origin: top right;
  }

  .actions {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }

  button {
    border: 0;
    background: none;
  }

  .tile {
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.07);
  }

  .tile:hover {
    background: rgba(255, 255, 255, 0.13);
  }

  .tile.on {
    color: color-mix(in oklab, var(--ws) 55%, white);
  }

  .heading {
    margin: 6px 2px 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--fg-muted);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px;
    border-radius: 8px;
    text-align: left;
  }

  .row:hover {
    background: var(--hover);
  }

  /* The shield in a circle, as in Arc. */
  .badge {
    flex: none;
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.92);
    color: #1d1c22;
  }

  .badge.off {
    background: rgba(255, 255, 255, 0.12);
    color: var(--fg-muted);
  }

  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .name,
  .state {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .state {
    font-size: 11px;
    color: var(--fg-muted);
  }

  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 4px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }

  .conn {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.07);
    font-size: 12px;
  }

  .conn.insecure {
    color: #f0a35e;
  }

  .perms {
    display: flex;
    flex-direction: column;
  }

  .perm {
    height: 30px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 6px 0 10px;
    border-radius: 7px;
    color: var(--fg-muted);
  }

  .perm:hover {
    background: var(--hover);
    color: inherit;
  }

  .pname {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
    color: var(--fg);
  }

  .pill {
    flex: none;
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 11px;
    background: rgba(255, 255, 255, 0.07);
  }

  .pill.allow {
    background: rgba(94, 200, 130, 0.18);
    color: #8fe0a8;
  }

  .pill.deny {
    background: rgba(240, 110, 100, 0.16);
    color: #f29a90;
  }
</style>
