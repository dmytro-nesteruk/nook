// A space's colors in the interface: the window background (a plain tint or an Arc-style gradient),
// grain and glass, the swatch in the space bar, and the color wheel's coordinates.
import { type SpaceTheme, TINT_DEFAULT } from '../../../shared/types'

/** The window's dark base that the space's colors tint. */
const BASE = '#121116'

const colorsOf = (ws: SpaceTheme): string[] => (ws.colors && ws.colors.length > 1 ? ws.colors : [ws.color])

/**
 * The window background: the color mixed into the dark base; with several colors, a diagonal
 * gradient. Glass: that much of it is see-through (the system blurs the desktop under it).
 */
export function background(ws: SpaceTheme): string {
  const pct = Math.round((ws.tint ?? TINT_DEFAULT) * 100)
  const opaque = Math.round((1 - (ws.glass ?? 0)) * 100)
  const mixed = colorsOf(ws).map((c) => {
    const tinted = `color-mix(in oklab, ${c} ${pct}%, ${BASE})`
    return opaque < 100 ? `color-mix(in oklab, ${tinted} ${opaque}%, transparent)` : tinted
  })
  return mixed.length === 1 ? mixed[0] : `linear-gradient(135deg, ${mixed.join(', ')})`
}

// ---------- Film grain ----------
// A tile of random gray pixels, one per screen pixel, made once on a canvas. App.svelte lays it over
// the background in `overlay` mode with the space's grain as its opacity: each pixel gets a bit
// lighter or darker, in proportion to how bright the background is, so the specks stay fine and the
// text stays well above them.

/** The tile's size in screen pixels, and how far a pixel's gray strays from the middle (of 128). */
const GRAIN_TILE = 256
const GRAIN_SPREAD = 70

/** The grain layer's opacity at the slider's maximum: beyond it the noise drowns the color. */
export const GRAIN_STRENGTH = 0.35

let grainTile: { url: string; size: number } | null = null

/** The grain tile: its image and its CSS size (so that one tile pixel is one screen pixel). */
export function grain(): { url: string; size: number } {
  const dpr = window.devicePixelRatio || 1
  if (grainTile && grainTile.size === GRAIN_TILE / dpr) return grainTile
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = GRAIN_TILE
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(GRAIN_TILE, GRAIN_TILE)
  for (let i = 0; i < img.data.length; i += 4) {
    // The sum of two randoms: most pixels near the middle gray, few far from it, as on film.
    const v = 128 + (Math.random() + Math.random() - 1) * GRAIN_SPREAD
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  grainTile = { url: `url(${canvas.toDataURL('image/png')})`, size: GRAIN_TILE / dpr }
  return grainTile
}

/**
 * The space's swatch (space bar circle, header dot): its color, or its gradient. pct below 100: that
 * much of the color over transparency (an inactive space's circle).
 */
export function swatch(ws: SpaceTheme, pct = 100): string {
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

// ---------- Text on the accent ----------

/** A color's relative luminance (WCAG 2), 0 (black) to 1 (white). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Dark text for light accents. */
const INK_DARK = '#16151a'

/** The least contrast white text may have on the accent (WCAG asks 3:1 of large text and controls). */
const WHITE_MIN_CONTRAST = 2.9

/**
 * The text color for a button filled with the space's accent: white while it reads (violet, red,
 * pink), dark on light accents (teal, amber, sky blue…) where it wouldn't.
 */
export function inkOn(hex: string): string {
  return 1.05 / (luminance(hex) + 0.05) >= WHITE_MIN_CONTRAST ? '#fff' : INK_DARK
}
