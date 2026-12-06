<script lang="ts">
  import { permissionMessage } from '../../../shared/types'
  import type { PermissionKey, PermissionPrompt } from '../../../shared/types'
  import { t } from '../lib/i18n.svelte'
  import { cmd } from '../lib/state.svelte'
  import Icon from './Icon.svelte'
  import type { IconName } from './Icon.svelte'

  /** Permission requests of the active tab; show the first, the rest wait in the queue. */
  let { prompts }: { prompts: PermissionPrompt[] } = $props()

  const ICONS: Record<PermissionKey, IconName> = {
    camera: 'camera',
    microphone: 'mic',
    geolocation: 'location',
    notifications: 'bell',
    'clipboard-read': 'clipboard',
    midi: 'music',
  }

  let remember = $state(true)

  const prompt = $derived(prompts[0])
  const host = $derived(prompt ? new URL(prompt.origin).host : '')
  const what = $derived(prompt ? joinList(prompt.keys.map((k) => t(permissionMessage(k)))) : '')

  /** "camera", "camera and microphone", "a, b and c" */
  function joinList(items: string[]): string {
    if (items.length < 2) return items[0] ?? ''
    return `${items.slice(0, -1).join(', ')} ${t('list.and')} ${items[items.length - 1]}`
  }

  function answer(allow: boolean): void {
    if (!prompt) return
    cmd({ type: 'permissionDecision', id: prompt.id, allow, remember })
    remember = true
  }
</script>

{#if prompt}
  <div class="card" role="alertdialog" aria-label={`${host} ${t('permCard.wants', { what })}`}>
    <div class="head">
      <span class="icons">
        {#each prompt.keys as key (key)}<Icon name={ICONS[key]} size={15} />{/each}
      </span>
      <b>{host}</b>
    </div>
    <p>{t('permCard.wants', { what })}</p>
    <label>
      <input type="checkbox" bind:checked={remember} />
      {t('permCard.remember')}
    </label>
    <div class="buttons">
      <button class="deny" onclick={() => answer(false)}>{t('permCard.deny')}</button>
      <button class="allow" onclick={() => answer(true)}>{t('permCard.allow')}</button>
    </div>
    {#if prompts.length > 1}<div class="more">{t('permCard.more', { n: prompts.length - 1 })}</div>{/if}
  </div>
{/if}

<style>
  .card {
    margin: -2px 0 10px;
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid color-mix(in oklab, var(--ws) 60%, transparent);
    animation: appear 0.15s ease-out;
  }

  @keyframes appear {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }

  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    overflow: hidden;
  }

  .icons {
    display: flex;
    gap: 3px;
    color: color-mix(in oklab, var(--ws) 55%, white);
    flex: none;
  }

  b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  p {
    margin: 4px 0 8px;
  }

  label {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--fg-muted);
    font-size: 12px;
  }

  input {
    margin: 0;
    accent-color: var(--ws);
  }

  .buttons {
    display: flex;
    gap: 6px;
    margin-top: 10px;
  }

  button {
    flex: 1;
    height: 28px;
    border: 0;
    border-radius: 7px;
    font-weight: 600;
  }

  .deny {
    background: rgba(255, 255, 255, 0.08);
  }

  .deny:hover {
    background: rgba(255, 255, 255, 0.14);
  }

  .allow {
    background: var(--ws);
    color: var(--on-ws, #fff);
  }

  .allow:hover {
    background: color-mix(in oklab, var(--ws) 85%, white);
  }

  .more {
    margin-top: 8px;
    color: var(--fg-muted);
    font-size: 12px;
  }
</style>
