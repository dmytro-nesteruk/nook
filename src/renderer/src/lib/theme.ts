// A space's colors in the interface: the window background (a plain tint or an Arc-style gradient),
// grain and glass, the swatch in the space bar, and the color wheel's coordinates.
import { TINT_DEFAULT, type Workspace } from '../../../shared/types'

/** The window's dark base that the space's colors tint. */
const BASE = '#121116'

const colorsOf = (ws: Workspace): string[] => (ws.colors && ws.colors.length > 1 ? ws.colors : [ws.color])

/** The noise tile's size (px). */
const GRAIN_TILE = 160

/**
 * Film grain: gray fractal noise, an SVG tile repeated over the background and laid on it in
 * `overlay` mode (GRAIN_BLEND): it lightens and darkens the background itself, in proportion to how
 * bright it is. So on the dark background the specks stay dark and the sidebar's text, even the
 * muted one, stays well above them. amount 0..1: how opaque the noise is.
 */
function grainTile(amount: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${GRAIN_TILE}" height="${GRAIN_TILE}">` +
    `<filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/>` +
    // Gray from the red channel, its contrast doubled around the middle; alpha: the amount.
    `<feColorMatrix values="2 0 0 0 -0.5  2 0 0 0 -0.5  2 0 0 0 -0.5  0 0 0 0 ${amount.toFixed(3)}"/></filter>` +
    `<rect width="100%" height="100%" filter="url(#n)"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0 / ${GRAIN_TILE}px ${GRAIN_TILE}px`
}

/** How background()'s layers blend: the grain over the colors (see grainTile); none without grain. */
export const grainBlend = (ws: Workspace): string | undefined => (ws.grain ? 'overlay, normal' : undefined)

/**
 * The window background: the color mixed into the dark base; with several colors, a diagonal
 * gradient. Glass: that much of it is see-through (the system blurs the desktop under it). Grain: a
 * layer of noise on top.
 */
export function background(ws: Workspace): string {
  const pct = Math.round((ws.tint ?? TINT_DEFAULT) * 100)
  const opaque = Math.round((1 - (ws.glass ?? 0)) * 100)
  const mixed = colorsOf(ws).map((c) => {
    const tinted = `color-mix(in oklab, ${c} ${pct}%, ${BASE})`
    return opaque < 100 ? `color-mix(in oklab, ${tinted} ${opaque}%, transparent)` : tinted
  })
  if (mixed.length === 1 && !ws.grain) return mixed[0]
  // Under the grain layer a plain color goes as a one-color gradient (a color may only be the last layer, alone).
  const fill = `linear-gradient(135deg, ${mixed.length === 1 ? `${mixed[0]}, ${mixed[0]}` : mixed.join(', ')})`
  return ws.grain ? `${grainTile(ws.grain)}, ${fill}` : fill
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
