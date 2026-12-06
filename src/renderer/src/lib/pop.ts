// Transitions of the things that pop up: the site panel (from its button), the screenshot mode's
// dimming and bar, the screenshot's card. Short, easing out; none with "reduce motion" in the system.
import { cubicIn, cubicOut } from 'svelte/easing'
import type { TransitionConfig } from 'svelte/transition'

/** A Svelte transition that doesn't need its element. */
type Transition = (node: Element) => TransitionConfig

export const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Grows from the corner it opens from (transform-origin in its CSS), a little drop and a fade. */
const pop =
  (duration: number, easing: (t: number) => number): Transition =>
  () =>
    still()
      ? { duration: 0 }
      : {
          duration,
          easing,
          css: (t) => `opacity: ${t}; transform: translateY(${(1 - t) * -6}px) scale(${0.94 + 0.06 * t})`,
        }

/** The site panel opens: 160 ms; closes faster. */
export const popIn = pop(160, cubicOut)
export const popOut = pop(110, cubicIn)

/** The screenshot mode's dimming fades in. */
export const dimIn: Transition = () =>
  still() ? { duration: 0 } : { duration: 180, easing: cubicOut, css: (t) => `opacity: ${t}` }

/** Rises from below and fades in: the screenshot mode's bar (centred: its translateX is kept), the card. */
export const riseIn =
  (shift = ''): Transition =>
  () =>
    still()
      ? { duration: 0 }
      : {
          duration: 220,
          easing: cubicOut,
          css: (t) => `opacity: ${t}; transform: ${shift} translateY(${(1 - t) * 14}px) scale(${0.97 + 0.03 * t})`,
        }

/**
 * How long a leaving overlay thing (the card) plays its way out before it is hidden: the overlay's
 * view disappears at once, so its last frame is played first, then the main process is told.
 */
export const leaveMs = (): number => (still() ? 0 : 150)
