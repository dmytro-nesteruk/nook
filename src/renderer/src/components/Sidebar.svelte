<script lang="ts">
  import { t } from '../lib/i18n.svelte'
  import type { UiState, Workspace } from '../../../shared/types'
  import { app, cmd } from '../lib/state.svelte'
  import AddressBar from './AddressBar.svelte'
  import Downloads from './Downloads.svelte'
  import Icon from './Icon.svelte'
  import PermissionCard from './PermissionCard.svelte'
  import TabList from './TabList.svelte'
  import TitleBar from './TitleBar.svelte'
  import UpdateCard from './UpdateCard.svelte'
  import WorkspaceBar from './WorkspaceBar.svelte'
  import WorkspaceHeader from './WorkspaceHeader.svelte'

  let { s, ws }: { s: UiState; ws: Workspace } = $props()

  const pinnedTabs = $derived(ws.tabs.filter((t) => t.pinned))
  const tabs = $derived(ws.tabs.filter((t) => !t.pinned))
  const activeTab = $derived(ws.tabs.find((t) => t.id === ws.activeTabId) ?? null)

  function onmouseleave(): void {
    // A temporarily shown sidebar hides as soon as the mouse leaves it (unless typing is in progress).
    if (s.sidebarHidden && s.peek && document.activeElement?.tagName !== 'INPUT') {
      cmd({ type: 'peek', on: false })
    }
  }
</script>

<aside class="sidebar" {onmouseleave}>
  <TitleBar {s} />
  <AddressBar {s} tab={activeTab} />
  {#if s.extensionsPartition}
    <!-- Extension buttons of the active space. The component is recreated for each space:
         on a partition change it would stay subscribed to the old one. -->
    {#key s.extensionsPartition}
      <div class="extensions">
        <browser-action-list partition={s.extensionsPartition} alignment="bottom right"></browser-action-list>
      </div>
    {/key}
  {/if}
  <PermissionCard prompts={s.prompts.filter((p) => p.tabId === ws.activeTabId)} />
  <WorkspaceHeader {ws} hasTabs={tabs.length > 0} />
  <div class="scroll">
    <TabList tabs={pinnedTabs} {ws} {s} pinned={true} />
    <div class="sep"></div>
    <button class="new-tab" onclick={() => (app.focusRequest = 'new')}>
      <Icon name="plus" size={14} />
      {t('sidebar.newTab')}
    </button>
    <TabList {tabs} {ws} {s} pinned={false} />
  </div>
  {#if s.update}
    <UpdateCard update={s.update} />
  {/if}
  {#if s.downloads.length}
    <Downloads downloads={s.downloads} />
  {/if}
  <WorkspaceBar {s} />
</aside>

<style>
  .sidebar {
    width: var(--sidebar-width);
    flex: none;
    display: flex;
    flex-direction: column;
    padding: 4px 6px 8px 8px;
  }

  .scroll {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    margin-right: -4px;
    padding-right: 4px;
  }

  .extensions {
    display: flex;
    padding: 2px 4px 4px;
  }

  browser-action-list {
    --browser-action-hover-bg: var(--hover);
  }

  .sep {
    height: 1px;
    margin: 8px 6px;
    background: rgba(255, 255, 255, 0.1);
  }

  .new-tab {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: 9px;
    background: none;
    color: var(--fg-muted);
    text-align: left;
  }

  .new-tab:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
