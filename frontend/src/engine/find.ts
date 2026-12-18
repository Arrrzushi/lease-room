import { subjectOf } from './engine'
import { matchable, sentences } from './text'
import type { Clause, Reading, Room } from './types'

const STOP = new Set('a an the and or of to in on at for by is are was be been do does did will would can could may if i my me we you your it its this that what when where who how with from as any there have has not no he she they them their owner landlord tenant agreement flat home house'.split(' '))

const words = (s: string) =>
  matchable(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => w.replace(/(?:ing|ed|es|s)$/, ''))

export interface Found {
  clause: Clause
  sentence: string
}

/** Finds the room a question is about and the sentences that share its words. Plain matching, no guessing. */
export function findInAgreement(question: string, clauses: Clause[], reading: Reading): { room: Room | null; quotes: Found[] } {
  const q = matchable(question)
  let room: Room | null = null
  let best = 0
  for (const r of reading.rooms) {
    const hits = q.match(new RegExp(subjectOf(r.id).asked, 'g'))?.length ?? 0
    if (hits > best) {
      best = hits
      room = r
    }
  }
  const asked = new Set(words(question))
  const spread = new Map<string, number>()
  const all = clauses
    .filter((c) => c.kind !== 'signature')
    .flatMap((clause) => sentences(clause.text).map((sentence, i) => ({ clause, sentence, i, words: new Set(words(`${clause.heading} ${sentence}`)) })))
  for (const s of all) for (const w of s.words) spread.set(w, (spread.get(w) ?? 0) + 1)
  const ranked = all
    .map((s) => {
      let score = 0
      for (const w of asked) if (s.words.has(w)) score += Math.log(1 + all.length / (spread.get(w) ?? 1))
      if (room?.clauses.includes(s.clause.id)) score += 2.2
      if (room?.findings[0]?.evidence.some((e) => e.clause === s.clause.id && e.sentence === s.i)) score += 1.5
      return { ...s, score }
    })
    .filter((s) => s.score > 1.8)
    .sort((a, b) => b.score - a.score)
  const floor = (ranked[0]?.score ?? 0) * 0.62
  return { room, quotes: ranked.filter((s) => s.score >= floor).slice(0, 3).map(({ clause, sentence }) => ({ clause, sentence })) }
}

/** Placeholder questions that each lead to a different room. */
export const QUESTIONS = ['Can my parents stay for a week?', 'Who pays if the geyser breaks?', 'What if I have to leave early?', 'When do I get my deposit back?'] as const

