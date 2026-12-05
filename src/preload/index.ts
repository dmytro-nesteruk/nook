// Міст між сторінками Nook (бічна панель, верхній шар, вікно налаштувань, смуга міні-вікна)
// і головним процесом. Сторінки сайтів цього preload не отримують.
import { contextBridge, ipcRenderer } from 'electron'
import { injectBrowserAction } from 'electron-chrome-extensions/browser-action'
import type { Command } from '../shared/types'

const CHANNELS = new Set(['state', 'focus-address', 'start-rename', 'overlay', 'settings', 'mini'])

contextBridge.exposeInMainWorld('nook', {
  cmd: (command: Command) => ipcRenderer.send('cmd', command),
  on: (channel: string, fn: (data: unknown) => void) => {
    if (!CHANNELS.has(channel)) return
    ipcRenderer.on(channel, (_event, data) => fn(data))
  },
})

// Кнопки розширень (<browser-action-list>) — лише в бічній панелі головного вікна.
// Решта сторінок Nook (верхній шар, налаштування, міні-вікно) їх не мають.
// (Preload перевіряється з типами Node, без DOM, тож location беремо через globalThis.)
const { pathname } = (globalThis as unknown as { location: { pathname: string } }).location
if (!/\/(overlay|settings|mini)\.html$/.test(pathname)) injectBrowserAction()
