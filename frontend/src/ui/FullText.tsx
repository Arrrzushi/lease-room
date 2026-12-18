import { toText } from '../engine/edit'
import type { Clause, Reading, SubjectId } from '../engine/types'
import { DoorIcon } from './icons'
import { roomName } from './words'

interface Props {
  name: string
  clauses: Clause[]
  reading: Reading
  originals: Clause[]
  onEnter: (id: SubjectId) => void
}

export function FullText({ name, clauses, reading, originals, onEnter }: Props) {
  const download = () => {
    const url = URL.createObjectURL(new Blob([toText(clauses)], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${name.replace(/\.[a-z0-9]+$/i, '').replace(/[^\w-]+/g, '-').toLowerCase() || 'agreement'}-from-room.txt`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="full" aria-labelledby="full-title">
      <div className="full-head">
        <h2 id="full-title">The whole agreement</h2>
        <button type="button" className="button button-white" onClick={download}>
          Download this copy
        </button>
      </div>
      <ol>
        {clauses.map((c) => {
          const rooms = reading.rooms.filter((r) => r.clauses.includes(c.id))
          const was = originals.find((o) => o.id === c.id)
          const edited = was?.text !== c.text
          return (
            <li key={c.id}>
              <div className="full-rooms">
                {rooms.map((r) => (
                  <button key={r.id} type="button" onClick={() => onEnter(r.id)} aria-label={`Walk into ${roomName(r.id, 'en')}`}>
                    <DoorIcon verdict={r.verdict} size={22} />
                    {roomName(r.id, 'en')}
                  </button>
                ))}
              </div>
              <div>
                {(c.number || c.heading) && (
                  <h3>
                    {c.number && `${c.number}. `}
                    {c.heading}
                    {edited && <span className="edited">{was ? 'Changed by you' : 'Added by you'}</span>}
                  </h3>
                )}
                <p>{c.text}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
