import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { applyFixes, buildRoom } from './engine/edit'
import { readClauses, rules } from './engine/engine'
import { rupees } from './engine/numbers'
import { splitClauses } from './engine/text'
import type { Clause, Reading, SubjectId, Verdict } from './engine/types'
import { hasServer } from './lib/api'
import { CannotRead, readFile } from './lib/readFile'
import { forgetWidths } from './plan/measure'
import { PlanStage, useLayoutOptions } from './plan/PlanStage'
import { usePlanMotion } from './plan/usePlanMotion'
import fairSample from './shared/sample-fair.txt?raw'
import roughSample from './shared/sample-rough.txt?raw'
import { Ask } from './ui/Ask'
import { Costs } from './ui/Costs'
import { FullText } from './ui/FullText'
import { DoorIcon, Mark } from './ui/icons'
import { Message } from './ui/Message'
import { Opener } from './ui/Opener'
import { RoomScene } from './ui/RoomScene'
import { VERDICT, type Lang } from './ui/words'

interface Agreement {
  key: string
  name: string
  sample: boolean
  clauses: Clause[]
  reading: Reading
}

const agreement = (key: string, name: string, text: string, sample: boolean): Agreement => {
  const clauses = splitClauses(text)
  return { key, name, sample, clauses, reading: readClauses(clauses) }
}

const SAMPLES = {
  rough: agreement('rough', 'Rough sample', roughSample, true),
  fair: agreement('fair', 'Fair sample', fairSample, true),
}

const count = (r: Reading, v: Verdict) => r.rooms.filter((x) => x.verdict === v).length

function verdictLine(r: Reading): string {
  const shut = count(r, 'shut')
  const ajar = count(r, 'ajar')
  const gone = count(r, 'missing')
  if (shut === 0 && ajar === 0 && gone === 0) return 'Every door is open. This one is fair as written.'
  const parts: string[] = []
  if (shut) parts.push(`${shut} ${shut === 1 ? 'clause is' : 'clauses are'} one-sided`)
  if (ajar) parts.push(`${ajar} ${ajar === 1 ? 'is' : 'are'} worth asking about`)
  if (gone) parts.push(`${gone} ${gone === 1 ? 'is' : 'are'} missing`)
  const s = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]
  return `${s}.`
}

export default function App() {
  const [doc, setDoc] = useState<Agreement>(SAMPLES.rough)
  const [history, setHistory] = useState<Clause[][]>([])
  const [lang, setLang] = useState<Lang>('en')
  const [inside, setInside] = useState<{ id: SubjectId; from: DOMRect } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pasting, setPasting] = useState(false)
  const [over, setOver] = useState(false)
  const [ready, setReady] = useState(false)
  const svg = useRef<SVGSVGElement>(null)
  const loads = useRef(0)

  const clauses = history.at(-1) ?? doc.clauses
  const reading = useMemo(() => (clauses === doc.clauses ? doc.reading : readClauses(clauses)), [clauses, doc])
  const options = useLayoutOptions()
  const frame = usePlanMotion(reading.rooms, options, doc.key, inside !== null, ready)

  // Labels are measured, so the plan waits for its typeface. It never waits long.
  useEffect(() => {
    let live = true
    const start = () => {
      if (!live) return
      forgetWidths()
      setReady(true)
    }
    const fonts = Promise.all([document.fonts.load('700 21px "Anek Latin Variable"'), document.fonts.load('500 15px "Anek Latin Variable"')])
    void Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))]).then(start, start)
    return () => {
      live = false
    }
  }, [])

  const open = useCallback((next: Agreement) => {
    setDoc(next)
    setHistory([])
    setError(null)
    window.scrollTo({ top: 0 })
  }, [])

  const readIn = useCallback(
    (name: string, text: string): boolean => {
      loads.current += 1
      const next = agreement(`own-${loads.current}`, name, text, false)
      if (!next.reading.looksLikeLease) {
        setError('This does not read like a rental agreement in English. Room looks for rent, deposit, notice and similar clauses, and found too few of them.')
        return false
      }
      open(next)
      return true
    },
    [open],
  )

  const onFile = useCallback(
    async (file: File) => {
      setError(null)
      setBusy('Reading the file…')
      try {
        readIn(file.name, await readFile(file, setBusy))
      } catch (e) {
        setError(e instanceof CannotRead ? e.message : 'Something went wrong while reading this file. Try again, or paste the text.')
      } finally {
        setBusy(null)
      }
    },
    [readIn],
  )

  const enter = useCallback((id: SubjectId) => {
    const el = svg.current
    if (!el) return
    const r = el.getBoundingClientRect()
    // From further down the page, walk in from a plan that stands in the middle of the window.
    const visible = r.bottom > 120 && r.top < window.innerHeight - 120
    window.history.pushState({ room: true }, '')
    setInside({ id, from: visible ? r : new DOMRect(r.left, (window.innerHeight - r.height) / 2, r.width, r.height) })
  }, [])

  const entered = inside?.id
  const left = useCallback(() => {
    setInside(null)
    if (entered) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-room="${entered}"]`)?.focus({ preventScroll: true }))
  }, [entered])

  const push = useCallback((next: Clause[]) => setHistory((h) => [...h.slice(-30), next]), [])

  const fix = useCallback(
    (id: SubjectId) => {
      const room = reading.rooms.find((r) => r.id === id)
      if (room) push(applyFixes(clauses, room.findings, reading))
    },
    [clauses, reading, push],
  )
  const build = useCallback((id: SubjectId) => push(buildRoom(clauses, id, reading)), [clauses, reading, push])
  const edit = useCallback((clause: string, text: string) => push(clauses.map((c) => (c.id === clause ? { ...c, text } : c))), [clauses, push])

  /** Clauses that differ from the agreement as it came, for one room. */
  const touched = useCallback(
    (id: SubjectId) => {
      const here = new Set([...(reading.rooms.find((r) => r.id === id)?.clauses ?? []), ...(doc.reading.rooms.find((r) => r.id === id)?.clauses ?? [])])
      return clauses.filter((c) => here.has(c.id) && doc.clauses.find((o) => o.id === c.id)?.text !== c.text).map((c) => c.id)
    },
    [clauses, doc, reading],
  )
  const undo = useCallback(
    (id: SubjectId) => {
      const back = new Set(touched(id))
      push(clauses.filter((c) => !back.has(c.id) || doc.clauses.some((o) => o.id === c.id)).map((c) => (back.has(c.id) ? (doc.clauses.find((o) => o.id === c.id) ?? c) : c)))
    },
    [clauses, doc, push, touched],
  )

  const edited = clauses.some((c) => doc.clauses.find((o) => o.id === c.id)?.text !== c.text)
  const unsaved = edited && !doc.sample
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])
  const fixable = reading.rooms.some((r) => r.findings.length > 0 || (r.verdict === 'missing' && r.id !== 'rent'))
  const fixAll = () => {
    let next = applyFixes(clauses, reading.rooms.flatMap((r) => r.findings), reading)
    for (const r of reading.rooms) if (r.verdict === 'missing' && r.id !== 'rent') next = buildRoom(next, r.id, reading)
    push(next)
  }

  const drop = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      setOver(true)
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setOver(false)
      const f = e.dataTransfer.files[0]
      if (f) void onFile(f)
    },
  }

  const longTerm = (reading.numbers.term ?? 0) > 12

  return (
    <>
      <div className="page" inert={inside !== null} {...drop}>
        <a className="skip" href="#plan">
          Skip to the plan
        </a>
        <header className="top">
          <p className="brand">
            <Mark />
            Room
          </p>
          <button type="button" className="button button-quiet" lang={lang === 'hi' ? 'en' : 'hi'} onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}>
            {lang === 'hi' ? 'Read in English' : 'हिन्दी में पढ़ें'}
          </button>
        </header>

        <main>
          <section className="hero">
            <div className="rail">
              <h1>Read the lease before you take the room.</h1>
              <p className="lead">Room draws your rental agreement as a flat. Fair clauses are lit, with the door open. One-sided ones are shut. Walk in and read what it says.</p>
              <Opener
                busy={busy}
                error={error}
                pasting={pasting}
                onFile={onFile}
                onPasting={setPasting}
                onPaste={(t) => {
                  setPasting(false)
                  readIn('Pasted agreement', t)
                }}
              />
              <div className="looking">
                <div className="looking-at" role="group" aria-label="Agreement on the plan">
                  {!doc.sample && (
                    <button type="button" aria-pressed="true" title={doc.name}>
                      {doc.name}
                    </button>
                  )}
                  {Object.values(SAMPLES).map((s) => (
                    <button key={s.key} type="button" aria-pressed={doc.key === s.key} onClick={() => open(s)}>
                      {s.name}
                    </button>
                  ))}
                </div>
                <p className="verdict">{verdictLine(reading)}</p>
                <div className="button-row">
                  {fixable && (
                    <button type="button" className="link-button" onClick={fixAll}>
                      Open every door
                    </button>
                  )}
                  {edited && (
                    <button type="button" className="link-button" onClick={() => setHistory([])}>
                      Back to the original words
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="plan" id="plan" data-over={over}>
              <PlanStage svgRef={svg} frame={frame} reading={reading} options={options} lang={lang} hidden={inside !== null} onEnter={enter} />
              <ul className="legend">
                {(['open', 'ajar', 'shut', 'missing'] as const).map((v) => (
                  <li key={v}>
                    <DoorIcon verdict={v} />
                    {VERDICT[v].means}
                  </li>
                ))}
              </ul>
              {over && <p className="plan-drop">Drop the agreement here</p>}
            </div>
          </section>

          {longTerm && (
            <p className="long-term" lang={lang}>
              {(lang === 'hi' ? rules.hall.longTerm.readingHi : rules.hall.longTerm.reading).replace('{term}', lang === 'hi' ? `${reading.numbers.term} महीने` : `${reading.numbers.term} months`)}{' '}
              <a href={rules.sources.reg17.url} target="_blank" rel="noreferrer">
                {rules.sources.reg17.title}
              </a>
            </p>
          )}

          <Costs now={reading.numbers} before={edited ? doc.reading.numbers : null} lang={lang} />
          <Message key={doc.key} original={doc.reading} clauses={doc.clauses} lang={lang} onLang={setLang} />
          <Ask clauses={clauses} reading={reading} lang={lang} onEnter={enter} />
          <FullText name={doc.name} clauses={clauses} reading={reading} originals={doc.clauses} onEnter={enter} />
        </main>

        <footer className="foot">
          <h2>What this is, and is not</h2>
          <div className="foot-text">
            <p>Room is a reading aid, not legal advice. It matches the words of an agreement against a fixed list of rules, so it can miss things a person would catch. Rent is a state subject in India, and the law that applies depends on where the home is. For a large deposit or a dispute, speak to a lawyer.</p>
            <p>Files are read in your browser. {hasServer ? 'The agreement leaves it only if you press Ask. This site stores nothing' : 'Nothing is uploaded or stored'}, and closing this page clears everything. The two samples were written for this site and describe no real flat.</p>
          </div>
          <details>
            <summary>Sources behind the rules</summary>
            <ul>
              {Object.values(rules.sources).map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                  <span>{s.note}</span>
                </li>
              ))}
            </ul>
          </details>
        </footer>
        <p className="visually-hidden" role="status">
          {frame.moving ? '' : `${doc.name}. ${verdictLine(reading)}${reading.numbers.rent ? ` Rent ${rupees(reading.numbers.rent)} a month.` : ''}`}
        </p>
      </div>

      {inside && (
        <RoomScene
          id={inside.id}
          from={inside.from}
          frame={frame}
          planReading={reading}
          options={options}
          lang={lang}
          clauses={clauses}
          originals={doc.clauses}
          reading={reading}
          original={doc.reading}
          changed={touched(inside.id).length > 0}
          onLang={setLang}
          onFix={fix}
          onBuild={build}
          onUndo={undo}
          onEdit={edit}
          onGo={(id) => setInside((s) => (s ? { ...s, id } : s))}
          onLeft={left}
        />
      )}
    </>
  )
}
