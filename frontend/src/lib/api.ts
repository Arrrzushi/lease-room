import type { Clause } from '../engine/types'

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? ''

export interface Quote {
  clause: string
  text: string
}

export interface Answer {
  answer: string
  quotes: Quote[]
}

export const hasServer = BASE !== ''

/** True when a server is set up and it has a key to answer with. */
export async function canAsk(signal: AbortSignal): Promise<boolean> {
  if (!hasServer) return false
  try {
    const r = await fetch(`${BASE}/health`, { signal })
    const body = (await r.json()) as { ask?: boolean }
    return r.ok && body.ask === true
  } catch {
    return false
  }
}

export async function ask(question: string, clauses: Clause[], lang: string, signal: AbortSignal): Promise<Answer> {
  let r: Response
  try {
    r = await fetch(`${BASE}/ask`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, clauses, language: lang }) })
  } catch {
    throw new Error(navigator.onLine ? 'The server is not answering. Try again in a minute.' : 'You are offline. Written answers need a connection, the rest of the page does not.')
  }
  if (!r.ok) {
    const detail = ((await r.json().catch(() => ({}))) as { detail?: unknown }).detail
    if (typeof detail === 'string') throw new Error(detail)
    // These two can come from the host itself, before the server is asked.
    if (r.status === 429) throw new Error('Too many questions in a short time. Try again in ten minutes.')
    if (r.status === 413) throw new Error('This agreement is too long to send.')
    throw new Error('The server could not answer. Try again in a minute.')
  }
  return (await r.json()) as Answer
}
