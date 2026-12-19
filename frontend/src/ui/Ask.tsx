import { useEffect, useRef, useState } from 'react'
import { findInAgreement, QUESTIONS, type Found } from '../engine/find'
import type { Clause, Reading, Room, SubjectId } from '../engine/types'
import { ask, canAsk, type Answer } from '../lib/api'
import { DoorIcon } from './icons'
import { roomName, type Lang } from './words'

interface Props {
  clauses: Clause[]
  reading: Reading
  lang: Lang
  onEnter: (id: SubjectId) => void
}

type Result =
  | { kind: 'found'; question: string; room: Room | null; quotes: Found[] }
  | { kind: 'waiting'; question: string }
  | { kind: 'answer'; question: string; answer: Answer }
  | { kind: 'error'; question: string; message: string }

const clauseName = (c: Clause) => (c.number ? `Clause ${c.number}${c.heading ? `, ${c.heading}` : ''}` : c.heading || 'Opening lines')

export function Ask({ clauses, reading, lang, onEnter }: Props) {
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [server, setServer] = useState(false)
  const running = useRef<AbortController | null>(null)
  const hi = lang === 'hi'

  useEffect(() => {
    const c = new AbortController()
    void canAsk(c.signal).then((ok) => !c.signal.aborted && setServer(ok))
    return () => c.abort()
  }, [])

  // An answer belongs to the words it was found in.
  const [readFrom, setReadFrom] = useState(clauses)
  if (readFrom !== clauses) {
    setReadFrom(clauses)
    setResult(null)
  }

  const find = (q: string) => {
    if (!q.trim()) return
    running.current?.abort()
    setResult({ kind: 'found', question: q, ...findInAgreement(q, clauses, reading) })
  }

  const send = async (q: string) => {
    if (!q.trim()) return
    running.current?.abort()
    const c = new AbortController()
    running.current = c
    setResult({ kind: 'waiting', question: q })
    try {
      const answer = await ask(q, clauses, lang, c.signal)
      setResult({ kind: 'answer', question: q, answer })
    } catch (e) {
      if (!c.signal.aborted) setResult({ kind: 'error', question: q, message: e instanceof Error ? e.message : 'The server could not answer.' })
    }
  }

  return (
    <section className="ask" aria-labelledby="ask-title">
      <h2 id="ask-title">Ask the agreement</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (server) void send(question)
          else find(question)
        }}
      >
        <label htmlFor="question" className="visually-hidden">
          Your question
        </label>
        <input id="question" type="text" value={question} maxLength={300} placeholder="Can my parents stay for a week?" autoComplete="off" onChange={(e) => setQuestion(e.target.value)} />
        <button type="submit" className="button button-black">
          {server ? 'Ask' : 'Find it'}
        </button>
      </form>
      <ul className="ask-ideas">
        {QUESTIONS.map((q) => (
          <li key={q}>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setQuestion(q)
                find(q)
              }}
            >
              {q}
            </button>
          </li>
        ))}
      </ul>

      <div aria-live="polite">
        {result?.kind === 'waiting' && <p className="ask-wait">Reading the clauses for an answer…</p>}
        {result?.kind === 'error' && (
          <div className="ask-answer">
            <p>{result.message}</p>
            <button type="button" className="link-button" onClick={() => find(result.question)}>
              Find the matching clauses here instead
            </button>
          </div>
        )}
        {result?.kind === 'answer' && (
          <div className="ask-answer">
            <p className="ask-text" lang={lang}>{result.answer.answer}</p>
            {result.answer.quotes.map((q) => {
              const c = clauses.find((x) => x.id === q.clause)
              return (
                <blockquote key={q.clause + q.text}>
                  <p>{q.text}</p>
                  <cite>{c ? clauseName(c) : ''}</cite>
                </blockquote>
              )
            })}
            <p className="small">Written by a language model. The quotes were checked against your agreement.</p>
          </div>
        )}
        {result?.kind === 'found' && (
          <div className="ask-answer">
            {result.room && (
              <p className="ask-text" lang={lang}>
                {hi ? (result.room.findings[0]?.readingHi ?? result.room.readingHi) : (result.room.findings[0]?.reading ?? result.room.reading)}
              </p>
            )}
            {!result.room && result.quotes.length === 0 && <p className="ask-text">Nothing in this agreement matches that. Try other words, or ask the owner and get the answer in writing.</p>}
            {result.quotes.map((q) => (
              <blockquote key={q.clause.id + q.sentence}>
                <p>{q.sentence}</p>
                <cite>{clauseName(q.clause)}</cite>
              </blockquote>
            ))}
            {result.room && (
              <button type="button" className="button button-white" onClick={() => onEnter((result.room as Room).id)}>
                <DoorIcon verdict={result.room.verdict} size={24} />
                Walk into {roomName(result.room.id, 'en')}
              </button>
            )}
          </div>
        )}
      </div>
      <p className="small">
        {server
          ? 'Pressing Ask sends this agreement and your question to this site’s server and on to an AI service, which may keep them to improve its products. Take out names and numbers first. The suggestions above are answered here in your browser.'
          : 'This matches your words to the clauses, here in your browser. For written answers, run the Room server with a model key.'}
      </p>
    </section>
  )
}
