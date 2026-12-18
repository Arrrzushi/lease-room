import { useEffect, useRef, useState } from 'react'
import { ACCEPT } from '../lib/readFile'
import { Cross } from './icons'

interface Props {
  busy: string | null
  error: string | null
  pasting: boolean
  onFile: (f: File) => void
  onPaste: (text: string) => void
  onPasting: (open: boolean) => void
}

/** Two ways in: a file, or pasted words. */
export function Opener({ busy, error, pasting, onFile, onPaste, onPasting }: Props) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="opener">
      <div className="button-row">
        <button type="button" className="button button-black button-big" disabled={busy !== null} onClick={() => input.current?.click()}>
          {busy ?? 'Open your agreement'}
        </button>
        <button type="button" className="button button-white button-big" disabled={busy !== null} onClick={() => onPasting(true)}>
          Paste the text
        </button>
      </div>
      <input
        ref={input}
        id="file"
        type="file"
        accept={ACCEPT}
        className="visually-hidden"
        tabIndex={-1}
        aria-label="Open your agreement"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) onFile(f)
        }}
      />
      {error ? (
        <p className="opener-error" role="alert">
          {error}
        </p>
      ) : (
        <p className="small">PDF, Word or text. It is read here in your browser and never stored.</p>
      )}
      {pasting && <PasteDialog onPaste={onPaste} onClose={() => onPasting(false)} />}
    </div>
  )
}

function PasteDialog({ onPaste, onClose }: { onPaste: (t: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')
  const [short, setShort] = useState(false)
  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog ref={dialog} className="paste" aria-labelledby="paste-title" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim().length < 60) setShort(true)
          else onPaste(text)
        }}
      >
        <div className="paste-head">
          <h2 id="paste-title">Paste the agreement</h2>
          <button type="button" className="button button-quiet button-square" aria-label="Close" onClick={() => dialog.current?.close()}>
            <Cross />
          </button>
        </div>
        <label htmlFor="paste-text">All of it, with the clause numbers if it has them</label>
        <textarea id="paste-text" value={text} rows={12} autoFocus onChange={(e) => setText(e.target.value)} />
        {short && (
          <p className="opener-error" role="alert">
            That is too short to be an agreement. Paste all the clauses.
          </p>
        )}
        <button type="submit" className="button button-black button-big">
          Draw the plan
        </button>
      </form>
    </dialog>
  )
}
