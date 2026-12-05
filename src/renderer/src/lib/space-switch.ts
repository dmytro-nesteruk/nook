// Switching spaces, as in Arc: the sidebar's space content slides out sideways and the new one slides
// in (towards where the new space sits in the space bar), and the window background fades over the old
// one. Gradients can't be transitioned in CSS, so the old background stays as a layer under the new
// one until it has faded in.
import { cubicOut } from 'svelte/easing'
import type { TransitionConfig } from 'svelte/transition'

const SLIDE_MS = 220
const FADE_MS = 280
/** How far the space content slides (% of its width): enough to read as a move, not a full page turn. */
const SLIDE_PCT = 35

/** 1: the new space is to the right of the old one in the space bar (content comes from the right). */
let dir = 1

/** A Svelte transition that doesn't need its element. */
type Transition = (node: Element) => TransitionConfig

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Before the switch is rendered: which way it goes. */
export function switching(order: string[], from: string, to: string): void {
  dir = order.indexOf(to) >= order.indexOf(from) ? 1 : -1
}

/** The new space's content: from the side, fading in. */
export const spaceIn: Transition = () => {
  if (still()) return { duration: 0 }
  const d = dir
  return {
    duration: SLIDE_MS,
    easing: cubicOut,
    css: (t) => `transform: translateX(${(1 - t) * d * SLIDE_PCT}%); opacity: ${t}`,
  }
}

/** The old space's content: away to the other side, fading out. */
export const spaceOut: Transition = () => {
  if (still()) return { duration: 0 }
  const d = dir
  return {
    duration: SLIDE_MS,
    easing: cubicOut,
    css: (t) => `transform: translateX(${(t - 1) * d * SLIDE_PCT}%); opacity: ${t}`,
  }
}

/** The new background fades in over the old one. */
export const bgIn: Transition = () => {
  return still() ? { duration: 0 } : { duration: FADE_MS, easing: cubicOut, css: (t) => `opacity: ${t}` }
}

/** The old background stays, under the new one, until that has faded in. */
export const bgOut: Transition = () => {
  return still() ? { duration: 0 } : { duration: FADE_MS, css: () => 'z-index: -3' }
}
