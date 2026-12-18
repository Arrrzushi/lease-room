import type { Verdict } from '../engine/types'

/** A doorway in plan: wall, leaf and swing. The same drawing the plan uses, at icon size. */
export function DoorIcon({ verdict, size = 28 }: { verdict: Verdict; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="icon">
      {verdict === 'missing' ? (
        <path d="M2 15H26" strokeWidth="2" strokeDasharray="4 3" />
      ) : (
        <g transform={`translate(0 ${{ shut: -7, ajar: -4, open: 0 }[verdict]})`}>
          <path d="M1 22H6M22 22H27" strokeWidth="5" />
          {verdict === 'shut' && <rect x="6" y="20.2" width="16" height="3.6" strokeWidth="1.5" fill="#fff" />}
          {verdict === 'ajar' && (
            <>
              <path d="M20.4 15A16 16 0 0 1 22 22" strokeWidth="1.5" />
              <path d="M6 22L20.4 15" strokeWidth="3.4" />
            </>
          )}
          {verdict === 'open' && (
            <>
              <path d="M6 6A16 16 0 0 1 22 22" strokeWidth="1.5" />
              <path d="M6 22V6" strokeWidth="3.4" />
            </>
          )}
        </g>
      )}
    </svg>
  )
}

/** The mark: one room, door open. */
export function Mark() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" className="mark">
      <path d="M12 30H4V4H30V30H26" fill="none" stroke="#000" strokeWidth="5" />
      <path d="M12 30V16" stroke="#000" strokeWidth="3" />
      <path d="M12 16A14 14 0 0 1 26 30" fill="none" stroke="#000" strokeWidth="1.6" />
    </svg>
  )
}

export function Cross() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="icon">
      <path d="M3 3L15 15M15 3L3 15" strokeWidth="2.6" />
    </svg>
  )
}

export function Tick() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="icon">
      <path d="M2.5 9.5L7 14L15.5 4" strokeWidth="3" />
    </svg>
  )
}

export function Chevron({ back = false }: { back?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="icon" style={back ? { transform: 'scaleX(-1)' } : undefined}>
      <path d="M6 3L12.5 9L6 15" strokeWidth="2.8" />
    </svg>
  )
}
