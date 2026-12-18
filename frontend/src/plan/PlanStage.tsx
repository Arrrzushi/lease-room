import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { moveInCost } from '../engine/engine'
import { duration, rupees } from '../engine/numbers'
import type { Reading, SubjectId } from '../engine/types'
import { roomName, type Lang } from '../ui/words'
import { PlanDrawing, type RoomLook } from './PlanDrawing'
import { TALL, WIDE, type LayoutOptions } from './layout'
import { wrap } from './measure'
import type { PlanFrame } from './usePlanMotion'

export interface View {
  x: number
  y: number
  w: number
  h: number
}

/** The part of plan space an svg shows: the plan, a little paper round it, and the doormat. */
export const viewOf = (o: LayoutOptions): View => ({ x: -0.5, y: -0.62, w: o.width + 1, h: o.height + 2.05 })

export function useLayoutOptions(): LayoutOptions {
  const query = '(max-width: 719px)'
  const [narrow, set] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => set(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow ? TALL : WIDE
}

export function looksOf(frame: PlanFrame, lang: Lang): RoomLook[] {
  return frame.rooms.map((r, i) => ({
    id: r.id,
    name: roomName(r.id, lang),
    short: lang === 'hi' ? r.shortHi : r.short,
    ...frame.motion[i],
  }))
}

export function hallWords(reading: Reading, lang: Lang): { head: string; sub: string } {
  const shut = reading.rooms.filter((r) => r.verdict === 'shut').length
  const ajar = reading.rooms.filter((r) => r.verdict === 'ajar').length
  const hi = lang === 'hi'
  const head = shut
    ? hi
      ? `${shut} दरवाज़े बंद`
      : `${shut} ${shut === 1 ? 'door' : 'doors'} shut`
    : ajar
      ? hi
        ? `${ajar} अधखुले`
        : `${ajar} ${ajar === 1 ? 'door' : 'doors'} ajar`
      : hi
        ? 'सब दरवाज़े खुले'
        : 'Every door open'
  const term = reading.numbers.term
  return { head, sub: term ? (hi ? `${duration(term, true)} का समझौता` : `${duration(term)}, then renew`) : '' }
}

interface HallProps {
  reading: Reading
  frame: PlanFrame
  px: number
  compact: boolean
  lang: Lang
}

/** What stands in the hall and on the doormat. */
export function HallWords({ reading, frame, px, compact, lang }: HallProps) {
  const { hall, passage } = frame.plan
  const { head, sub } = hallWords(reading, lang)
  const size = (compact ? 17 : 30) / px
  const small = (compact ? 12 : 15) / px
  const family = '"Anek Latin Variable", "Anek Devanagari Variable", sans-serif'
  const max = (hall.w - 0.3) * px
  const lines = wrap(head, max * 0.96, `800 ${compact ? 17 : 30}px ${family}`)
  const subs = sub ? wrap(sub, max * 0.96, `500 ${compact ? 12 : 15}px ${family}`) : []
  const block = lines.length * size + subs.length * small * 1.25
  const cx = hall.x + hall.w / 2
  const top = hall.y + hall.h / 2 - block / 2
  const total = moveInCost(reading.numbers).total
  const mat = { x: passage.x + passage.w / 2 - 0.52, y: Math.max(passage.y + passage.h, frame.plan.bounds.y + frame.plan.bounds.h) + 0.22, w: 1.04, h: 0.46 }
  const right = mat.x + mat.w / 2 < frame.plan.bounds.x + frame.plan.bounds.w * 0.62
  const show = Math.min(1, Math.max(0, (frame.built - 0.8) * 5))
  return (
    <g opacity={show}>
      <text className="plan-hall" textAnchor="middle" fontSize={size}>
        {lines.map((l, i) => (
          <tspan key={i} x={cx} y={top + size * (0.8 + i)}>
            {l}
          </tspan>
        ))}
      </text>
      <text className="plan-short" textAnchor="middle" fontSize={small}>
        {subs.map((l, i) => (
          <tspan key={i} x={cx} y={top + lines.length * size + small * (0.95 + i * 1.15)}>
            {l}
          </tspan>
        ))}
      </text>
      <rect className="plan-mat" {...{ x: mat.x, y: mat.y, width: mat.w, height: mat.h }} />
      <path className="plan-arc" d={[0.17, 0.34, 0.51, 0.69, 0.86].map((f) => `M${mat.x + mat.w * f} ${mat.y + 0.07}v${mat.h - 0.14}`).join('')} />
      {total > 0 && (
        <text className="plan-mat-text" x={right ? mat.x + mat.w + 0.22 : mat.x - 0.22} y={mat.y + mat.h / 2} textAnchor={right ? 'start' : 'end'} fontSize={(compact ? 14 : 17) / px}>
          <tspan dy="0.34em">{lang === 'hi' ? `पहले दिन ${rupees(total)}` : `${rupees(total)} to get in`}</tspan>
        </text>
      )}
    </g>
  )
}

interface StageProps {
  svgRef: RefObject<SVGSVGElement | null>
  frame: PlanFrame
  reading: Reading
  options: LayoutOptions
  lang: Lang
  hidden: boolean
  onEnter: (id: SubjectId) => void
}

const STATE = { open: 'door open', ajar: 'door ajar', shut: 'door shut', missing: 'not in the agreement' } as const

export function PlanStage({ svgRef, frame, reading, options, lang, hidden, onEnter }: StageProps) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(options === TALL ? 350 : 860)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const view = viewOf(options)
  const px = width / view.w
  const compact = options === TALL
  const looks = useMemo(() => looksOf(frame, lang), [frame, lang])
  const pct = (v: number, of: number) => `${(v / of) * 100}%`

  return (
    <div ref={box} className="stage" style={{ aspectRatio: `${view.w} / ${view.h}`, visibility: hidden ? 'hidden' : undefined }}>
      <svg ref={svgRef} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} aria-hidden="true">
        <PlanDrawing plan={frame.plan} looks={looks} px={px} compact={compact} built={frame.built} hall={<HallWords reading={reading} frame={frame} px={px} compact={compact} lang={lang} />} />
      </svg>
      <ul className="stage-doors" aria-label="Rooms in this agreement">
        {frame.plan.rooms.map((r) => {
          const room = frame.rooms.find((q) => q.id === r.id)
          if (!room) return null
          return (
            <li key={r.id}>
              <button
                type="button"
                data-room={r.id}
                style={{ left: pct(r.rect.x - view.x, view.w), top: pct(r.rect.y - view.y, view.h), width: pct(r.rect.w, view.w), height: pct(r.rect.h, view.h) }}
                onClick={() => onEnter(r.id as SubjectId)}
                aria-label={`${roomName(room.id, 'en')}, ${STATE[room.verdict]}. ${room.short}`}
              />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
