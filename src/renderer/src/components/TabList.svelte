<script lang="ts">
  import { t } from '../lib/i18n.svelte'
  import type { Split, Tab, UiState, Workspace } from '../../../shared/types'
  import { app, cmd } from '../lib/state.svelte'
  import SplitItem from './SplitItem.svelte'
  import TabItem from './TabItem.svelte'

  let { tabs, ws, s, pinned }: { tabs: Tab[]; ws: Workspace; s: UiState; pinned: boolean } = $props()

  let list = $state<HTMLDivElement>()
  let dropBeforeId = $state<string | null>(null)
  let dropEnd = $state(false)

  /**
   * Рядки списку: звичайна вкладка або розділення. Розділення стоїть на місці своєї першої
   * (за порядком у списку) вкладки, інші його вкладки окремих рядків не мають.
   */
  type Row = { key: string; ids: string[]; tab?: Tab; split?: Split }
  const rows = $derived.by(() => {
    const out: Row[] = []
    const shown = new Set<string>()
    for (const tab of tabs) {
      const split = pinned ? undefined : ws.splits.find((sp) => sp.tabs.includes(tab.id))
      if (!split) out.push({ key: tab.id, ids: [tab.id], tab })
      else if (!shown.has(split.id)) {
        shown.add(split.id)
        out.push({ key: split.id, ids: split.tabs, split })
      }
    }
    return out
  })

  // Перетягування скасовано (Esc або кинули за межами списку): прибираємо індикатор.
  $effect(() => {
    if (!app.dragging) clear()
  })

  /** Вкладки списку без тієї, яку зараз перетягують. */
  function items(): HTMLElement[] {
    return list ? [...list.querySelectorAll<HTMLElement>('.tab:not(.dragging)')] : []
  }

  function clear(): void {
    dropBeforeId = null
    dropEnd = false
  }

  function ondragover(e: DragEvent): void {
    if (!app.dragging) return
    e.preventDefault()
    const before = items().find((el) => {
      const r = el.getBoundingClientRect()
      return e.clientY < r.top + r.height / 2
    })
    dropBeforeId = before?.dataset.id ?? null
    dropEnd = !before
  }

  function ondragleave(e: DragEvent): void {
    if (!list?.contains(e.relatedTarget as Node | null)) clear()
  }

  function ondrop(e: DragEvent): void {
    const tabId = app.dragging
    if (!tabId) return
    e.preventDefault()
    // Позиція — номер вкладки (без перетягуваної) у групі, а не номер рядка: рядок розділення
    // містить кілька вкладок. Кидаємо перед першою вкладкою рядка, над яким відпустили.
    const rest = tabs.filter((t) => t.id !== tabId)
    const row = rows.find((r) => r.ids.includes(dropBeforeId ?? ''))
    const index = row ? rest.findIndex((t) => row.ids.includes(t.id)) : -1
    cmd({ type: 'moveTab', tabId, pinned, index: index < 0 ? rest.length : index })
    app.dragging = null
    clear()
  }
</script>

<div
  class="list"
  class:pinned
  class:drop-end={dropEnd}
  bind:this={list}
  role="list"
  {ondragover}
  {ondragleave}
  {ondrop}
>
  {#each rows as row (row.key)}
    {#if row.split}
      <SplitItem
        split={row.split}
        {tabs}
        activeTabId={ws.activeTabId}
        loading={s.runtime.loading}
        dropBefore={!!dropBeforeId && row.ids.includes(dropBeforeId)}
      />
    {:else if row.tab}
      <TabItem
        tab={row.tab}
        active={row.tab.id === ws.activeTabId}
        loading={s.runtime.loading.includes(row.tab.id)}
        loaded={s.runtime.loaded.includes(row.tab.id)}
        prompting={s.prompts.some((p) => p.tabId === row.tab?.id)}
        dropBefore={dropBeforeId === row.tab.id}
      />
    {/if}
  {/each}
  {#if pinned && tabs.length === 0}
    <div class="hint">{t('tabs.pinHint')}</div>
  {/if}
</div>

<style>
  .list {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .list:not(.pinned) {
    flex: 1;
    min-height: 40px;
  }

  .list.drop-end::after {
    content: '';
    height: 2px;
    margin: 0 6px;
    border-radius: 1px;
    background: color-mix(in oklab, var(--ws) 70%, white);
  }

  .hint {
    padding: 8px 10px;
    border: 1px dashed rgba(255, 255, 255, 0.14);
    border-radius: 9px;
    color: var(--fg-muted);
    font-size: 12px;
  }
</style>
