import { useEffect, useState } from 'react'

const query = '(prefers-reduced-motion: reduce)'

export const reducedMotion = () => window.matchMedia(query).matches

export function useReducedMotion(): boolean {
  const [reduced, set] = useState(reducedMotion)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => set(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return reduced
}

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** The part of t that falls between a and b, as 0 to 1. */
export const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
export const easeOut = (t: number) => 1 - (1 - t) ** 4
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
/** Settles with one small overshoot, like a door that has been let go. */
export const swingOut = (t: number) => 1 - Math.exp(-5.2 * t) * Math.cos(6.4 * t) * (1 - t)

/** Runs a frame callback from 0 to 1. Returns a stop function. */
export function animate(ms: number, frame: (t: number) => void, done?: () => void): () => void {
  let id = 0
  let start = -1
  const tick = (now: number) => {
    if (start < 0) start = now
    const t = clamp((now - start) / ms)
    frame(t)
    if (t < 1) id = requestAnimationFrame(tick)
    else done?.()
  }
  id = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(id)
}
