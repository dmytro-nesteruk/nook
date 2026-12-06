/// <reference lib="dom" />
// Tracking protection inside pages (privacy.ts registers it for every frame). What applies to this
// frame is decided by the main process (main/protection.ts, frameProtection): it knows the tab's page,
// the settings and the site exceptions. Sites get nothing from here but less to track them by.
import { contextBridge, ipcRenderer } from 'electron'

import type { FrameProtection } from '../shared/types'

/** FRAME_PROTECTION in shared/types.ts. Only types come from there: a sandboxed preload is one file, it can't load a shared chunk. */
const FRAME_PROTECTION = 'nook:frame-protection'

const p = ipcRenderer.sendSync(FRAME_PROTECTION) as FrameProtection | null

// Another site's frame (an ad, a counter, a like button): its scripts can't keep cookies either. The
// network side (Cookie, Set-Cookie) is in main/protection.ts.
if (p?.blockCookies) {
  contextBridge.executeInMainWorld({
    func: () => {
      const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')
      Object.defineProperty(Document.prototype, 'cookie', {
        get: function cookie() {
          return ''
        },
        set: function cookie() {},
        configurable: true,
        enumerable: cookie?.enumerable ?? true,
      })
      // The Cookie Store API: empty, and writes go nowhere.
      const store = typeof CookieStore === 'undefined' ? null : CookieStore.prototype
      if (store) {
        const none = (value: unknown) =>
          function () {
            return Promise.resolve(value)
          }
        Object.defineProperty(store, 'get', { value: none(null), writable: true, configurable: true })
        Object.defineProperty(store, 'getAll', { value: none([]), writable: true, configurable: true })
        Object.defineProperty(store, 'set', { value: none(undefined), writable: true, configurable: true })
        Object.defineProperty(store, 'delete', { value: none(undefined), writable: true, configurable: true })
      }
    },
  })
}
