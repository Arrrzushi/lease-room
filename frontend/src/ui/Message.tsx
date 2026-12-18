import { useMemo, useState } from 'react'
import { rules, subjectOf } from '../engine/engine'
import type { Clause, Reading, SubjectId } from '../engine/types'
import { Tick } from './icons'
import { roomName, type Lang } from './words'

interface Point {
  key: string
  room: SubjectId
  label: string
  en: string
  hi: string
  standard: boolean
}

/** Everything worth raising, from the agreement as it was sent. */
function pointsOf(original: Reading, clauses: Clause[]): Point[] {
  const number = (id: string | undefined) => clauses.find((c) => c.id === id)?.number
  return original.rooms.flatMap((r): Point[] => {
    if (r.verdict === 'missing') {
      const m = subjectOf(r.id).missing
      return [{ key: `${r.id}-missing`, room: r.id, label: m.title, en: m.ask, hi: m.askHi, standard: m.weight > 0 }]
    }
    return r.findings.map((f, i) => {
      const n = number(f.evidence[0]?.clause)
      return { key: f.id, room: r.id, label: f.title, en: n ? `Clause ${n}: ${f.ask}` : f.ask, hi: n ? `शर्त ${n}: ${f.askHi}` : f.askHi, standard: i === 0 }
    })
  })
}

interface Props {
  original: Reading
  clauses: Clause[]
  lang: Lang
  onLang: (l: Lang) => void
}

export function Message({ original, clauses, lang, onLang }: Props) {
  const points = useMemo(() => pointsOf(original, clauses), [original, clauses])
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())
  const [mine, setMine] = useState<{ from: string; text: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const chosen = points.filter((p) => p.standard !== flipped.has(p.key))
  const m = rules.message
  const hi = lang === 'hi'
  const written = chosen.length
    ? [hi ? m.openHi : m.open, ...chosen.map((p, i) => `${i + 1}. ${hi ? p.hi : p.en}`), hi ? m.closeHi : m.close].join('\n\n')
    : hi
      ? m.noneHi
      : m.none
  // Your own edits hold until you change which points go in.
  const text = mine?.from === written ? mine.text : written

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const box = document.getElementById('message') as HTMLTextAreaElement | null
      box?.select()
      document.execCommand('copy')
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2200)
  }

  return (
    <section className="message" aria-labelledby="message-title">
      <div className="message-pick">
        <h2 id="message-title">Ask for the changes</h2>
        {points.length === 0 ? (
          <p className="lead">There is nothing to push back on. The message simply says you are ready to sign.</p>
        ) : (
          <>
            <p className="lead">Pick your points. A short list gets a quicker yes.</p>
            <ul className="points">
              {points.map((p) => (
                <li key={p.key}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={p.standard !== flipped.has(p.key)}
                      onChange={() =>
                        setFlipped((old) => {
                          const next = new Set(old)
                          if (!next.delete(p.key)) next.add(p.key)
                          return next
                        })
                      }
                    />
                    <span>
                      <b>{roomName(p.room, 'en')}</b> {p.label}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="message-text">
        <div className="message-bar">
          <label htmlFor="message">Message to the owner</label>
          <button type="button" className="link-button" lang={hi ? 'en' : 'hi'} onClick={() => onLang(hi ? 'en' : 'hi')}>
            {hi ? 'English' : 'हिन्दी में'}
          </button>
        </div>
        <textarea id="message" lang={lang} value={text} rows={16} onChange={(e) => setMine({ from: written, text: e.target.value })} />
        <div className="button-row">
          <button type="button" className="button button-black" onClick={copy}>
            {copied ? (
              <>
                <Tick /> Copied
              </>
            ) : (
              'Copy message'
            )}
          </button>
          <a className="button button-white" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
            Open in WhatsApp
          </a>
          <a className="button button-white" href={`mailto:?subject=${encodeURIComponent('Points on the rental agreement')}&body=${encodeURIComponent(text)}`}>
            Open in email
          </a>
        </div>
        <span className="visually-hidden" role="status">
          {copied ? 'Message copied' : ''}
        </span>
      </div>
    </section>
  )
}
