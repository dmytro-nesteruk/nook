<script lang="ts">
  import { untrack } from 'svelte'

  import { LANG_NAMES, type LangSetting, type MessageKey } from '../../shared/i18n'
  import {
    ARCHIVE_AFTER,
    DNS_NAMES,
    DNS_PROVIDERS,
    type DnsProvider,
    PROTECTIONS,
    type Protection,
    type SettingsSection,
    type SettingsState,
  } from '../../shared/types'
  import Icon from './components/Icon.svelte'
  import { currentLang, setLang, t } from './lib/i18n.svelte'
  import { isMac } from './lib/platform'

  let s = $state<SettingsState | null>(null)
  let section = $state<SettingsSection>('general')
  let lastOpen = 0
  const LANG_CHOICES: LangSetting[] = ['system', 'en', 'uk']
  /** "Clear archive" asks once more inline; any change of the archive resets it. */
  let clearing = $state(false)
  $effect(() => {
    void s?.archived
    clearing = false
  })

  const cmd = window.nook.cmd
  window.nook.on('settings', (next) => {
    setLang(next.lang)
    // Switch the section only when opened anew (gear → "Downloads"),
    // not on every settings change.
    if (next.openSeq !== lastOpen) {
      lastOpen = next.openSeq
      section = next.section
    }
    s = next
  })
  cmd({ type: 'settingsReady' })

  const close = (): void => cmd({ type: 'closeSettings' })
  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') close()
  }

  const SECTIONS: { id: SettingsSection; icon: 'settings' | 'shield' | 'download' | 'puzzle' }[] = [
    { id: 'general', icon: 'settings' },
    { id: 'privacy', icon: 'shield' },
    { id: 'downloads', icon: 'download' },
    { id: 'extensions', icon: 'puzzle' },
  ]

  const dnsInfo = (provider: DnsProvider): MessageKey => `dns.info.${provider}`
  const protName = (key: Protection): MessageKey => `prot.${key}`
  const protHint = (key: Protection): MessageKey => `prot.${key}.hint`

  /** Time of the last update check, in the interface language. */
  const checkedAt = (ms: number): string =>
    new Date(ms).toLocaleTimeString(currentLang(), { hour: '2-digit', minute: '2-digit' })

  // The window title follows the language.
  $effect(() => {
    document.title = t('settings.windowTitle')
  })

  const folder = $derived(s ? (s.downloads.dir ?? s.systemDownloadsDir) : '')

  // Import from Arc: which spaces are chosen (all, for each newly opened file) and whether to take open tabs.
  const ARC_PATH = isMac
    ? '~/Library/Application Support/Arc'
    : '%LOCALAPPDATA%\\Packages\\TheBrowserCompany.Arc_…\\LocalCache\\Local\\Arc'
  let arcChosen = $state<string[]>([])
  let arcUnpinned = $state(false)
  const arcPreview = $derived(s?.arc.status === 'preview' ? s.arc : null)
  // Keyed on the file's contents, not the state object: the main process sends a new one on every
  // settings change (an update check etc.), and the choice must survive that.
  const arcKey = $derived(arcPreview ? arcPreview.file + ':' + arcPreview.spaces.map((sp) => sp.id).join() : '')
  $effect(() => {
    void arcKey
    arcChosen = untrack(() => arcPreview?.spaces.map((sp) => sp.id) ?? [])
    arcUnpinned = false
  })
  function toggleArc(id: string): void {
    arcChosen = arcChosen.includes(id) ? arcChosen.filter((x) => x !== id) : [...arcChosen, id]
  }
</script>

<svelte:window {onkeydown} />

<div class="layout">
  <nav>
    <div class="drag"></div>
    <h1>{t('settings.title')}</h1>
    {#each SECTIONS as item (item.id)}
      <button class:active={section === item.id} onclick={() => (section = item.id)}>
        <Icon name={item.icon} size={15} />
        {t(`settings.section.${item.id}`)}
      </button>
    {/each}
  </nav>

  <main>
    <!-- The drag strip is above the scrolling content: then the scrollbar starts below the ✕ button. -->
    <div class="drag"></div>
    <div class="content">
      {#if s}
        {#if section === 'general'}
          <h2>{t('settings.language')}</h2>
          <div class="options">
            {#each LANG_CHOICES as choice (choice)}
              <label class="option" class:checked={s.language === choice}>
                <input
                  type="radio"
                  name="language"
                  checked={s.language === choice}
                  onchange={() => cmd({ type: 'setLanguage', language: choice })}
                />
                <span class="title">
                  {choice === 'system'
                    ? t('settings.languageSystem', { name: LANG_NAMES[s.systemLang] })
                    : LANG_NAMES[choice]}
                </span>
              </label>
            {/each}
          </div>

          <h2 class="next">{t('archive.title')}</h2>
          <p class="lead">{t('archive.lead', { key: isMac ? '⌘K' : 'Ctrl+K' })}</p>
          <div class="options choices">
            {#each ARCHIVE_AFTER as after (after)}
              <label class="option" class:checked={s.archiveAfter === after}>
                <input
                  type="radio"
                  name="archive"
                  checked={s.archiveAfter === after}
                  onchange={() => cmd({ type: 'setArchiveAfter', after })}
                />
                <span class="title">{t(`archive.after.${after}`)}</span>
              </label>
            {/each}
          </div>
          {#if s.archived}
            <div class="buttons archived">
              <span class="hint">{t('archive.count', { count: s.archived })}</span>
              {#if clearing}
                <button onclick={() => cmd({ type: 'archiveClear' })}>{t('archive.clearConfirm')}</button>
                <button class="link" onclick={() => (clearing = false)}>{t('common.cancel')}</button>
              {:else}
                <button onclick={() => (clearing = true)}>{t('archive.clear')}</button>
              {/if}
            </div>
          {/if}

          <h2 class="next">{t('default.title')}</h2>
          <p class="lead">{t('default.lead')}</p>
          <div class="options">
            {#if s.defaultBrowser === 'yes'}
              <div class="option checked">
                <span class="ok"><Icon name="check" size={16} /></span>
                <span>
                  <span class="title">{t('default.yes')}</span>
                  <span class="hint">{t(isMac ? 'default.yesHint.mac' : 'default.yesHint')}</span>
                </span>
              </div>
            {:else if s.defaultBrowser === 'no'}
              <div class="option">
                <span class="grow">
                  <span class="title">{t('default.no')}</span>
                  <span class="hint">{t(isMac ? 'default.noHint.mac' : 'default.noHint')}</span>
                  <span class="buttons">
                    <button onclick={() => cmd({ type: 'makeDefaultBrowser' })}>{t('default.make')}</button>
                  </span>
                </span>
              </div>
            {:else}
              <div class="option">
                <span>
                  <span class="title">{t('default.unavailable')}</span>
                  <span class="hint">{t(isMac ? 'default.unavailableHint.mac' : 'default.unavailableHint')}</span>
                </span>
              </div>
            {/if}
          </div>

          <h2 class="next">{t('arc.title')}</h2>
          <p class="lead">{t('arc.lead')}</p>
          <div class="options">
            {#if arcPreview}
              <p class="hint">{t('arc.found', { file: arcPreview.file })}</p>
              {#each arcPreview.spaces as sp (sp.id)}
                <label class="option" class:checked={arcChosen.includes(sp.id)}>
                  <input type="checkbox" checked={arcChosen.includes(sp.id)} onchange={() => toggleArc(sp.id)} />
                  <span>
                    <span class="title"><span class="dot" style:background={sp.color}></span>{sp.title}</span>
                    <span class="hint">
                      {t('arc.counts', { pinned: sp.pinned, folders: sp.folders, unpinned: sp.unpinned })}
                    </span>
                  </span>
                </label>
              {/each}
              <label class="option" class:checked={arcUnpinned}>
                <input type="checkbox" bind:checked={arcUnpinned} />
                <span>
                  <span class="title">{t('arc.unpinned')}</span>
                  <span class="hint">{t('arc.unpinnedHint')}</span>
                </span>
              </label>
              <span class="buttons top">
                <button
                  disabled={!arcChosen.length}
                  onclick={() => cmd({ type: 'arcImport', spaceIds: [...arcChosen], unpinned: arcUnpinned })}
                  >{t('arc.import')}</button
                >
                <button class="link" onclick={() => cmd({ type: 'arcReset' })}>{t('arc.cancel')}</button>
              </span>
            {:else if s.arc.status === 'done'}
              <div class="option checked">
                <span class="ok"><Icon name="check" size={16} /></span>
                <span class="grow">
                  <span class="title">{t('arc.done', { spaces: s.arc.spaces, tabs: s.arc.tabs })}</span>
                  <span class="buttons">
                    <button class="link" onclick={() => cmd({ type: 'arcReset' })}>{t('arc.again')}</button>
                  </span>
                </span>
              </div>
            {:else}
              <div class="option">
                <span class="grow">
                  {#if s.arc.status === 'error'}
                    <span class="title warn">{t('arc.error')}</span>
                  {/if}
                  <span class="hint">{t('arc.where')}</span>
                  <span class="folder"><span class="path" title={ARC_PATH}>{ARC_PATH}</span></span>
                  <span class="hint">{t(isMac ? 'arc.hidden.mac' : 'arc.hidden')}</span>
                  <span class="buttons">
                    <button onclick={() => cmd({ type: 'arcChoose' })}>{t('arc.choose')}</button>
                  </span>
                </span>
              </div>
            {/if}
          </div>

          <h2 class="next">{t('update.title')}</h2>
          <p class="lead">{t('update.lead')}</p>
          <div class="options">
            <div class="option">
              <span class="grow">
                <span class="title">Nook {s.update.current}</span>
                <span class="hint">
                  {#if s.update.status === 'unsupported'}
                    {t('update.unsupported')}
                  {:else if s.update.status === 'unconfigured'}
                    {t('update.unconfigured')}
                  {:else if s.update.status === 'checking'}
                    {t('update.checking')}
                  {:else if s.update.status === 'latest'}
                    {s.update.checkedAt
                      ? t('update.latestAt', { time: checkedAt(s.update.checkedAt) })
                      : t('update.latest')}
                  {:else if s.update.status === 'available'}
                    {t('update.available', { version: s.update.version ?? '' })}
                  {:else if s.update.status === 'downloading'}
                    {t('update.downloading', { version: s.update.version ?? '', percent: s.update.percent })}
                  {:else if s.update.status === 'ready'}
                    {t('update.restarting', { version: s.update.version ?? '' })}
                  {:else if s.update.status === 'error'}
                    {t('update.error', { error: s.update.error ?? '' })}
                  {:else}
                    {t('update.never')}
                  {/if}
                </span>
                {#if s.update.status !== 'unsupported' && s.update.status !== 'unconfigured'}
                  <span class="buttons">
                    {#if s.update.status === 'available' || (s.update.status === 'error' && s.update.version)}
                      <button onclick={() => cmd({ type: 'updateInstall' })}
                        >{t('update.installTo', { version: s.update.version ?? '' })}</button
                      >
                    {/if}
                    <button
                      disabled={s.update.status === 'checking' ||
                        s.update.status === 'downloading' ||
                        s.update.status === 'ready'}
                      onclick={() => cmd({ type: 'updateCheck' })}>{t('update.checkNow')}</button
                    >
                  </span>
                {/if}
              </span>
            </div>
          </div>
        {:else if section === 'extensions'}
          <h2>{t('settings.section.extensions')}</h2>
          <p class="lead">{t('extSettings.lead')}</p>
          <div class="options">
            {#each s.extensions as ext (ext.id)}
              <div class="option ext">
                {#if ext.icon}<img src={ext.icon} alt="" width="32" height="32" />{:else}<span class="noicon"
                    ><Icon name="puzzle" size={18} /></span
                  >{/if}
                <span class="grow">
                  <span class="title">{ext.name} <span class="version">{ext.version}</span></span>
                  {#if ext.description}<span class="hint">{ext.description}</span>{/if}
                </span>
                <span class="buttons top">
                  <button class="link" onclick={() => cmd({ type: 'removeExtension', id: ext.id })}
                    >{t('extSettings.remove')}</button
                  >
                </span>
              </div>
            {:else}
              <div class="option"><span class="hint">{t('extSettings.none')}</span></div>
            {/each}
          </div>
          <div class="buttons">
            <button onclick={() => cmd({ type: 'openWebStore' })}>{t('extSettings.openStore')}</button>
          </div>
        {:else if section === 'privacy'}
          <h2>{t('dns.title')}</h2>
          <p class="lead">{t('dns.lead')}</p>
          <div class="options">
            {#each DNS_PROVIDERS as provider (provider)}
              <label class="option" class:checked={s.dns === provider}>
                <input
                  type="radio"
                  name="dns"
                  checked={s.dns === provider}
                  onchange={() => cmd({ type: 'setDns', provider })}
                />
                <span>
                  <span class="title">{provider === 'system' ? t('dns.system') : DNS_NAMES[provider]}</span>
                  <span class="hint">{t(dnsInfo(provider))}</span>
                </span>
              </label>
            {/each}
          </div>

          <h2 class="next">{t('prot.title')}</h2>
          <p class="lead">{t('prot.lead')}</p>
          <div class="options">
            {#each PROTECTIONS as key (key)}
              <label class="option" class:checked={s.protection[key]}>
                <input
                  type="checkbox"
                  checked={s.protection[key]}
                  onchange={(e) => cmd({ type: 'setProtection', key, on: e.currentTarget.checked })}
                />
                <span>
                  <span class="title">{t(protName(key))}</span>
                  <span class="hint">{t(protHint(key))}</span>
                </span>
              </label>
            {/each}
          </div>
        {:else}
          <h2>{t('dlSettings.title')}</h2>
          <div class="options">
            <label class="option" class:checked={!s.downloads.ask}>
              <input
                type="radio"
                name="dl"
                checked={!s.downloads.ask}
                onchange={() => cmd({ type: 'setDownloadsAsk', ask: false })}
              />
              <span class="grow">
                <span class="title">{t('dlSettings.folder')}</span>
                <span class="hint">{t('dlSettings.folderHint')}</span>
                <span class="folder">
                  <Icon name="folder" size={14} />
                  <span class="path" title={folder}>{folder}</span>
                </span>
                {#if s.downloadsDirMissing}
                  <span class="warn">{t('dlSettings.missing')}</span>
                {/if}
                <span class="buttons">
                  <button onclick={() => cmd({ type: 'chooseDownloadsDir' })}>{t('dlSettings.choose')}</button>
                  {#if s.downloads.dir}
                    <button class="link" onclick={() => cmd({ type: 'resetDownloadsDir' })}>
                      {t('dlSettings.reset')}
                    </button>
                  {/if}
                </span>
              </span>
            </label>
            <label class="option" class:checked={s.downloads.ask}>
              <input
                type="radio"
                name="dl"
                checked={s.downloads.ask}
                onchange={() => cmd({ type: 'setDownloadsAsk', ask: true })}
              />
              <span>
                <span class="title">{t('dlSettings.ask')}</span>
                <span class="hint">{t('dlSettings.askHint')}</span>
              </span>
            </label>
          </div>
        {/if}
      {/if}
    </div>
  </main>
</div>

<!--
  The ✕ button comes last in the document: Chromium processes -webkit-app-region zones in order
  of appearance, so a later no-drag cuts a hole in the drag strips above. If the button came
  first, the drag strips would cover it, and a mouse click would drag the window instead of closing it.
-->
{#if !isMac}
  <button class="close" title={t('settings.close')} onclick={close}><Icon name="close" size={16} /></button>
{/if}

<style>
  /* Custom close button in the top-right corner (above the drag region). */
  .close {
    position: fixed;
    top: 0;
    right: 0;
    z-index: 1;
    width: 46px;
    height: 40px;
    display: grid;
    place-items: center;
    border: 0;
    background: none;
    color: var(--fg-muted);
    -webkit-app-region: no-drag;
  }

  .close:hover {
    background: #c42b1c;
    color: #fff;
  }

  .layout {
    display: flex;
    height: 100%;
  }

  /* Frameless window: it can be dragged by the top strip. */
  .drag {
    height: 40px;
    flex: none;
    -webkit-app-region: drag;
  }

  nav {
    width: 200px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 0 10px;
    background: var(--panel);
  }

  nav .drag {
    margin: 0 -10px;
  }

  h1 {
    margin: 0 8px 12px;
    font-size: 16px;
    font-weight: 600;
  }

  nav button {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 34px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--fg-muted);
    text-align: left;
  }

  nav button:hover {
    background: var(--hover);
    color: var(--fg);
  }

  nav button.active {
    background: var(--active);
    color: var(--fg);
  }

  main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .content {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 32px 32px;
  }

  h2 {
    margin: 0 0 6px;
    font-size: 18px;
    font-weight: 600;
  }

  /* Secondary heading within a section. */
  h2.next {
    margin-top: 28px;
  }

  .lead {
    margin: 0 0 16px;
    max-width: 560px;
    color: var(--fg-muted);
    line-height: 1.5;
  }

  .options {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 560px;
    margin-top: 12px;
  }

  .option {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 14px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
  }

  .option:hover {
    background: var(--hover);
  }

  .option.checked {
    border-color: color-mix(in oklab, var(--accent) 70%, transparent);
    background: color-mix(in oklab, var(--accent) 10%, transparent);
  }

  .option input {
    margin: 2px 0 0;
    accent-color: var(--accent);
  }

  .option > span {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  .title {
    font-weight: 600;
  }

  .hint {
    color: var(--fg-muted);
    line-height: 1.45;
  }

  .folder {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    padding: 6px 10px;
    border-radius: 7px;
    background: rgba(0, 0, 0, 0.25);
    color: var(--fg-muted);
  }

  .path {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--fg);
  }

  .warn {
    color: #ffb86b;
  }

  .ext {
    align-items: center;
  }

  .ext img,
  .noicon {
    width: 32px;
    height: 32px;
    flex: none;
  }

  .noicon {
    display: grid;
    place-items: center;
    color: var(--fg-muted);
  }

  .version {
    margin-left: 4px;
    font-weight: 400;
    color: var(--fg-muted);
  }

  .buttons.top {
    margin-top: 0;
  }

  .dot {
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-right: 7px;
    border-radius: 50%;
    vertical-align: 1px;
  }

  .buttons button:disabled {
    opacity: 0.5;
  }

  .ok {
    margin-top: 1px;
    color: var(--accent);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
  }

  .buttons button {
    padding: 5px 12px;
    border: 0;
    border-radius: 7px;
    background: var(--active);
  }

  .buttons button:hover {
    background: rgba(255, 255, 255, 0.18);
  }

  /* Short choices side by side rather than one per line. */
  .options.choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  }

  /* The archive's count, with "Clear archive" at the right. */
  .archived {
    margin-top: 10px;
  }

  .archived .hint {
    flex: 1;
  }

  .buttons .link {
    background: none;
    color: var(--fg-muted);
  }

  .buttons .link:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
