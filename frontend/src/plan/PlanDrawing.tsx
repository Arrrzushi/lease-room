import { memo, useId, useMemo, type ReactNode } from 'react'
import type { SubjectId, Verdict } from '../engine/types'
import { FURNITURE } from './furniture'
import { walls, type Doorway, type Plan, type PlanRoom } from './layout'
import { measure, wrap } from './measure'

export interface RoomLook {
  id: SubjectId
  name: string
  short: string
  verdict: Verdict
  /** The verdict this room is changing from, while it changes. */
  was: Verdict
  /** How far the new floor colour has spread from the lamp, 0 to 1. */
  spread: number
  /** Door angle in degrees. 0 is shut, 90 wide open. */
  swing: number
  /** Furniture and label, 0 to 1. */
  settled: number
}

const OUTER = 0.19
const INNER = 0.115

export const SWING: Record<Verdict, number> = { open: 88, ajar: 26, shut: 0, missing: 0 }

const fillOf = (v: Verdict) => `var(--floor-${v})`

/** Points along and into a room, seen from its doorway. */
function doorFrame(d: Doorway) {
  const along: [number, number] = d.side === 'top' || d.side === 'bottom' ? [1, 0] : [0, 1]
  const into: [number, number] = d.side === 'top' ? [0, -1] : d.side === 'bottom' ? [0, 1] : d.side === 'left' ? [-1, 0] : [1, 0]
  const origin: [number, number] = along[0] ? [d.at, d.line] : [d.line, d.at]
  return (a: number, i: number): [number, number] => [origin[0] + along[0] * a + into[0] * i, origin[1] + along[1] * a + into[1] * i]
}

const path = (points: [number, number][]) => `M${points.map((p) => `${p[0].toFixed(3)} ${p[1].toFixed(3)}`).join('L')}Z`

function Door({ door, swing, verdict }: { door: Doorway; swing: number; verdict: Verdict }) {
  const at = doorFrame(door)
  const w = door.width
  if (verdict === 'missing') {
    const [a, b] = [at(0.06, 0), at(w - 0.06, 0)]
    return <path className="plan-dash" d={`M${a}L${b}`} />
  }
  const place = (along: number, into: number) => (door.hingeAtStart ? at(along, into) : at(w - along, into))
  const t = (swing * Math.PI) / 180
  const thick = 0.1
  // The leaf turns about the hinge. Shut, it fills the opening.
  const [cos, sin] = [Math.cos(t), Math.sin(t)]
  const leaf = ([a, i]: [number, number]): [number, number] => place(a * cos - i * sin, a * sin + i * cos)
  const corners: [number, number][] = [
    [0, -thick / 2],
    [w, -thick / 2],
    [w, thick / 2],
    [0, thick / 2],
  ]
  const tip = leaf([w, 0])
  const end = place(w, 0)
  const sweep = (door.hingeAtStart ? 1 : 0) ^ (door.side === 'top' || door.side === 'right' ? 1 : 0)
  return (
    <g>
      {swing > 4 && <path className="plan-arc" d={`M${tip[0]} ${tip[1]}A${w} ${w} 0 0 ${sweep ? 1 : 0} ${end[0]} ${end[1]}`} />}
      <path className="plan-leaf" d={path(corners.map(leaf))} />
    </g>
  )
}

/** Light falling from an open door, right across the hall floor. Where two beams cross, the floor is brighter. */
function Light({ door, swing, verdict, strength, reach }: { door: Doorway; swing: number; verdict: Verdict; strength: number; reach: number }) {
  if (verdict === 'missing' || swing < 4 || strength <= 0) return null
  const at = doorFrame(door)
  const w = door.width
  const free = w * (1 - Math.cos((Math.min(swing, 90) * Math.PI) / 180))
  const from = door.hingeAtStart ? w - free : 0
  const to = door.hingeAtStart ? w : free
  const far = reach * strength
  const flare = far * 0.2
  return <path d={path([at(from, 0), at(to, 0), at(to + flare, -far), at(from - flare, -far)])} fill={`var(--light-${verdict})`} />
}

/** Floorboards or tiles, so rooms feel like different places. */
const FLOOR: Record<SubjectId, 'boards' | 'tiles' | 'plain'> = {
  deposit: 'plain',
  rent: 'boards',
  lockin: 'boards',
  notice: 'plain',
  repairs: 'tiles',
  house: 'plain',
  entry: 'plain',
  bills: 'tiles',
  handover: 'boards',
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

const FAMILY = '"Anek Latin Variable", "Anek Devanagari Variable", sans-serif'
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** The square a door sweeps as it opens. */
function sweepOf({ side, at, width: w, line }: Doorway): Box {
  if (side === 'top') return { x: at, y: line - w, w, h: w }
  if (side === 'bottom') return { x: at, y: line, w, h: w }
  if (side === 'left') return { x: line - w, y: at, w, h: w }
  return { x: line, y: at, w, h: w }
}

interface Settled {
  size: number
  small: number
  name: string[]
  short: string[]
  x: number
  y: number
  piece: { x: number; y: number; scale: number } | null
}

/** Finds a place for the label and the furniture that keeps clear of the door. Larger rooms get larger names. */
function settle(look: RoomLook, { rect, door }: PlanRoom, px: number, compact: boolean): Settled {
  const pad = compact ? 0.2 : 0.28
  const grow = Math.min(1.5, Math.max(1, Math.sqrt((rect.w * rect.h) / (compact ? 8.6 : 8.2))))
  const size = Math.round((compact ? 16 : 21) * grow)
  const small = (compact ? 12.5 : 15) * (compact ? 1 : Math.min(1.14, grow))
  const sweep = look.verdict === 'missing' ? { x: -9, y: -9, w: 0, h: 0 } : sweepOf(door)
  const lay = (x: number, y: number, w: number) => {
    const name = wrap(look.name, w * px, `700 ${size}px ${FAMILY}`)
    const short = wrap(look.short, w * px, `500 ${small}px ${FAMILY}`)
    const h = (name.length * size * 1.04 + short.length * small * 1.2 + 3) / px
    const wide = Math.max(...name.map((s) => measure(s, `700 ${size}px ${FAMILY}`)), ...short.map((s) => measure(s, `500 ${small}px ${FAMILY}`))) / px
    return { name, short, box: { x, y, w: wide, h } }
  }
  const full = rect.w - pad * 1.7
  const left = rect.x + pad
  const top = rect.y + pad
  const tries = [lay(left, top, full)]
  if (hits(tries[0].box, sweep)) {
    const beside = sweep.x + sweep.w + 0.14
    if (door.side === 'bottom' || door.side === 'right') tries.push(lay(beside, top, rect.x + rect.w - beside - pad * 0.7))
    if (door.side === 'left' || door.side === 'bottom') tries.push(lay(left, top, sweep.x - left - 0.1))
    tries.push(lay(left, sweep.y + sweep.h + 0.1, full))
  }
  const inside = (b: Box) => b.x + b.w <= rect.x + rect.w - 0.08 && b.y + b.h <= rect.y + rect.h - 0.06
  const clear = tries.filter((l) => !hits(l.box, sweep) && inside(l.box))
  const label = clear.sort((a, b) => a.short.length - b.short.length)[0] ?? tries[0]

  const piece = FURNITURE[look.id]
  let best: Settled['piece'] = null
  for (let scale = compact ? 1 : 1.5; scale > 0.42 && !best; scale -= 0.04) {
    if (piece.w * scale > rect.w * 0.66) continue
    const w = piece.w * scale
    const h = piece.h * scale
    const low = rect.y + rect.h - pad - h
    const xs = [rect.x + rect.w - pad - w, rect.x + pad]
    // Stand it away from the door, and opposite the label when the label had to move.
    if (door.side === 'left' || label.box.x > left + 0.01) xs.reverse()
    const ys = door.side === 'left' || door.side === 'right' ? [low, sweep.y - h - 0.12] : [low]
    for (const y of ys)
      for (const x of xs) {
        const box = { x: x - 0.06, y: y - 0.1, w: w + 0.12, h: h + 0.1 }
        if (!best && y > rect.y + pad * 0.6 && y <= low + 0.01 && !hits(box, sweep) && !hits(box, label.box)) best = { x, y, scale }
      }
  }
  return { size: size / px, small: small / px, name: label.name, short: label.short, x: label.box.x, y: label.box.y, piece: best }
}

interface RoomProps {
  room: PlanRoom
  look: RoomLook
  px: number
  compact: boolean
  uid: string
}

function Room({ room, look, px, compact, uid }: RoomProps) {
  const { rect } = room
  const clip = `${uid}-${room.id}`
  const missing = look.verdict === 'missing'
  const lamp = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
  const reach = Math.hypot(rect.w, rect.h) / 2
  const at = useMemo(() => settle(look, room, px, compact), [look.id, look.name, look.short, look.verdict, room, px, compact]) // eslint-disable-line react-hooks/exhaustive-deps
  const { size, small } = at
  const piece = FURNITURE[look.id]

  const grid: ReactNode = useMemo(() => {
    const kind = FLOOR[look.id]
    if (kind === 'plain') return null
    const gap = kind === 'tiles' ? 0.42 : 0.34
    let d = ''
    for (let y = rect.y + gap; y < rect.y + rect.h; y += gap) d += `M${rect.x} ${y.toFixed(3)}h${rect.w}`
    if (kind === 'tiles') for (let x = rect.x + gap; x < rect.x + rect.w; x += gap) d += `M${x.toFixed(3)} ${rect.y}v${rect.h}`
    return <path className="plan-floorlines" d={d} />
  }, [look.id, rect.x, rect.y, rect.w, rect.h])

  return (
    <g>
      <clipPath id={clip}>
        <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {look.spread < 1 && look.was !== 'missing' && <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={fillOf(look.was)} />}
        {!missing && <circle cx={lamp.x} cy={lamp.y} r={reach * look.spread} fill={fillOf(look.verdict)} />}
        {look.verdict === 'open' && <circle cx={lamp.x} cy={lamp.y} r={Math.min(rect.w, rect.h) * 0.46 * look.settled} fill="var(--pool)" />}
        {!missing && <g opacity={look.settled}>{grid}</g>}
      </g>
      <g opacity={look.settled}>
        {at.piece && (
          <g className={missing ? 'plan-furniture plan-ghost' : 'plan-furniture'} transform={`translate(${at.piece.x.toFixed(3)} ${at.piece.y.toFixed(3)}) scale(${at.piece.scale.toFixed(3)})`}>
            {piece.draw}
          </g>
        )}
        <text className="plan-name" fontSize={size}>
          {at.name.map((s, i) => (
            <tspan key={i} x={at.x} y={at.y + size * (0.8 + i * 1.04)}>
              {s}
            </tspan>
          ))}
        </text>
        <text className="plan-short" fontSize={small}>
          {at.short.map((s, i) => (
            <tspan key={i} x={at.x} y={at.y + size * at.name.length * 1.04 + small * (0.9 + i * 1.18)}>
              {s}
            </tspan>
          ))}
        </text>
      </g>
    </g>
  )
}

export interface DrawingProps {
  plan: Plan
  looks: RoomLook[]
  /** Pixels per plan unit, for label sizes. */
  px: number
  compact: boolean
  /** How much of the walls is up, 0 to 1. */
  built: number
  hall?: ReactNode
}

/** The plan itself, in plan units. Put it inside an svg whose transform does the zooming. */
export const PlanDrawing = memo(function PlanDrawing({ plan, looks, px, compact, built, hall }: DrawingProps) {
  const uid = useId().replace(/[^\w-]/g, '')
  const missing = useMemo(() => new Set(looks.filter((l) => l.verdict === 'missing' || (l.was === 'missing' && l.spread < 0.5)).map((l) => l.id as string)), [looks])
  const list = useMemo(() => walls(plan, missing), [plan, missing])
  const byId = new Map(looks.map((l) => [l.id as string, l]))
  const front = { x: plan.passage.x + plan.passage.w / 2, y: plan.passage.y + plan.passage.h }
  const far = Math.hypot(plan.bounds.w, plan.bounds.h)
  const { hall: h, passage: p } = plan

  return (
    <g>
      <clipPath id={`${uid}-hall`}>
        <path d={`M${h.x} ${h.y}h${h.w}v${h.h}h${-h.w}ZM${p.x} ${p.y}h${p.w}v${p.h}h${-p.w}Z`} />
      </clipPath>
      <g clipPath={`url(#${uid}-hall)`}>
        <rect x={h.x} y={h.y} width={h.w} height={h.h + p.h} fill="var(--paper)" />
        {plan.rooms.map((r) => {
          const look = byId.get(r.id)
          return look && <Light key={r.id} door={r.door} swing={look.swing} verdict={look.verdict} strength={look.spread} reach={r.door.side === 'top' ? h.h + p.h : r.door.side === 'bottom' ? h.h : h.w} />
        })}
      </g>
      {hall}
      {plan.rooms.map((r) => {
        const look = byId.get(r.id)
        return look && <Room key={r.id} room={r} look={look} px={px} compact={compact} uid={uid} />
      })}
      {/* Walls go up from the front door outwards. */}
      <g className="plan-walls">
        {list.map((w, i) => {
          const d1 = Math.hypot(w.x1 - front.x, w.y1 - front.y)
          const d2 = Math.hypot(w.x2 - front.x, w.y2 - front.y)
          const start = (Math.min(d1, d2) / far) * 0.62
          const t = Math.min(1, Math.max(0, (built - start) / 0.38))
          if (t <= 0) return null
          const flip = d2 < d1
          const thick = w.outer ? OUTER : INNER
          const [ax, ay, bx, by] = flip ? [w.x2, w.y2, w.x1, w.y1] : [w.x1, w.y1, w.x2, w.y2]
          const ex = ax + (bx - ax) * t
          const ey = ay + (by - ay) * t
          if (w.dashed) return <path key={i} className="plan-dash" d={`M${ax} ${ay}L${ex} ${ey}`} />
          const horizontal = w.y1 === w.y2
          const [g1, g2] = flip ? [w.join2, w.join1] : [w.join1, w.join2]
          const a = (g1 ? thick / 2 : 0) * (flip ? 1 : -1)
          const b = (g2 && t === 1 ? thick / 2 : 0) * (flip ? -1 : 1)
          return <path key={i} strokeWidth={thick} d={horizontal ? `M${ax + a} ${ay}L${ex + b} ${ey}` : `M${ax} ${ay + a}L${ex} ${ey + b}`} />
        })}
      </g>
      {plan.rooms.map((r) => {
        const look = byId.get(r.id)
        return look && built > 0.9 && <Door key={r.id} door={r.door} swing={look.swing} verdict={look.verdict} />
      })}
    </g>
  )
})
