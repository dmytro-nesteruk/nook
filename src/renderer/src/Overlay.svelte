<script lang="ts">
  import type { OverlayState } from '../../shared/types'
  import Capture from './components/Capture.svelte'
  import DropZones from './components/DropZones.svelte'
  import FindBar from './components/FindBar.svelte'
  import Palette from './components/Palette.svelte'
  import ShotCard from './components/ShotCard.svelte'
  import { setLang } from './lib/i18n.svelte'

  let state = $state<OverlayState>({ mode: null })
  window.nook.on('overlay', (s) => {
    setLang(s.lang)
    state = s
  })
</script>

{#if state.mode === 'find'}
  <FindBar s={state} />
{:else if state.mode === 'palette'}
  <Palette s={state} />
{:else if state.mode === 'drop'}
  <DropZones s={state} />
{:else if state.mode === 'capture'}
  <Capture s={state} />
{:else if state.mode === 'shot'}
  <ShotCard s={state} />
{/if}
