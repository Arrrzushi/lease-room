import { fill, ruleDefs, rules, subjectOf, type Filler } from './engine'
import { sentences } from './text'
import type { Clause, Finding, Reading, SubjectId } from './types'

const samePlace = (a: { clause: string; sentence: number }, b: { clause: string; sentence: number }) =>
  a.clause === b.clause && a.sentence === b.sentence

/** Numbers a replaced sentence carried that the finding was not about, written out again so they are not lost. */
function rescued(findings: Finding[], place: { clause: string; sentence: number }, reading: Reading): string[] {
  const about = new Set(findings.flatMap((f) => ruleDefs.find((r) => r.id === f.id)?.when ?? []).map((c) => c.fact))
  if (about.has('depositMonths')) about.add('deposit')
  const from: Filler = { numbers: reading.numbers, words: reading.words }
  const out: string[] = []
  for (const [id, template] of Object.entries(rules.keep)) {
    const fact = reading.facts[id]
    if (!fact || about.has(id) || !samePlace(fact, place)) continue
    if (findings.some((f) => f.fix.text.includes('three months from the start date') && id === 'lockin')) continue
    const s = fill(template, from)
    if (s) out.push(s)
  }
  return out
}

/** Rewrites the sentences the findings point at and leaves every other sentence alone. */
export function applyFixes(clauses: Clause[], findings: Finding[], reading: Reading): Clause[] {
  const next = new Map<string, Map<number, string[]>>()
  const at = (clause: string, sentence: number) => {
    const c = next.get(clause) ?? new Map<number, string[]>()
    next.set(clause, c)
    const s = c.get(sentence) ?? []
    c.set(sentence, s)
    return s
  }
  const written = new Set<string>()
  const appended = new Map<string, string[]>()

  for (const f of findings) {
    const [first] = f.evidence
    if (!first) continue
    if (f.fix.mode === 'append') {
      if (!written.has(f.fix.text)) appended.set(first.clause, [...(appended.get(first.clause) ?? []), f.fix.text])
    } else {
      const slot = at(first.clause, first.sentence)
      if (!written.has(f.fix.text)) slot.push(f.fix.text)
      for (const p of f.evidence.slice(1)) at(p.clause, p.sentence)
    }
    written.add(f.fix.text)
  }

  return clauses.map((c) => {
    const changes = next.get(c.id)
    const extra = appended.get(c.id)
    if (!changes && !extra) return c
    const out: string[] = []
    sentences(c.text).forEach((s, i) => {
      const replacement = changes?.get(i)
      if (!replacement) out.push(s)
      else out.push(...rescued(findings, { clause: c.id, sentence: i }, reading), ...replacement)
    })
    out.push(...(extra ?? []))
    return { ...c, text: out.join(' ') }
  })
}

/** Writes the missing clause for a subject and puts it before the signatures. */
export function buildRoom(clauses: Clause[], subject: SubjectId, reading: Reading): Clause[] {
  const { heading, text } = subjectOf(subject).missing
  const from: Filler = { numbers: reading.numbers, words: reading.words }
  const last = clauses.reduce((n, c) => Math.max(n, Number.parseInt(c.number, 10) || 0), 0)
  const clause: Clause = {
    id: `new-${subject}`,
    number: last ? String(last + 1) : '',
    heading,
    text: fill(text, from) ?? text,
    kind: 'clause',
  }
  const sign = clauses.findIndex((c) => c.kind === 'signature')
  return sign < 0 ? [...clauses, clause] : [...clauses.slice(0, sign), clause, ...clauses.slice(sign)]
}

/** Plain text of the agreement, for download. */
export function toText(clauses: Clause[]): string {
  return clauses
    .map((c) => `${c.number ? `${c.number}. ` : ''}${c.heading ? `${c.heading}. ` : ''}${c.text}`)
    .join('\n\n')
}
