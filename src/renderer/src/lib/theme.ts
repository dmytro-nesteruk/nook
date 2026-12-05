// A space's colors in the interface: the window background (a plain tint or an Arc-style gradient),
// the swatch in the space bar, and the color wheel's coordinates.
import { TINT_DEFAULT, type Workspace } from '../../../shared/types'

/** The window's dark base that the space's colors tint. */
const BASE = '#121116'

const colorsOf = (ws: Workspace): string[] => (ws.colors && ws.colors.length > 1 ? ws.colors : [ws.color])

/** The window background: the color mixed into the dark base; with several colors, a diagonal gradient. */
export function background(ws: Workspace): string {
  const pct = Math.round((ws.tint ?? TINT_DEFAULT) * 100)
  const mixed = colorsOf(ws).map((c) => `color-mix(in oklab, ${c} ${pct}%, ${BASE})`)
  return mixed.length === 1 ? mixed[0] : `linear-gradient(135deg, ${mixed.join(', ')})`
}

/**
 * The space's swatch (space bar circle, header dot): its color, or its gradient. pct below 100: that
 * much of the color over transparency (an inactive space's circle).
 */
export function swatch(ws: Workspace, pct = 100): string {
  const colors = colorsOf(ws).map((c) => (pct >= 100 ? c : `color-mix(in oklab, ${c} ${pct}%, transparent)`))
  return colors.length === 1 ? colors[0] : `linear-gradient(135deg, ${colors.join(', ')})`
}

// ---------- The color wheel ----------
// Hue goes around the wheel (0° red on the right, clockwise), saturation from the gray center (0)
// to the rim (1). The wheel's colors have one lightness, WHEEL_L: bright enough for the accent
// (frames, marks) and still readable as a tint of the dark background.

export const WHEEL_L = 0.62

export function hslToHex(h: number, s: number, l: number = WHEEL_L): string {
  const k = (n: number): number => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number): number => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  const hex = (x: number): string =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`
}

/** Hue (0..360) and saturation (0..1) of #rrggbb: where it sits on the wheel. */
export function hexToHs(hex: string): { h: number; s: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  return { h: (h * 60 + 360) % 360, s: Math.min(1, s) }
}
