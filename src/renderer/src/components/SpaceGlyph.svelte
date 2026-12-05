<script lang="ts">
  // What stands for a space in the space bar: its icon, the first letter of its name without one,
  // and a ghost for the temporary space.
  import { SPACE_ICONS } from '../../../shared/space-icons'
  import type { Workspace } from '../../../shared/types'
  import { firstGrapheme } from '../lib/format'
  import Icon from './Icon.svelte'

  let { ws, size = 14 }: { ws: Workspace; size?: number } = $props()
</script>

{#if ws.temporary}
  <Icon name="ghost" {size} />
{:else if ws.icon}
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d={SPACE_ICONS[ws.icon]} />
  </svg>
{:else}
  {firstGrapheme(ws.name)}
{/if}
