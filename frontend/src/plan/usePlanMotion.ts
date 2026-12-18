import { useEffect, useMemo, useRef, useState } from 'react'
import type { Room, Verdict } from '../engine/types'
import { animate, easeInOut, easeOut, reducedMotion, span, swingOut } from '../lib/motion'
import { arrange, between, solve, type LayoutOptions, type Order, type Plan } from './layout'
import { SWING } from './PlanDrawing'

interface Motion {
  verdict: Verdict
  was: Verdict
  spread: number
  swing: number
  settled: number
}

export interface PlanFrame {
  plan: Plan
  rooms: Room[]
  motion: Motion[]
  built: number
  moving: boolean
}

const weightsOf = (rooms: Room[]) => Object.fromEntries(rooms.map((r) => [r.id, r.weight]))
const still = (rooms: Room[]): Motion[] => rooms.map((r) => ({ verdict: r.verdict, was: r.verdict, spread: 1, swing: SWING[r.verdict], settled: 1 }))

/**
 * Keeps the drawn plan in step with the reading. A new agreement is built from the front door outwards.
 * An edit slides the walls and moves only the doors and lights that changed. While paused the old plan stays up.
 */
export function usePlanMotion(rooms: Room[], options: LayoutOptions, agreement: string, paused: boolean, ready: boolean): PlanFrame {
  const key = `${agreement}/${options.width}`
  const first = useMemo(() => {
    const weights = weightsOf(rooms)
    const order = arrange(weights, options)
    return { order, plan: solve(order, weights, options) }
    // Only the opening frame comes from here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [frame, setFrame] = useState<PlanFrame>(() => ({
    plan: first.plan,
    rooms,
    motion: still(rooms).map((m) => ({ ...m, spread: 0, swing: 0, settled: 0 })),
    built: 0,
    moving: true,
  }))
  const latest = useRef(frame)
  const order = useRef<Order>(first.order)
  const shown = useRef('')

  useEffect(() => {
    if (paused || !ready) return
    const show = (f: PlanFrame) => {
      latest.current = f
      setFrame(f)
    }
    const weights = weightsOf(rooms)
    const fresh = shown.current !== key
    if (fresh) order.current = arrange(weights, options)
    const to = solve(order.current, weights, options)
    const settledFrame: PlanFrame = { plan: to, rooms, motion: still(rooms), built: 1, moving: false }
    const sameAgreement = shown.current.startsWith(`${agreement}/`)
    shown.current = key

    if (reducedMotion() || (fresh && sameAgreement)) {
      const id = requestAnimationFrame(() => show(settledFrame))
      return () => cancelAnimationFrame(id)
    }

    if (fresh) {
      // Lights come on in the order you would meet the rooms walking in.
      const front = { x: to.passage.x, y: to.passage.y + to.passage.h }
      const near = rooms
        .map((r) => {
          const d = to.rooms.find((q) => q.id === r.id)?.door
          return { id: r.id, d: d ? Math.hypot((d.side === 'top' || d.side === 'bottom' ? d.at : d.line) - front.x, (d.side === 'top' || d.side === 'bottom' ? d.line : d.at) - front.y) : 0 }
        })
        .sort((a, b) => a.d - b.d)
        .map((r) => r.id)
      return animate(1750, (t) => {
        show({
          plan: to,
          rooms,
          built: easeOut(span(t, 0, 0.5)),
          moving: t < 1,
          motion: rooms.map((r) => {
            const start = 0.36 + near.indexOf(r.id) * 0.042
            return {
              verdict: r.verdict,
              was: 'missing',
              spread: easeOut(span(t, start, start + 0.24)),
              swing: SWING[r.verdict] * swingOut(span(t, start + 0.03, start + 0.3)),
              settled: easeOut(span(t, start + 0.06, start + 0.24)),
            }
          }),
        })
      })
    }

    const from = latest.current
    return animate(1150, (t) => {
      show({
        plan: between(from.plan, to, easeInOut(span(t, 0, 0.72))),
        rooms,
        built: 1,
        moving: t < 1,
        motion: rooms.map((r, i) => {
          const m = from.motion[i]
          const changed = m.verdict !== r.verdict
          return {
            verdict: r.verdict,
            was: changed ? m.verdict : r.verdict,
            spread: changed ? easeOut(span(t, 0.25, 0.8)) : 1,
            swing: m.swing + (SWING[r.verdict] - m.swing) * (changed ? swingOut(span(t, 0.3, 1)) : easeOut(t)),
            settled: 1,
          }
        }),
      })
    })
  }, [rooms, options, agreement, key, paused, ready])

  return frame
}
