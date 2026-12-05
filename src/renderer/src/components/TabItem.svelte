<script lang="ts">
  import type { Tab } from '../../../shared/types'
  import { firstGrapheme, prettyUrl } from '../lib/format'
  import { t } from '../lib/i18n.svelte'
  import { keys } from '../lib/platform'
  import { app, cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'

  let {
    tab,
    active,
    loading,
    loaded,
    dropBefore,
    prompting,
  }: { tab: Tab; active: boolean; loading: boolean; loaded: boolean; dropBefore: boolean; prompting: boolean } =
    $props()

  const title = $derived(tab.title || prettyUrl(tab.url))

  const activate = (): void => cmd({ type: 'activateTab', tabId: tab.id })

  /** Ctrl+click: show the tab beside the active one (split view). */
  function onclick(e: MouseEvent): void {
    if (e.ctrlKey || e.metaKey) cmd({ type: 'splitTab', tabId: tab.id })
    else activate()
  }
  const close = (): void => cmd({ type: 'closeTab', tabId: tab.id })

  function onmousedown(e: MouseEvent): void {
    // Without this, middle click turns on autoscroll.
    if (e.button === 1) e.preventDefault()
  }

  function onauxclick(e: MouseEvent): void {
    if (e.button === 1) close()
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter' || e.key === ' ') activate()
  }

  function oncontextmenu(e: MouseEvent): void {
    e.preventDefault()
    cmd({ type: 'tabMenu', tabId: tab.id })
  }

  function ondragstart(e: DragEvent): void {
    app.dragging = tab.id
    // Drop zones over the page: dropping the tab there puts it beside a pane (split view).
    cmd({ type: 'tabDrag', tabId: tab.id })
    if (e.dataTransfer) {
      e.dataTransfer.setData('text/plain', tab.url)
      e.dataTransfer.effectAllowed = 'move'
    }
  }
</script>

<div
  class="tab"
  class:active
  class:loading
  class:unloaded={!loaded}
  class:dragging={app.dragging === tab.id}
  class:drop-before={dropBefore}
  data-id={tab.id}
  draggable="true"
  role="button"
  tabindex="-1"
  title={`${title}\n${tab.url}`}
  {onclick}
  {onkeydown}
  {onmousedown}
  {onauxclick}
  {oncontextmenu}
  {ondragstart}
  ondragend={() => {
    app.dragging = null
    cmd({ type: 'tabDrag', tabId: null })
  }}
>
  <span class="icon">
    {#if tab.favicon}
      <img src={tab.favicon} alt="" draggable="false" />
    {:else}
      <span class="letter">{firstGrapheme(prettyUrl(tab.url))}</span>
    {/if}
  </span>
  <span class="title">{title}</span>
  {#if prompting && !active}<span class="dot" title={t('tabItem.prompting')}></span>{/if}
  {#if !tab.pinned || loaded}
    <button
      class="x"
      title={tab.pinned ? t('tabItem.unload') : t('tabItem.close', { keys: keys('Ctrl+W') })}
      onclick={(e) => {
        e.stopPropagation()
        close()
      }}
    >
      <Icon name={tab.pinned ? 'minus' : 'close'} size={13} />
    </button>
  {/if}
</div>

<style>
  .tab {
    position: relative;
    display: flex;
    align-items: center;
    gap: 9px;
    height: 34px;
    padding: 0 6px 0 10px;
    border-radius: 9px;
    outline: none;
  }

  .tab:hover {
    background: var(--hover);
  }

  .tab.active {
    background: var(--active);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  }

  .tab.dragging {
    opacity: 0.4;
  }

  .tab.drop-before::before {
    content: '';
    position: absolute;
    left: 6px;
    right: 6px;
    top: -2px;
    height: 2px;
    border-radius: 1px;
    background: color-mix(in oklab, var(--ws) 70%, white);
  }

  .icon {
    width: 16px;
    height: 16px;
    flex: none;
    display: grid;
    place-items: center;
  }

  .unloaded .icon,
  .unloaded .title {
    opacity: 0.6;
  }

  .loading .icon {
    animation: pulse 1s ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      opacity: 0.3;
    }
  }

  img {
    width: 16px;
    height: 16px;
    border-radius: 3px;
  }

  .letter {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    background: color-mix(in oklab, var(--ws) 55%, #333);
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    text-align: center;
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dot {
    width: 7px;
    height: 7px;
    flex: none;
    border-radius: 50%;
    background: color-mix(in oklab, var(--ws) 60%, white);
  }

  .x {
    width: 22px;
    height: 22px;
    flex: none;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--fg-muted);
    visibility: hidden;
  }

  .tab:hover .x {
    visibility: visible;
  }

  .x:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
