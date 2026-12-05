// Opening/closing a folder: its rows slide in/out. Only right after a click on the folder: the same rows
// also appear and disappear on switching spaces, pinning etc., and there they should just be there.
import { cubicOut } from 'svelte/easing'
import { type TransitionConfig, slide } from 'svelte/transition'

let until = 0

/** Called when the user opens/closes a folder: the rows that change in the next moment are animated. */
export function folding(): void {
  until = performance.now() + 400
}

export function fold(node: Element): TransitionConfig {
  const animate = performance.now() < until && !matchMedia('(prefers-reduced-motion: reduce)').matches
  return animate ? slide(node, { duration: 160, easing: cubicOut }) : { duration: 0 }
}
