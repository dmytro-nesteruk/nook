/**
 * A keyboard shortcut as shown to the user. Shortcuts are written the Windows way ("Ctrl+Shift+T");
 * on macOS Ctrl becomes ⌘ (the menu uses CmdOrCtrl), Alt ⌥, Shift ⇧, and they are written together
 * in the Mac order: "⇧⌘T". "Control" is the real Control key on both systems (Control+Tab → ⌃Tab).
 */
export function formatKeys(combo: string, mac: boolean): string {
  if (!mac) return combo.replace(/\bControl\b/g, 'Ctrl')
  const parts = combo.split('+')
  const key = parts.pop() ?? ''
  const symbols: [string, string][] = [
    ['Control', '⌃'],
    ['Alt', '⌥'],
    ['Shift', '⇧'],
    ['Ctrl', '⌘'],
  ]
  return symbols.map(([name, sym]) => (parts.includes(name) ? sym : '')).join('') + key
}

/** Back / forward: Alt+← / Alt+→ on Windows, ⌘[ / ⌘] on macOS (as in Safari and Chrome). */
export const backKeys = (mac: boolean): string => formatKeys(mac ? 'Ctrl+[' : 'Alt+←', mac)
export const forwardKeys = (mac: boolean): string => formatKeys(mac ? 'Ctrl+]' : 'Alt+→', mac)
