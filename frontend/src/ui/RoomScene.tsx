import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Clause, Reading, SubjectId } from '../engine/types'
import { animate, clamp, easeInOut, mix, reducedMotion, span } from '../lib/motion'
import { PlanDrawing } from '../plan/PlanDrawing'
import { HallWords, looksOf, viewOf } from '../plan/PlanStage'
import { TALL, type LayoutOptions } from '../plan/layout'
import type { PlanFrame } from '../plan/usePlanMotion'
import { RoomView } from './RoomView'
import type { Lang } from './words'

interface Props {
  id: SubjectId
  /** Where the plan sits on the page, so the walk starts from exactly there. */
  from: DOMRect
  frame: PlanFrame
  planReading: Reading
  options: LayoutOptions
  lang: Lang
  clauses: Clause[]
  originals: Clause[]
  reading: Reading
  original: Reading
  changed: boolean
  onLang: (l: Lang) => void
  onFix: (id: SubjectId) => void
  onBuild: (id: SubjectId) => void
  onUndo: (id: SubjectId) => void
  onEdit: (clause: string, text: string) => void
  onGo: (id: SubjectId) => void
  onLeft: () => void
}

const WALK_IN = 1050
const WALK_OUT = 780

/** Walks from the plan through a door into a room, and back. One number, p, drives everything. */
export function RoomScene(props: Props) {
  const { id, from, frame, options, lang, onLeft } = props
  const [p, setP] = useState(0)
  const now = useRef(0)
  const stop = useRef<() => void>(() => undefined)
  const leaving = useRef(false)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  // The room walked into first stays the one the camera returns through, unless you move to another.
  const target = frame.plan.rooms.find((r) => r.id === id) ?? frame.plan.rooms[0]
  const room = target.rect

  useLayoutEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  const go = useCallback((to: 0 | 1, done?: () => void) => {
    stop.current()
    const start = now.current
    const ms = (to ? WALK_IN : WALK_OUT) * Math.abs(to - start)
    if (reducedMotion() || ms < 20) {
      now.current = to
      stop.current = animate(reducedMotion() ? 1 : 20, () => setP(to), done)
      return
    }
    stop.current = animate(
      ms,
      (t) => {
        now.current = mix(start, to, t)
        setP(now.current)
      },
      done,
    )
  }, [])

  useEffect(() => {
    go(1)
    document.documentElement.classList.add('inside')
    return () => {
      stop.current()
      document.documentElement.classList.remove('inside')
    }
  }, [go])

  const leave = useCallback(() => {
    if (leaving.current) {
      leaving.current = false
      go(1)
      return
    }
    leaving.current = true
    go(0, () => flushSync(onLeft))
  }, [go, onLeft])

  // Walking in adds a step to the browser's history, so Back walks out of the room instead of leaving the page.
  useEffect(() => {
    window.addEventListener('popstate', leave)
    return () => window.removeEventListener('popstate', leave)
  }, [leave])
  const back = useCallback(() => {
    if ((window.history.state as { room?: boolean } | null)?.room) window.history.back()
    else leave()
  }, [leave])

  const view = viewOf(options)
  const px = from.width / view.w
  const compact = options === TALL

  /* Camera. The scale grows geometrically so the walk feels even, and the point of focus passes through the door. */
  const z = easeInOut(clamp(p / 0.86))
  const s0 = px
  const s1 = Math.max(size.w / room.w, size.h / room.h) * 1.04
  const scale = s0 * (s1 / s0) ** z
  const u = s1 === s0 ? z : (1 - s0 / scale) / (1 - s0 / s1)
  const start = { x: view.x + (size.w / 2 - from.left) / px, y: view.y + (size.h / 2 - from.top) / px }
  const d = target.door
  const across = d.side === 'top' || d.side === 'bottom'
  const door = across ? { x: d.at + d.width / 2, y: d.line } : { x: d.line, y: d.at + d.width / 2 }
  const end = { x: room.x + room.w / 2, y: room.y + room.h / 2 }
  const bend = { x: mix((start.x + end.x) / 2, door.x, 0.75), y: mix((start.y + end.y) / 2, door.y, 0.75) }
  const focus = {
    x: (1 - u) ** 2 * start.x + 2 * u * (1 - u) * bend.x + u * u * end.x,
    y: (1 - u) ** 2 * start.y + 2 * u * (1 - u) * bend.y + u * u * end.y,
  }
  const tx = size.w / 2 - focus.x * scale
  const ty = size.h / 2 - focus.y * scale

  /* The room as it stands on screen now. The reading view is pinned to it, so the words are in the room from the start. */
  const on = { x: room.x * scale + tx, y: room.y * scale + ty, w: room.w * scale, h: room.h * scale }
  const inner = Math.min(on.w / size.w, on.h / size.h, 1)
  const cx = mix(on.x + on.w / 2, size.w / 2, span(p, 0.5, 0.9))
  const cy = mix(on.y + on.h / 2, size.h / 2, span(p, 0.5, 0.9))

  const swing = span(p, 0.06, 0.46)
  // The plan's own label and furniture leave before the reading arrives, so the two never overlap.
  const cleared = span(p, 0.4, 0.58)
  const looks = useMemo(() => {
    const all = looksOf(frame, lang)
    if (swing === 0 && cleared === 0) return all
    return all.map((l) => (l.id === id ? { ...l, settled: 1 - cleared, swing: l.verdict === 'missing' ? 0 : mix(l.swing, 94, easeInOut(swing)) } : l))
  }, [frame, lang, id, swing, cleared])
  const hall = useMemo(() => <HallWords reading={props.planReading} frame={frame} px={px} compact={compact} lang={lang} />, [props.planReading, frame, px, compact, lang])

  return (
    <div className="scene" data-settled={p >= 1}>
      <div className="scene-paper" style={{ opacity: span(p, 0, 0.3) }} />
      <svg className="scene-plan" width={size.w} height={size.h} aria-hidden="true" style={{ visibility: p >= 1 ? 'hidden' : undefined }}>
        <g transform={`matrix(${scale} 0 0 ${scale} ${tx} ${ty})`}>
          <PlanDrawing plan={frame.plan} looks={looks} px={px} compact={compact} built={1} hall={hall} />
        </g>
      </svg>
      <RoomView {...props} floor={span(p, 0.54, 0.66)} inside={span(p, 0.64, 0.82)} walls={span(p, 0.74, 1)} transform={p >= 1 ? undefined : `translate(${cx - size.w / 2}px, ${cy - size.h / 2}px) scale(${inner})`} arrived={p >= 1} onLeave={back} />
    </div>
  )
}
