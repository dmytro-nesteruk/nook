<script lang="ts">
  import { setLang, t } from './lib/i18n.svelte'
  import { DNS_NAMES, DNS_PROVIDERS, type DnsProvider, type SettingsSection, type SettingsState } from '../../shared/types'
  import { LANG_NAMES, type LangSetting } from '../../shared/i18n'
  import Icon from './components/Icon.svelte'

  let s = $state<SettingsState | null>(null)
  let section = $state<SettingsSection>('general')
  let lastOpen = 0
  const LANG_CHOICES: LangSetting[] = ['system', 'en', 'uk']

  const cmd = window.nook.cmd
  window.nook.on('settings', (next) => {
    setLang(next.lang)
    // Розділ перемикаємо лише при новому відкритті (шестірня → «Завантаження»),
    // а не при кожній зміні налаштувань.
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

  const SECTIONS: { id: SettingsSection; label: string; icon: 'settings' | 'shield' | 'download' | 'puzzle' }[] = [
    { id: 'general', label: 'Загальні', icon: 'settings' },
    { id: 'privacy', label: 'Приватність', icon: 'shield' },
    { id: 'downloads', label: 'Завантаження', icon: 'download' },
    { id: 'extensions', label: 'Розширення', icon: 'puzzle' },
  ]

  const DNS_INFO: Record<DnsProvider, string> = {
    quad9: 'Швейцарська некомерційна організація. Не зберігає IP-адреси, блокує відомі шкідливі домени.',
    mullvad: 'Від VPN-провайдера Mullvad. Не веде журналів запитів.',
    cloudflare: 'Найшвидший у більшості регіонів. Журнали видаляє за 24 години, але це велика американська компанія.',
    system: 'DNS провайдера або роутера, без шифрування: вони бачать, які сайти ви відкриваєте. Знадобиться для Wi-Fi з входом через сторінку (готелі, аеропорти).',
  }

  const folder = $derived(s ? (s.downloads.dir ?? s.systemDownloadsDir) : '')
</script>

<svelte:window {onkeydown} />

<div class="layout">
  <nav>
    <div class="drag"></div>
    <h1>Налаштування</h1>
    {#each SECTIONS as item (item.id)}
      <button class:active={section === item.id} onclick={() => (section = item.id)}>
        <Icon name={item.icon} size={15} />
        {item.label}
      </button>
    {/each}
  </nav>

  <main>
    <div class="drag"></div>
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

        <h2 class="next">Браузер за замовчуванням</h2>
        <p class="lead">
          Тоді посилання з інших програм (месенджерів, пошти, документів) відкриватимуться в Nook — у міні-вікні,
          звідки сторінку можна одним кліком перенести в простір.
        </p>
        <div class="options">
          {#if s.defaultBrowser === 'yes'}
            <div class="option checked">
              <span class="ok"><Icon name="check" size={16} /></span>
              <span>
                <span class="title">Nook — ваш браузер за замовчуванням</span>
                <span class="hint">Змінити це можна в Параметрах Windows, у «Програмах за замовчуванням».</span>
              </span>
            </div>
          {:else if s.defaultBrowser === 'no'}
            <div class="option">
              <span class="grow">
                <span class="title">Зараз посилання відкриває інший браузер</span>
                <span class="hint">
                  Windows не дозволяє програмам робити себе браузером за замовчуванням: відкриються Параметри
                  Windows зі сторінкою Nook, де це вибирається однією кнопкою вгорі.
                </span>
                <span class="buttons">
                  <button onclick={() => cmd({ type: 'makeDefaultBrowser' })}>Зробити Nook браузером за замовчуванням</button>
                </span>
              </span>
            </div>
          {:else}
            <div class="option">
              <span>
                <span class="title">Доступно у встановленому Nook</span>
                <span class="hint">
                  Цей Nook запущено з коду (профіль «Nook Dev»), він не зареєстрований у Windows як браузер.
                  Встановіть Nook інсталятором (pnpm dist).
                </span>
              </span>
            </div>
          {/if}
        </div>

        <h2 class="next">Оновлення</h2>
        <p class="lead">
          Раз на кілька годин Nook перевіряє на GitHub, чи вийшла нова версія. Завантажує й встановлює її лише після
          «Оновити»; вкладки й простори при цьому лишаються.
        </p>
        <div class="options">
          <div class="option">
            <span class="grow">
              <span class="title">Nook {s.update.current}</span>
              <span class="hint">
                {#if s.update.status === 'unsupported'}
                  Оновлення працюють у встановленому Nook; цей запущено з коду.
                {:else if s.update.status === 'unconfigured'}
                  У цій збірці не вказано, де шукати нові версії (розділ publish в electron-builder.yml).
                {:else if s.update.status === 'checking'}
                  Перевірка…
                {:else if s.update.status === 'latest'}
                  Це остання версія{s.update.checkedAt ? ` (перевірено о ${new Date(s.update.checkedAt).toLocaleTimeString('uk', { hour: '2-digit', minute: '2-digit' })})` : ''}.
                {:else if s.update.status === 'available'}
                  Доступна версія {s.update.version}.
                {:else if s.update.status === 'downloading'}
                  Завантаження {s.update.version}: {s.update.percent}%
                {:else if s.update.status === 'ready'}
                  Перезапуск у {s.update.version}…
                {:else if s.update.status === 'error'}
                  Помилка: {s.update.error}
                {:else}
                  Ще не перевіряли.
                {/if}
              </span>
              {#if s.update.status !== 'unsupported' && s.update.status !== 'unconfigured'}
                <span class="buttons">
                  {#if s.update.status === 'available' || (s.update.status === 'error' && s.update.version)}
                    <button onclick={() => cmd({ type: 'updateInstall' })}>Оновити до {s.update.version}</button>
                  {/if}
                  <button
                    disabled={s.update.status === 'checking' || s.update.status === 'downloading' || s.update.status === 'ready'}
                    onclick={() => cmd({ type: 'updateCheck' })}>Перевірити зараз</button
                  >
                </span>
              {/if}
            </span>
          </div>
        </div>
      {:else if section === 'extensions'}
        <h2>Розширення</h2>
        <p class="lead">
          Розширення з Chrome Web Store працюють в усіх просторах, крім тимчасового. Дані розширення у кожному просторі
          свої: наприклад, у менеджер паролів треба увійти в кожному просторі окремо. Раз на кілька годин Nook перевіряє
          оновлення розширень на серверах Google.
        </p>
        <div class="options">
          {#each s.extensions as ext (ext.id)}
            <div class="option ext">
              {#if ext.icon}<img src={ext.icon} alt="" width="32" height="32" />{:else}<span class="noicon"><Icon name="puzzle" size={18} /></span>{/if}
              <span class="grow">
                <span class="title">{ext.name} <span class="version">{ext.version}</span></span>
                {#if ext.description}<span class="hint">{ext.description}</span>{/if}
              </span>
              <span class="buttons top">
                <button class="link" onclick={() => cmd({ type: 'removeExtension', id: ext.id })}>Видалити</button>
              </span>
            </div>
          {:else}
            <div class="option"><span class="hint">Розширень поки немає.</span></div>
          {/each}
        </div>
        <div class="buttons">
          <button onclick={() => cmd({ type: 'openWebStore' })}>Відкрити Chrome Web Store</button>
        </div>
      {:else if section === 'privacy'}
        <h2>Захищений DNS</h2>
        <p class="lead">
          Щоб відкрити сайт, браузер спершу питає в DNS-сервера його адресу. Nook шифрує ці запити (DNS-over-HTTPS),
          тож провайдер і мережа не бачать, які сайти ви відкриваєте. Діє для всіх просторів.
        </p>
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
                <span class="hint">{DNS_INFO[provider]}</span>
              </span>
            </label>
          {/each}
        </div>
      {:else}
        <h2>Куди зберігати файли</h2>
        <div class="options">
          <label class="option" class:checked={!s.downloads.ask}>
            <input
              type="radio"
              name="dl"
              checked={!s.downloads.ask}
              onchange={() => cmd({ type: 'setDownloadsAsk', ask: false })}
            />
            <span class="grow">
              <span class="title">У папку</span>
              <span class="hint">Без питань, щойно завантаження почнеться. Однакові назви отримують номер: файл (1).pdf.</span>
              <span class="folder">
                <Icon name="folder" size={14} />
                <span class="path" title={folder}>{folder}</span>
              </span>
              {#if s.downloadsDirMissing}
                <span class="warn">Цієї папки зараз немає, тому Nook питатиме, куди зберегти.</span>
              {/if}
              <span class="buttons">
                <button onclick={() => cmd({ type: 'chooseDownloadsDir' })}>Вибрати папку…</button>
                {#if s.downloads.dir}
                  <button class="link" onclick={() => cmd({ type: 'resetDownloadsDir' })}>
                    Повернути системну «Завантаження»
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
              <span class="title">Щоразу питати</span>
              <span class="hint">Перед кожним завантаженням — діалог «Зберегти як», відкритий у папці, куди зберігали востаннє.</span>
            </span>
          </label>
        </div>
      {/if}
    {/if}
  </main>
</div>

<!--
  Кнопка ✕ — останньою в документі: Chromium обробляє зони -webkit-app-region в порядку
  появи, тож пізніша no-drag вирізає дірку в смугах перетягування вище. Якби кнопка стояла
  першою, смуги перетягування накрили б її, і клік мишею тягнув би вікно, а не закривав.
-->
<button class="close" title="Закрити (Esc)" onclick={close}><Icon name="close" size={16} /></button>

<style>
  /* Своя кнопка закриття у правому верхньому куті (поверх зони перетягування). */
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

  /* Вікно без системної рамки: тягнути можна за верхню смугу. */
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
    overflow-y: auto;
    padding: 0 32px 32px;
  }

  main .drag {
    margin: 0 -32px;
    position: sticky;
    top: 0;
  }

  h2 {
    margin: 0 0 6px;
    font-size: 18px;
    font-weight: 600;
  }

  /* Другий заголовок у розділі. */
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

  .buttons .link {
    background: none;
    color: var(--fg-muted);
  }

  .buttons .link:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
