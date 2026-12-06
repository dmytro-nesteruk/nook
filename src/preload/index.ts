// Bridge between Nook's pages (sidebar, overlay, settings window, mini window bar)
// and the main process. Site pages don't get this preload.
import { contextBridge, ipcRenderer } from 'electron'
import { injectBrowserAction } from 'electron-chrome-extensions/browser-action'

import type { Command } from '../shared/types'

const CHANNELS = new Set([
  'state',
  'focus-address',
  'start-rename',
  'icon-picker',
  'color-picker',
  'overlay',
  'settings',
  'mini',
  'intro',
])

contextBridge.exposeInMainWorld('nook', {
  // 'win32' | 'darwin' | …: the UI differs a little (window buttons, ⌘ instead of Ctrl).
  platform: process.platform,
  cmd: (command: Command) => ipcRenderer.send('cmd', command),
  on: (channel: string, fn: (data: unknown) => void) => {
    if (!CHANNELS.has(channel)) return
    ipcRenderer.on(channel, (_event, data) => fn(data))
  },
})

// Extension buttons (<browser-action-list>) are only in the main window's sidebar.
// Nook's other pages (overlay, settings, mini window, welcome screen) don't have them.
// (The preload is type-checked with Node types and no DOM, so we get location via globalThis.)
const { pathname } = (globalThis as unknown as { location: { pathname: string } }).location
if (!/\/(overlay|settings|mini|intro)\.html$/.test(pathname)) injectBrowserAction()
