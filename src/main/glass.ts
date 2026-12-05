// A see-through window, as in Arc: the system blurs what is behind it (Windows 11: acrylic or Mica,
// macOS: vibrancy), and the UI's background (lib/theme.ts) is only partly opaque over it.
// Only while the active space asks for it: the blur costs the system something on every frame.
import { release } from 'node:os'

import type { BrowserWindow } from 'electron'

/** The window's dark base, the same as the UI's (lib/theme.ts). */
export const BASE_BG = '#121116'

/** Windows 11 22H2 (build 22621) brought acrylic and Mica to apps; macOS always has vibrancy. */
export const canGlass =
  process.platform === 'darwin' || (process.platform === 'win32' && Number(release().split('.')[2]) >= 22621)

/** Mica is Windows-only. */
export const canMica = canGlass && process.platform === 'win32'

/**
 * What the system puts behind the window: acrylic blurs the windows behind it, Mica only tints with
 * the wallpaper (calmer, and cheaper). On macOS both are vibrancy.
 */
export type Glass = 'acrylic' | 'mica' | null

const current = new WeakMap<BrowserWindow, Glass>()

/** Sets the system's blur behind the window (only when it changes). */
export function setGlass(win: BrowserWindow, glass: Glass): void {
  if (!canGlass) glass = null
  if (!canMica && glass === 'mica') glass = 'acrylic'
  if ((current.get(win) ?? null) === glass) return
  current.set(win, glass)
  if (process.platform === 'win32') win.setBackgroundMaterial(glass ?? 'none')
  else if (process.platform === 'darwin') win.setVibrancy(glass ? 'under-window' : null)
  // The window's own color under the UI: transparent, or the system's blur wouldn't show. After the
  // material: turning it off resets the color (to white on Windows).
  win.setBackgroundColor(glass ? '#00000000' : BASE_BG)
}
