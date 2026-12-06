<script lang="ts">
  // The welcome window (first launch) and "What's new" (after an update), main/intro.ts.
  // The welcome: five short steps, each one optional: language, import from Arc, default browser,
  // privacy, shortcuts. They change the same settings as the settings window, with its commands.
  import { untrack } from 'svelte'
  import { fly } from 'svelte/transition'

  import { LANG_NAMES, type LangSetting, type MessageKey } from '../../shared/i18n'
  import { formatKeys } from '../../shared/keys'
  import {
    ARCHIVE_AFTER,
    DNS_NAMES,
    DNS_PROVIDERS,
    type DnsProvider,
    type IntroState,
    PROTECTIONS,
  } from '../../shared/types'
  import Icon, { type IconName } from './components/Icon.svelte'
  import { ARC_PATH } from './lib/arc'
  import { setLang, t } from './lib/i18n.svelte'
  import { isMac } from './lib/platform'
  import { GRAIN_STRENGTH, background, grain, inkOn } from './lib/theme'

  let s = $state<IntroState | null>(null)
  window.nook.on('intro', (next) => {
    setLang(next.lang)
    s = next
  })

  const cmd = window.nook.cmd
  const done = (): void => cmd({ type: 'introDone' })

  type Step = 'language' | 'arc' | 'browser' | 'privacy' | 'tips'
  const STEPS: { id: Step; icon: IconName }[] = [
    { id: 'language', icon: 'globe' },
    { id: 'arc', icon: 'download' },
    { id: 'browser', icon: 'link' },
    { id: 'privacy', icon: 'shield' },
    { id: 'tips', icon: 'bolt' },
  ]
  let step = $state(0)
  const last = STEPS.length - 1
  const go = (i: number): void => {
    step = Math.max(0, Math.min(last, i))
  }

  const LANG_CHOICES: LangSetting[] = ['system', 'en', 'uk']
  const dnsLabel = (p: DnsProvider): string => (p === 'system' ? t('dns.system') : DNS_NAMES[p])
  const dnsInfo = (p: DnsProvider): MessageKey => `dns.info.${p}`

  // Import from Arc: as in settings, every newly opened file has all its spaces chosen.
  const arc = $derived(s?.settings.arc ?? { status: 'idle' as const })
  const arcPreview = $derived(arc.status === 'preview' ? arc : null)
  let arcChosen = $state<string[]>([])
  const arcKey = $derived(arcPreview ? arcPreview.file + ':' + arcPreview.spaces.map((sp) => sp.id).join() : '')
  $effect(() => {
    void arcKey
    arcChosen = untrack(() => arcPreview?.spaces.map((sp) => sp.id) ?? [])
  })
  const toggleArc = (id: string): void => {
    arcChosen = arcChosen.includes(id) ? arcChosen.filter((x) => x !== id) : [...arcChosen, id]
  }

  const k = (combo: string): string => formatKeys(combo, isMac)
  const KEYS: { keys: string; label: MessageKey }[] = [
    { keys: k('Ctrl+K'), label: 'intro.key.palette' },
    { keys: k('Ctrl+S'), label: 'intro.key.sidebar' },
    { keys: `${k('Ctrl')} + ${t('intro.key.click')}`, label: 'intro.key.split' },
    { keys: k('Ctrl+1…9'), label: 'intro.key.spaces' },
    { keys: k('Ctrl+Shift+N'), label: 'intro.key.temp' },
    { keys: k('Ctrl+Shift+2'), label: 'intro.key.screenshot' },
  ]

  // The background's three lights: the space's gradient colors, or its one color and a lighter one.
  const glow = $derived.by(() => {
    if (!s) return []
    const c = s.theme.colors?.length ? s.theme.colors : [s.theme.color]
    return [c[0], c[1] ?? `color-mix(in oklab, ${c[0]} 65%, white)`, c[2] ?? c[0]]
  })

  /** Keys in the notes are written the Windows way: on macOS, ⌘ etc. */
  const withKeys = (text: string): string =>
    isMac ? text.replace(/Ctrl+[^s,;:.)]+/g, (combo) => formatKeys(combo, true)) : text

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') done()
  }
</script>

<svelte:window {onkeydown} />

{#if s}
  <!-- As the main window: the space's colors all around, the step on a dark "page" inset in them. -->
  <div
    class="layout"
    style:--ws={s.theme.color}
    style:--on-ws={inkOn(s.theme.color)}
    style:background={background(s.theme)}
  >
    <!-- Slowly drifting light in the space's colors, under the grain. -->
    <div class="aurora" aria-hidden="true">
      {#each glow as c, i (i)}
        <span class="blob b{i}" style:--c={c}></span>
      {/each}
    </div>
    {#if s.theme.grain}
      {@const tile = grain()}
      <div
        class="grain"
        style:opacity={s.theme.grain * GRAIN_STRENGTH}
        style:background-image={tile.url}
        style:background-size="{tile.size}px {tile.size}px"
      ></div>
    {/if}
    <aside>
      <div class="brand">
        <span class="logo">N</span>
        <span>
          <span class="name">Nook</span>
          <span class="version">{s.version}</span>
        </span>
      </div>
      {#if s.mode === 'welcome'}
        <ol class="steps">
          {#each STEPS as st, i (st.id)}
            <li>
              <button class:current={i === step} class:passed={i < step} onclick={() => go(i)}>
                <span class="mark">
                  {#if i < step}<Icon name="check" size={13} />{:else}<Icon name={st.icon} size={13} />{/if}
                </span>
                {t(`intro.step.${st.id}`)}
              </button>
            </li>
          {/each}
        </ol>
      {/if}
      <p class="tagline">{t('intro.tagline')}</p>
    </aside>

    <main>
      {#if s.mode === 'welcome'}
        {@const id = STEPS[step].id}
        {#key step}
          <section class="body" in:fly={{ y: 10, duration: 220 }}>
            <h1>{t(`intro.${id}.title`)}</h1>
            <p class="lead">{t(`intro.${id}.lead`)}</p>

            {#if id === 'language'}
              <div class="cards">
                {#each LANG_CHOICES as choice (choice)}
                  <button
                    class="card"
                    class:on={s.settings.language === choice}
                    onclick={() => cmd({ type: 'setLanguage', language: choice })}
                  >
                    <span class="radio"></span>
                    {choice === 'system'
                      ? t('settings.languageSystem', { name: LANG_NAMES[s.settings.systemLang] })
                      : LANG_NAMES[choice]}
                  </button>
                {/each}
              </div>
            {:else if id === 'arc'}
              {#if arcPreview}
                <p class="hint">{t('arc.found', { file: arcPreview.file })}</p>
                <div class="list">
                  {#each arcPreview.spaces as sp (sp.id)}
                    <label class="card" class:on={arcChosen.includes(sp.id)}>
                      <input type="checkbox" checked={arcChosen.includes(sp.id)} onchange={() => toggleArc(sp.id)} />
                      <span class="dot" style:background={sp.color}></span>
                      <span class="grow">
                        <span class="title">{sp.title}</span>
                        <span class="hint">
                          {t('arc.counts', { pinned: sp.pinned, folders: sp.folders, unpinned: sp.unpinned })}
                        </span>
                      </span>
                    </label>
                  {/each}
                </div>
                <div class="row">
                  <button
                    class="primary"
                    disabled={!arcChosen.length}
                    onclick={() => cmd({ type: 'arcImport', spaceIds: [...arcChosen], unpinned: false })}
                    >{t('arc.import')}</button
                  >
                  <button class="link" onclick={() => cmd({ type: 'arcReset' })}>{t('arc.cancel')}</button>
                </div>
              {:else if arc.status === 'done'}
                <div class="card on static">
                  <span class="ok"><Icon name="check" size={16} /></span>
                  <span>{t('arc.done', { spaces: arc.spaces, tabs: arc.tabs })}</span>
                </div>
              {:else}
                {#if arc.status === 'error'}<p class="warn">{t('arc.error')}</p>{/if}
                <p class="hint">{t('arc.where')}</p>
                <code title={ARC_PATH}>{ARC_PATH}</code>
                <p class="hint">{t(isMac ? 'arc.hidden.mac' : 'arc.hidden')}</p>
                <div class="row">
                  <button class="secondary" onclick={() => cmd({ type: 'arcChoose' })}>{t('arc.choose')}</button>
                </div>
              {/if}
            {:else if id === 'browser'}
              {#if s.settings.defaultBrowser === 'yes'}
                <div class="card on static">
                  <span class="ok"><Icon name="check" size={16} /></span>
                  <span>{t('default.yes')}</span>
                </div>
              {:else if s.settings.defaultBrowser === 'no'}
                <div class="row">
                  <button class="secondary" onclick={() => cmd({ type: 'makeDefaultBrowser' })}>
                    {t('default.make')}
                  </button>
                </div>
                <p class="hint">{t(isMac ? 'default.noHint.mac' : 'default.noHint')}</p>
              {:else}
                <div class="card static">
                  <span>
                    <span class="title">{t('default.unavailable')}</span>
                    <span class="hint">{t(isMac ? 'default.unavailableHint.mac' : 'default.unavailableHint')}</span>
                  </span>
                </div>
              {/if}
            {:else if id === 'privacy'}
              <h2>{t('intro.privacy.dns')}</h2>
              <div class="segments">
                {#each DNS_PROVIDERS as p (p)}
                  <button
                    class:on={s.settings.dns === p}
                    title={t(dnsInfo(p))}
                    onclick={() => cmd({ type: 'setDns', provider: p })}>{dnsLabel(p)}</button
                  >
                {/each}
              </div>
              <p class="hint small">{t(dnsInfo(s.settings.dns))}</p>
              <h2>{t('prot.title')}</h2>
              <div class="toggles">
                {#each PROTECTIONS as key (key)}
                  <label class="toggle" title={t(`prot.${key}.hint`)}>
                    <span class="grow">{t(`prot.${key}`)}</span>
                    <input
                      type="checkbox"
                      checked={s.settings.protection[key]}
                      onchange={(e) => cmd({ type: 'setProtection', key, on: e.currentTarget.checked })}
                    />
                    <span class="switch"></span>
                  </label>
                {/each}
              </div>
            {:else}
              <div class="keys">
                {#each KEYS as key (key.label)}
                  <kbd>{key.keys}</kbd>
                  <span>{t(key.label)}</span>
                {/each}
              </div>
              <h2>{t('intro.tips.archive')}</h2>
              <div class="segments">
                {#each ARCHIVE_AFTER as after (after)}
                  <button
                    class:on={s.settings.archiveAfter === after}
                    onclick={() => cmd({ type: 'setArchiveAfter', after })}>{t(`intro.archive.${after}`)}</button
                  >
                {/each}
              </div>
            {/if}
          </section>
        {/key}

        <footer>
          {#if step > 0}
            <button class="link" onclick={() => go(step - 1)}>{t('intro.back')}</button>
          {:else}
            <button class="link" onclick={done}>{t('intro.skip')}</button>
          {/if}
          <span class="grow"></span>
          {#if step < last}
            <button class="primary" onclick={() => go(step + 1)}>
              {t('intro.next')}
              <Icon name="forward" size={14} />
            </button>
          {:else}
            <button class="primary" onclick={done}>{t('intro.start')}</button>
          {/if}
        </footer>
      {:else}
        <section class="body">
          <h1>{t('intro.whatsnew', { version: s.notes[0]?.version ?? s.version })}</h1>
          <p class="lead">{t('intro.whatsnewLead')}</p>
          {#each s.notes as entry, i (entry.version)}
            {#if i > 0}<h2 class="version">Nook {entry.version}</h2>{/if}
            <ul class="notes">
              {#each entry.items as item (item.title.en)}
                <li>
                  <span class="badge"><Icon name={item.icon as IconName} size={17} /></span>
                  <span>
                    <span class="title">{item.title[s.lang]}</span>
                    <span class="hint">{withKeys(item.text[s.lang])}</span>
                  </span>
                </li>
              {/each}
            </ul>
          {/each}
        </section>
        <footer>
          <span class="grow"></span>
          <button class="primary" onclick={done}>{t('intro.close')}</button>
        </footer>
      {/if}
    </main>
  </div>
{/if}

<!-- Frameless window: dragged by the top strip. Last but the ✕, whose no-drag cuts a hole in it
     (Chromium processes the regions in document order, see Settings.svelte). -->
<div class="drag"></div>
{#if !isMac}
  <button class="close" title={t('intro.close')} onclick={done}><Icon name="close" size={16} /></button>
{/if}

<style>
  .layout {
    position: relative;
    isolation: isolate;
    display: flex;
    height: 100%;
  }

  /* ---------- The side panel, in the active space's colors ---------- */

  aside {
    width: 250px;
    flex: none;
    display: flex;
    flex-direction: column;
    padding: 56px 18px 22px;
  }

  /* ---------- The moving background ---------- */
  /* Big soft spots (radial gradients, no blur filter) moved by transform only: the compositor does it. */

  .aurora {
    position: absolute;
    inset: 0;
    z-index: -2;
    overflow: hidden;
    pointer-events: none;
  }

  .blob {
    position: absolute;
    width: 75%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, color-mix(in oklab, var(--c) 42%, transparent), transparent 68%);
    will-change: transform;
    animation: drift 22s ease-in-out infinite alternate;
  }

  .b0 {
    top: -30%;
    left: -25%;
  }

  .b1 {
    right: -30%;
    bottom: -40%;
    animation-duration: 26s;
    animation-delay: -9s;
    animation-name: drift2;
  }

  .b2 {
    top: 10%;
    left: 20%;
    width: 55%;
    animation-duration: 18s;
    animation-delay: -4s;
    animation-name: drift3;
  }

  @keyframes drift {
    to {
      transform: translate(30%, 25%) scale(1.15);
    }
  }

  @keyframes drift2 {
    to {
      transform: translate(-35%, -20%) scale(0.9);
    }
  }

  @keyframes drift3 {
    from {
      transform: translate(-20%, 15%) scale(0.85);
    }
    to {
      transform: translate(25%, -20%) scale(1.2);
    }
  }

  /* The system asks for less motion: the light stays where it is. */
  @media (prefers-reduced-motion: reduce) {
    .blob {
      animation: none;
    }
  }

  .grain {
    position: absolute;
    inset: 0;
    z-index: -1;
    mix-blend-mode: overlay;
    pointer-events: none;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 6px;
  }

  /* The app icon (build/icon.png), drawn. */
  .logo {
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border-radius: 11px;
    background: linear-gradient(135deg, #9077ff, #6343e6);
    box-shadow: 0 6px 18px rgba(99, 67, 230, 0.35);
    color: #fff;
    font-size: 22px;
    font-weight: 700;
  }

  .name {
    display: block;
    font-size: 17px;
    font-weight: 600;
  }

  .version {
    display: block;
    color: var(--fg-muted);
    font-size: 12px;
  }

  .steps {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 34px 0 0;
    padding: 0;
    list-style: none;
  }

  .steps button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 36px;
    padding: 0 8px;
    border: 0;
    border-radius: 9px;
    background: none;
    color: var(--fg-muted);
    text-align: left;
    transition:
      background 0.15s,
      color 0.15s;
  }

  .steps button:hover {
    background: rgba(255, 255, 255, 0.06);
    color: var(--fg);
  }

  .steps button.current {
    background: rgba(255, 255, 255, 0.12);
    color: var(--fg);
    font-weight: 600;
  }

  .mark {
    width: 24px;
    height: 24px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.08);
  }

  .current .mark {
    background: color-mix(in oklab, var(--ws) 70%, white);
    color: #16151a;
  }

  .passed .mark {
    color: color-mix(in oklab, var(--ws) 55%, white);
  }

  .tagline {
    margin: auto 6px 0;
    color: var(--fg-muted);
    font-size: 12px;
    line-height: 1.5;
  }

  /* ---------- The step ---------- */

  /* The page: inset by GAP and rounded by RADIUS, as tabs are in the main window (main/browser.ts). */
  main {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    margin: 8px 8px 8px 0;
    border-radius: 10px;
    background: var(--bg);
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.05);
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    /* The scrolling starts below the ✕ in the corner; the scrollbar stays off the page's right edge. */
    margin: 34px 6px 0 0;
    padding: 10px 34px 12px 40px;
  }

  h1 {
    margin: 0;
    font-size: 26px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .lead {
    max-width: 470px;
    margin: 10px 0 22px;
    color: var(--fg-muted);
    font-size: 14px;
    line-height: 1.5;
  }

  h2 {
    margin: 20px 0 10px;
    font-size: 13px;
    font-weight: 600;
  }

  .hint {
    display: block;
    margin: 0 0 8px;
    color: var(--fg-muted);
    line-height: 1.45;
  }

  .hint.small {
    margin-top: 8px;
    font-size: 12px;
  }

  .warn {
    margin: 0 0 10px;
    color: #f0a35e;
  }

  code {
    display: block;
    margin: 0 0 8px;
    padding: 8px 10px;
    overflow: hidden;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.06);
    font-family: inherit;
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
    user-select: text;
  }

  .cards,
  .list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 470px;
  }

  .list {
    max-height: 210px;
    overflow-y: auto;
  }

  .card {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 46px;
    padding: 8px 14px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 11px;
    background: var(--panel);
    text-align: left;
    transition:
      border-color 0.15s,
      background 0.15s;
  }

  button.card:hover,
  label.card:hover {
    background: color-mix(in oklab, var(--panel) 85%, white);
  }

  .card.on {
    border-color: color-mix(in oklab, var(--ws) 70%, transparent);
    background: color-mix(in oklab, var(--ws) 12%, var(--panel));
  }

  .card.static {
    max-width: 470px;
  }

  .card input {
    accent-color: var(--ws);
  }

  .card .title {
    display: block;
  }

  .card .hint {
    margin: 0;
    font-size: 12px;
  }

  .radio {
    width: 16px;
    height: 16px;
    flex: none;
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-radius: 50%;
  }

  .on .radio {
    border: 5px solid var(--ws);
  }

  .dot {
    width: 10px;
    height: 10px;
    flex: none;
    border-radius: 50%;
  }

  .ok {
    color: var(--ws);
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 14px;
  }

  /* A choice of a few short options, side by side. */
  .segments {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: 11px;
    background: var(--panel);
  }

  .segments button {
    height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--fg-muted);
  }

  .segments button:hover {
    color: var(--fg);
  }

  .segments button.on {
    background: color-mix(in oklab, var(--ws) 30%, rgba(255, 255, 255, 0.06));
    color: var(--fg);
    font-weight: 600;
  }

  .toggles {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    max-width: 520px;
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--panel);
  }

  .toggle input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .switch {
    position: relative;
    width: 30px;
    height: 18px;
    flex: none;
    border-radius: 9px;
    background: rgba(255, 255, 255, 0.16);
    transition: background 0.15s;
  }

  .switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.15s;
  }

  .toggle input:checked + .switch {
    background: var(--ws);
  }

  .toggle input:checked + .switch::after {
    transform: translateX(12px);
  }

  .keys {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 9px 16px;
    max-width: 500px;
  }

  kbd {
    justify-self: start;
    padding: 3px 8px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-bottom-width: 2px;
    border-radius: 7px;
    background: var(--panel);
    font-family: inherit;
    font-size: 12px;
    white-space: nowrap;
  }

  /* ---------- What's new ---------- */

  .notes {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 500px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .notes li {
    display: flex;
    gap: 14px;
  }

  .notes .title {
    display: block;
    margin: 2px 0 4px;
    font-size: 14px;
    font-weight: 600;
  }

  .notes .hint {
    margin: 0;
  }

  .badge {
    width: 36px;
    height: 36px;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: color-mix(in oklab, var(--ws) 22%, var(--panel));
    color: color-mix(in oklab, var(--ws) 60%, white);
  }

  h2.version {
    margin: 26px 0 14px;
    color: var(--fg-muted);
  }

  /* ---------- Buttons ---------- */

  button:focus-visible,
  .toggle:has(input:focus-visible) {
    outline: 2px solid color-mix(in oklab, var(--ws) 60%, white);
    outline-offset: 2px;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 20px 18px 28px;
  }

  button {
    border: 0;
  }

  .primary,
  .secondary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 18px;
    border-radius: 10px;
    font-weight: 600;
  }

  .primary {
    background: var(--ws);
    color: var(--on-ws);
  }

  .primary:hover {
    filter: brightness(1.1);
  }

  .primary:disabled {
    opacity: 0.5;
    filter: none;
  }

  .secondary {
    background: var(--active);
  }

  .secondary:hover {
    background: rgba(255, 255, 255, 0.18);
  }

  .link {
    height: 36px;
    padding: 0 12px;
    border-radius: 10px;
    background: none;
    color: var(--fg-muted);
  }

  .link:hover {
    background: var(--hover);
    color: var(--fg);
  }

  /* ---------- The frame ---------- */

  .drag {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 40px;
    -webkit-app-region: drag;
  }

  /* In the page's top-right corner, following its rounding. */
  .close {
    position: fixed;
    top: 8px;
    right: 8px;
    z-index: 1;
    width: 44px;
    height: 34px;
    border-radius: 0 10px 0 8px;
    display: grid;
    place-items: center;
    background: none;
    color: var(--fg-muted);
    -webkit-app-region: no-drag;
  }

  .close:hover {
    background: #c42b1c;
    color: #fff;
  }
</style>
