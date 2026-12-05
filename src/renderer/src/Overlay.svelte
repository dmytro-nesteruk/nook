<script lang="ts">
  import type { OverlayState } from '../../shared/types'
  import FindBar from './components/FindBar.svelte'
  import Palette from './components/Palette.svelte'

  let state = $state<OverlayState>({ mode: null })
  window.nook.on('overlay', (s) => {
    state = s
  })
</script>

{#if state.mode === 'find'}
  <FindBar s={state} />
{:else if state.mode === 'palette'}
  <Palette s={state} />
{/if}
