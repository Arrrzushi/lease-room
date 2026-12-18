import { useState } from 'react'
import { leaveCost, moveInCost, rules } from '../engine/engine'
import { duration, rupees } from '../engine/numbers'
import type { CostLine } from '../engine/types'
import type { Lang } from './words'

const names = rules.costs as Record<string, { en: string; hi: string }>

function Lines({ lines, lang }: { lines: CostLine[]; lang: Lang }) {
  return (
    <dl className="bill">
      {lines.map((l) => (
        <div key={l.id}>
          <dt lang={lang}>{names[l.id][lang]}</dt>
          <dd>{rupees(l.amount)}</dd>
        </div>
      ))}
    </dl>
  )
}

interface Props {
  now: Record<string, number>
  /** The agreement as it came, when it has been edited since. */
  before: Record<string, number> | null
  lang: Lang
}

/** The money: what the front door costs, and what each month's door costs on the way out. */
export function Costs({ now, before, lang }: Props) {
  const months = Math.round(Math.min(Math.max(now.term ?? 11, 2), 36))
  const [picked, setMonth] = useState(4)
  const [notice, setNotice] = useState(true)
  const month = Math.min(picked, months)
  const inCost = moveInCost(now)
  const inBefore = before ? moveInCost(before).total : null
  const out = leaveCost(now, month, notice)
  const outBefore = before ? leaveCost(before, month, notice).total : null
  const lockin = now.lockin ?? 0
  const at = ((month - 0.5) / months) * 100

  if (!now.rent) {
    return (
      <section className="costs" aria-labelledby="costs-title">
        <h2 id="costs-title">What it costs</h2>
        <p className="lead">Room could not find a monthly rent in this agreement, so it will not guess at the totals. Open the Rent room and write the amount in to see them.</p>
      </section>
    )
  }

  return (
    <section className="costs" aria-labelledby="costs-title">
      <div className="costs-in">
        <h2 id="costs-title">
          <span className="sum">{rupees(inCost.total)}</span> to get in
        </h2>
        {inBefore !== null && inBefore !== inCost.total && <p className="was">It was {rupees(inBefore)} before your changes.</p>}
        <Lines lines={inCost.lines} lang={lang} />
        <p className="small">Only what the agreement mentions. Brokerage, stamp duty and movers may come on top if they are not in this list.</p>
      </div>

      <div className="costs-out">
        <h2>
          <span className="sum">{rupees(out.total)}</span> to leave after {duration(month)}
        </h2>
        {outBefore !== null && outBefore !== out.total && <p className="was">It was {rupees(outBefore)} before your changes.</p>}

        <div className="corridor" data-step={months > 36 ? 12 : months > 14 ? 6 : 1}>
          <ol aria-hidden="true">
            {Array.from({ length: months }, (_, i) => i + 1).map((m) => {
              const locked = m < lockin
              return (
                <li key={m} data-locked={locked} data-here={m === month}>
                  <svg viewBox="0 0 40 30" preserveAspectRatio="xMidYMin meet">
                    {locked ? <rect x="7" y="0.75" width="26" height="5" /> : <path d="M7 3V27M7 27A24 24 0 0 0 33 3" />}
                  </svg>
                  <span>{m}</span>
                </li>
              )
            })}
          </ol>
          <div className="walker" style={{ left: `${at}%` }} aria-hidden="true">
            {/* Someone carrying a suitcase, seen from above like the rest of the plan. */}
            <svg viewBox="0 0 76 48">
              <path d="M28 24H50" />
              <rect x="2" y="9" width="27" height="30" rx="2" />
              <path d="M9.5 9V39M21.5 9V39" />
              <rect x="45" y="4" width="19" height="40" rx="9.5" />
              <circle className="walker-head" cx="56" cy="24" r="9" />
            </svg>
          </div>
          <input type="range" min={1} max={months} step={1} value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Month you leave" aria-valuetext={`After ${duration(month)}, ${rupees(out.total)}`} />
        </div>
        <p className="small corridor-note">
          {lockin > 1 ? `Slide to the month you leave. Doors stay shut until the lock-in ends at ${duration(lockin)}.` : 'Slide to the month you leave.'}
        </p>

        <div className="costs-split">
          <div>
            {out.lines.length > 0 ? <Lines lines={out.lines} lang={lang} /> : <p className="bill-none">Nothing extra, as long as you keep to the agreement.</p>}
            {out.assumed && <p className="small">The agreement has a lock-in but does not say what leaving early costs. This assumes you pay the rest of it.</p>}
          </div>
          <div className="back">
            <p>
              <span className="back-sum">{rupees(out.depositBack)}</span> of your {now.deposit ? rupees(now.deposit) : ''} deposit comes back
            </p>
            <label className="check">
              <input type="checkbox" checked={notice} onChange={(e) => setNotice(e.target.checked)} />
              <span>I give the full notice{now.noticeTenant ? `, ${duration(now.noticeTenant)}` : ''}</span>
            </label>
          </div>
        </div>
      </div>
    </section>
  )
}
