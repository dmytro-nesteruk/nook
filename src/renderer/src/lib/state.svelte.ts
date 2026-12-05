// Реактивний стан інтерфейсу. Джерело правди — головний процес; тут лише його копія
// і кілька суто інтерфейсних прапорців.
import type { AddressMode, Command, UiState } from '../../../shared/types'
import { setLang } from './i18n.svelte'

export const app = $state({
  s: null as UiState | null,
  /** id вкладки, яку зараз перетягують */
  dragging: null as string | null,
  /** запит сфокусувати адресний рядок (Ctrl+T / Ctrl+L) */
  focusRequest: null as AddressMode | null,
  /** запит почати перейменування простору */
  renameRequest: null as string | null,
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

export const cmd = (command: Command): void => window.nook.cmd(command)
