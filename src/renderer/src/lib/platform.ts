import { backKeys, formatKeys, forwardKeys } from '../../../shared/keys'

/** macOS: the system draws the window buttons ("traffic lights"), and ⌘ is used instead of Ctrl. */
export const isMac = window.nook.platform === 'darwin'

/** A shortcut for display, written the Windows way: keys('Ctrl+W') → "Ctrl+W" or "⌘W". */
export const keys = (combo: string): string => formatKeys(combo, isMac)
export const BACK_KEYS = backKeys(isMac)
export const FORWARD_KEYS = forwardKeys(isMac)
