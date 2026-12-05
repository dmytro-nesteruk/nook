// Reactive UI state. The source of truth is the main process; here is only its copy
// and a few purely UI flags.
import type { AddressMode, Command, UiState } from '../../../shared/types'
import { setLang } from './i18n.svelte'

export const app = $state({
  s: null as UiState | null,
  /** id of the tab currently being dragged */
  dragging: null as string | null,
  /** request to focus the address bar (Ctrl+T / Ctrl+L) */
  focusRequest: null as AddressMode | null,
  /** request to start renaming a space */
  renameRequest: null as string | null,
  /** the space whose icon picker is open (under the space's header) */
  iconPicker: null as string | null,
  /** the space whose color picker is open (under the space's header) */
  colorPicker: null as string | null,
  /** the sidebar width while its edge is dragged (until the main process confirms it) */
  sidebarWidth: null as number | null,
})

window.nook.on('state', (s) => {
  setLang(s.lang)
  app.s = s
})
window.nook.on('focus-address', (mode) => {
  app.focusRequest = mode
})
window.nook.on('start-rename', (id) => {
  app.renameRequest = id
})
// One picker at a time under the header.
window.nook.on('icon-picker', (id) => {
  app.colorPicker = null
  app.iconPicker = id
})
window.nook.on('color-picker', (id) => {
  app.iconPicker = null
  app.colorPicker = id
})

export const cmd = (command: Command): void => window.nook.cmd(command)
