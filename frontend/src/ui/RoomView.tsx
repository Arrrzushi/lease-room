import { useEffect, useMemo, useRef, useState } from 'react'
import { subjectOf, rules, fill } from '../engine/engine'
import { sentences } from '../engine/text'
import type { Clause, Finding, Reading, SubjectId } from '../engine/types'
import { FURNITURE } from '../plan/furniture'
import { Chevron, DoorIcon, Tick } from './icons'
import { roomName, VERDICT, type Lang } from './words'

interface Props {
  id: SubjectId
  lang: Lang
  clauses: Clause[]
  originals: Clause[]
  reading: Reading
  original: Reading
  changed: boolean
  /** How much of the floor, and then of the words, has arrived. */
  floor: number
  inside: number
  walls: number
  transform: string | undefined
  arrived: boolean
  onLang: (l: Lang) => void
  onFix: (id: SubjectId) => void
  onBuild: (id: SubjectId) => void
  onUndo: (id: SubjectId) => void
  onEdit: (clause: string, text: string) => void
  onGo: (id: SubjectId) => void
  onLeave: () => void
}

const sources = rules.sources as Record<string, { title: string; url: string; note: string }>

function textSize(n: number) {
  return n < 190 ? 'xl' : n < 400 ? 'l' : n < 760 ? 'm' : 's'
}

/** The clause on the floor, with the sentences a finding is about marked. */
function ClauseText({ clause, was, findings, active, size, onPick }: { clause: Clause; was: Clause | undefined; findings: Finding[]; active: string | null; size: string; onPick: (id: string) => void }) {
  const parts = useMemo(() => sentences(clause.text), [clause.text])
  const old = useMemo(() => new Set(was ? sentences(was.text) : []), [was])
  return (
    <p className={`clause clause-${size}`}>
      {clause.number && <span className="clause-number">{clause.number}.</span>}{' '}
      {parts.map((s, i) => {
        const mine = findings.filter((f) => f.evidence.some((e) => e.clause === clause.id && e.sentence === i))
        if (mine.length === 0) return <span key={i}>{old.has(s) ? s : <ins>{s}</ins>} </span>
        const on = mine.some((f) => f.id === active)
        return (
          <span key={i}>
            <mark className={on ? 'on' : undefined} onClick={() => onPick(mine[0].id)}>
              {s}
            </mark>{' '}
          </span>
        )
      })}
    </p>
  )
}

export function RoomView(props: Props) {
  const { id, lang, clauses, originals, reading, original, changed, floor: ground, inside, walls, transform, arrived, onLeave, onGo } = props
  const hi = lang === 'hi'
  const subject = subjectOf(id)
  const room = reading.rooms.find((r) => r.id === id) ?? reading.rooms[0]
  const index = reading.rooms.indexOf(room)
  const [active, setActive] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ clause: string; text: string } | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // The floor colour the room had before, kept underneath while the new one spreads from the lamp.
  const [floor, setFloor] = useState({ id, now: room.verdict, before: room.verdict })
  if (floor.id !== id) setFloor({ id, now: room.verdict, before: room.verdict })
  else if (floor.now !== room.verdict) setFloor({ id, now: room.verdict, before: floor.now })

  const [seen, setSeen] = useState(id)
  if (seen !== id) {
    setSeen(id)
    setActive(null)
    setEditing(null)
  }
  useEffect(() => {
    if (!arrived) return
    scroll.current?.scrollTo({ top: 0 })
    heading.current?.focus({ preventScroll: true })
  }, [id, arrived])

  // Rewording removes the button that was pressed. Keep the keyboard in the room.
  useEffect(() => {
    if (arrived && document.activeElement === document.body) heading.current?.focus({ preventScroll: true })
  }, [arrived, room.verdict, editing])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLTextAreaElement
      if (e.key === 'Escape') {
        if (typing) setEditing(null)
        else onLeave()
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowRight') onGo(reading.rooms[(index + 1) % reading.rooms.length].id)
      if (e.key === 'ArrowLeft') onGo(reading.rooms[(index + reading.rooms.length - 1) % reading.rooms.length].id)
      if (e.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('button, a[href], textarea, summary')].filter((el) => el.offsetParent !== null)
        const [first, last] = [items[0], items[items.length - 1]]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [index, onGo, onLeave, reading.rooms])

  const main = clauses.find((c) => c.id === room.main)
  const others = room.clauses.filter((c) => c !== room.main).map((c) => clauses.find((q) => q.id === c)).filter((c): c is Clause => c !== undefined)
  const picked = active ?? room.findings[0]?.id ?? null
  const missing = room.verdict === 'missing'
  const piece = FURNITURE[id]
  const before = original.rooms.find((r) => r.id === id)
  const next = reading.rooms[(index + 1) % reading.rooms.length]
  const previous = reading.rooms[(index + reading.rooms.length - 1) % reading.rooms.length]
  const suggestion = missing ? (fill(subject.missing.text, { numbers: reading.numbers, words: reading.words }) ?? subject.missing.text) : ''

  return (
    <div ref={panel} className={`room room-${room.verdict}`} role="dialog" aria-modal="true" aria-labelledby="room-title" style={{ transform, pointerEvents: inside > 0.9 ? undefined : 'none' }}>
      <div className="room-ground" style={{ opacity: ground }}>
        <div className="room-floor" style={{ background: `var(--floor-${floor.before})` }} />
        <div key={`${id}-${floor.now}-${floor.before}`} className={floor.now === floor.before ? 'room-floor' : 'room-floor room-floor-spread'} style={{ background: `var(--floor-${floor.now})` }} />
      </div>
      {!missing && (
        <svg className="room-furniture" style={{ opacity: inside * 0.2 }} viewBox={`-0.1 -0.1 ${piece.w + 0.2} ${piece.h + 0.2}`} aria-hidden="true">
          <g className="plan-furniture">{piece.draw}</g>
        </svg>
      )}
      <div className="room-scroll" ref={scroll} style={{ opacity: inside }}>
        <div className="room-bar">
          <button type="button" className="button button-white" onClick={onLeave}>
            <DoorIcon verdict="open" size={24} />
            Back to the plan
          </button>
          <div className="room-bar-right">
            <button type="button" className="button button-quiet" lang={hi ? 'en' : 'hi'} onClick={() => props.onLang(hi ? 'en' : 'hi')}>
              {hi ? 'English' : 'हिन्दी'}
            </button>
            <button type="button" className="button button-quiet button-square" onClick={() => onGo(previous.id)} aria-label={`Previous room, ${roomName(previous.id, 'en')}`}>
              <Chevron back />
            </button>
            <button type="button" className="button button-quiet button-square" onClick={() => onGo(next.id)} aria-label={`Next room, ${roomName(next.id, 'en')}`}>
              <Chevron />
            </button>
          </div>
        </div>

        <header className="room-head">
          <h2 id="room-title" ref={heading} tabIndex={-1} lang={lang}>
            {roomName(id, lang)}
          </h2>
          <p className="room-state">
            <DoorIcon verdict={room.verdict} />
            <span lang={lang}>
              {hi ? VERDICT[room.verdict].hi : `${VERDICT[room.verdict].en}. ${VERDICT[room.verdict].means}.`}
            </span>
          </p>
        </header>

        <div className="room-grid">
          <div className="room-clause">
            {missing && (
              <>
                <p className="room-empty" lang={lang}>
                  {hi ? subject.missing.titleHi : subject.missing.title}
                </p>
                <p className="clause clause-ghost">{suggestion}</p>
                <p className="room-hint">The dashed words are ours. They are not in your agreement yet.</p>
              </>
            )}
            {main && editing?.clause !== main.id && (
              <>
                <ClauseText clause={main} was={originals.find((c) => c.id === main.id)} findings={room.findings} active={picked} size={textSize(main.text.length)} onPick={setActive} />
                <button type="button" className="link-button" onClick={() => setEditing({ clause: main.id, text: main.text })}>
                  Edit these words
                </button>
              </>
            )}
            {main && editing?.clause === main.id && (
              <form
                className="room-edit"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (editing.text.trim()) props.onEdit(main.id, editing.text.trim())
                  setEditing(null)
                }}
              >
                <label htmlFor="edit-clause">Change the clause and Room reads it again</label>
                <textarea id="edit-clause" autoFocus value={editing.text} rows={7} onChange={(e) => setEditing({ clause: main.id, text: e.target.value })} />
                <div className="button-row">
                  <button type="submit" className="button button-black">
                    Read it again
                  </button>
                  <button type="button" className="button button-white" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
            {others.map((c) => (
              <div key={c.id} className="room-also">
                <p className="room-hint">Also in {c.number ? `clause ${c.number}` : 'another clause'}{c.heading ? `, ${c.heading}` : ''}</p>
                <ClauseText clause={c} was={originals.find((o) => o.id === c.id)} findings={room.findings} active={picked} size="s" onPick={setActive} />
              </div>
            ))}
          </div>

          <aside className="sheet" aria-live="polite">
            {missing && (
              <>
                <p className="sheet-read" lang={lang}>{hi ? subject.missing.readingHi : subject.missing.reading}</p>
                <Practice text={hi ? subject.missing.practiceHi : subject.missing.practice} from={subject.missing.sources} lang={lang} />
                <button type="button" className="button button-black button-wide" onClick={() => props.onBuild(id)}>
                  Build this room
                </button>
                <p className="sheet-note">Adds the clause to your copy and draws the walls.</p>
              </>
            )}
            {room.verdict === 'open' && (
              <>
                {changed && before && before.verdict !== 'open' && (
                  <p className="sheet-done">
                    <Tick /> Reworded by you
                  </p>
                )}
                <p className="sheet-question" lang={lang}>{hi ? roomName(id, 'hi') : subject.question}</p>
                <p className="sheet-read" lang={lang}>{hi ? room.readingHi : room.reading}</p>
                {!changed && <p className="sheet-note">Nothing here needs changing. Read it once anyway.</p>}
              </>
            )}
            {room.findings.length > 0 && (
              <>
                <ul className="findings">
                  {room.findings.map((f) => {
                    const on = f.id === picked
                    return (
                      <li key={f.id} className={on ? 'on' : undefined}>
                        <h3>
                          <button type="button" aria-expanded={on} onClick={() => setActive(f.id)} lang={lang}>
                            <DoorIcon verdict={f.verdict} size={24} />
                            <span>{hi ? f.titleHi : f.title}</span>
                          </button>
                        </h3>
                        {on && (
                          <div className="finding-body">
                            <p className="sheet-read" lang={lang}>{hi ? f.readingHi : f.reading}</p>
                            <Practice text={hi ? f.practiceHi : f.practice} from={f.sources} lang={lang} />
                            <div className="fairer">
                              <h4>Fairer wording</h4>
                              <p>{f.fix.text}</p>
                            </div>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
                <div>
                  <button type="button" className="button button-black button-wide" onClick={() => props.onFix(id)}>
                    {room.findings.length > 1 ? `Use fairer wording for all ${room.findings.length}` : 'Use the fairer wording'}
                  </button>
                </div>
              </>
            )}
            {changed && (
              <button type="button" className="link-button" onClick={() => props.onUndo(id)}>
                Put the original words back
              </button>
            )}
          </aside>
        </div>
      </div>
      <div className={missing ? 'room-walls room-walls-dashed' : 'room-walls'} style={{ opacity: walls, transform: `scale(${1.09 - walls * 0.09})` }} aria-hidden="true" />
    </div>
  )
}

function Practice({ text, from, lang }: { text: string; from: string[]; lang: Lang }) {
  return (
    <div className="practice">
      <p lang={lang}>{text}</p>
      {from.length > 0 && (
        <p className="practice-from">
          Read more:{' '}
          {from.map((s, i) => (
            <span key={s}>
              {i > 0 && ', '}
              <a href={sources[s].url} target="_blank" rel="noreferrer">
                {sources[s].title}
              </a>
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
