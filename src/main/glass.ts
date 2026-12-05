// A see-through window, as in Arc: the system blurs what is behind it (Windows 11: acrylic,
// macOS: vibrancy), and the UI's background (lib/theme.ts) is only partly opaque over it.
// Only while the active space asks for it: the blur costs the system something on every frame.
import { release } from 'node:os'

import type { BrowserWindow } from 'electron'

/** The window's dark base, the same as the UI's (lib/theme.ts). */
export const BASE_BG = '#121116'

/** Windows 11 22H2 (build 22621) brought acrylic to apps; macOS always has vibrancy. */
export const canGlass =
  process.platform === 'darwin' || (process.platform === 'win32' && Number(release().split('.')[2]) >= 22621)

const glassy = new WeakMap<BrowserWindow, boolean>()

/** Blur behind the window on or off (only when it changes). */
export function setGlass(win: BrowserWindow, on: boolean): void {
  on &&= canGlass
  if ((glassy.get(win) ?? false) === on) return
  glassy.set(win, on)
  if (process.platform === 'win32') win.setBackgroundMaterial(on ? 'acrylic' : 'none')
  else if (process.platform === 'darwin') win.setVibrancy(on ? 'under-window' : null)
  // The window's own color under the UI: transparent, or the system's blur wouldn't show. After the
  // material: turning it off resets the color (to white on Windows).
  win.setBackgroundColor(on ? '#00000000' : BASE_BG)
}
