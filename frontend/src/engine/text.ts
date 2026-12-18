import type { Clause } from './types'

/** Tidies characters that differ between PDF, Word and typed text. Line breaks are kept. */
export function normalise(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u2000-\u200a\u202f\t]/g, ' ')
    .replace(/[\u200b-\u200d\ufeff\u00ad]/g, '')
    .replace(/[\u2018\u2019\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201f]/g, '"')
    .replace(/[\u2010-\u2012]/g, '-')
    .replace(/ {2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const NUMBERED = /^(?:(?:clause|article|section)\s+)?(\d{1,2}(?:\.\d{1,2})?)\s*[.):-]\s*(?=\S)|^(\d{1,2}\.\d{1,2})\s+(?=\S)/i
const SIGNATURE = /^(?:in witness whereof|signed (?:and|by|at)|witness(?:es)?\s*:|schedule\b|annexure\b)/i

function nextNumber(previous: string, candidate: string): boolean {
  const [a, b] = candidate.split('.').map(Number)
  if (previous === '') return a <= 2
  const [pa, pb] = previous.split('.').map(Number)
  if (a === pa) return b !== undefined && (pb === undefined || b > pb) && b <= (pb ?? 0) + 3
  return a > pa && a <= pa + 3
}

/** A short first line or first sentence that names the clause rather than saying something. */
function takeHeading(text: string): { heading: string; text: string } {
  const line = /^([^\n]{2,60}?)\s*[:.]?\s*\n([\s\S]+)$/.exec(text)
  if (line && /^["'(A-Z0-9\u20b9]/.test(line[2]) && isHeading(line[1])) return { heading: tidyHeading(line[1]), text: line[2] }
  const inline = /^([A-Za-z][^.:\n]{1,50}?)\s*(?:[:.]|\s-)\s+(?=\S)([\s\S]+)$/.exec(text)
  if (inline && isHeading(inline[1])) return { heading: tidyHeading(inline[1]), text: inline[2] }
  return { heading: '', text }
}

function isHeading(s: string): boolean {
  const words = s.trim().split(/\s+/)
  return words.length <= 7 && /^[A-Z]/.test(s.trim()) && !/\b(?:shall|will|is|are|has|have|may|must|agrees?|pays?|rs|no|mr|mrs|ms|dr|smt|shri)$|\b(?:shall|will|must|agrees?|pays?)\b/i.test(s.trim())
}

function tidyHeading(s: string): string {
  const t = s.trim().replace(/[.:\s-]+$/, '')
  if (t !== t.toUpperCase()) return t
  return t.charAt(0) + t.slice(1).toLowerCase()
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Splits an agreement into clauses. Numbered clauses first, then paragraphs. */
export function splitClauses(raw: string): Clause[] {
  const text = normalise(raw)
  if (text === '') return []
  const lines = text.split('\n')

  const starts: { line: number; number: string; skip: number }[] = []
  let previous = ''
  lines.forEach((line, i) => {
    const m = NUMBERED.exec(line)
    if (!m) return
    const number = m[1] ?? m[2]
    if (!nextNumber(previous, number)) return
    previous = number
    starts.push({ line: i, number, skip: m[0].length })
  })

  const blocks: { number: string; body: string; kind: Clause['kind'] }[] = []
  if (starts.length >= 3) {
    const before = lines.slice(0, starts[0].line).join('\n')
    if (before.trim()) blocks.push({ number: '', body: before, kind: 'preamble' })
    starts.forEach((s, i) => {
      const end = i + 1 < starts.length ? starts[i + 1].line : lines.length
      const own = lines.slice(s.line, end)
      own[0] = own[0].slice(s.skip)
      const sign = own.findIndex((l, n) => n > 0 && SIGNATURE.test(l))
      if (sign > 0) {
        blocks.push({ number: s.number, body: own.slice(0, sign).join('\n'), kind: 'clause' })
        blocks.push({ number: '', body: own.slice(sign).join('\n'), kind: 'signature' })
      } else blocks.push({ number: s.number, body: own.join('\n'), kind: 'clause' })
    })
  } else {
    const paragraphs = text.split(/\n\n+/)
    const parts = paragraphs.length >= 3 ? paragraphs : lines
    let heading = ''
    parts.forEach((p, i) => {
      if (!p.trim()) return
      // Word files often keep a heading in a paragraph of its own.
      if (!heading && i < parts.length - 1 && !/[.,;]$/.test(p.trim()) && isHeading(p)) {
        heading = `${p}\n`
        return
      }
      blocks.push({ number: '', body: heading + p, kind: SIGNATURE.test(p) ? 'signature' : 'clause' })
      heading = ''
    })
  }

  return blocks
    .map((b, i) => {
      const body = b.body.trim()
      const { heading, text: rest } = b.kind === 'clause' ? takeHeading(body) : { heading: '', text: body }
      return { id: `c${i + 1}`, number: b.number, heading, text: oneLine(rest), kind: b.kind }
    })
    .filter((c) => c.text !== '' || c.heading !== '')
}

const ABBREVIATIONS = new Set([
  'rs', 'inr', 'no', 'nos', 'mr', 'mrs', 'ms', 'dr', 'smt', 'shri', 'sri', 'st', 'vs', 'sq', 'ft', 'approx', 'viz', 'i.e', 'e.g', 'etc', 'm/s', 'a.m', 'p.m', 's/o', 'd/o', 'w/o', 'hon', 'dt', 'ltd', 'pvt',
])

/** Splits on . ? ! and ; while leaving "Rs. 5,000" and "p.m. on" alone. */
export function sentences(text: string): string[] {
  const out: string[] = []
  const stop = /[.?!;]["')]?\s+(?=["'(]?[A-Z0-9\u20b9])/g
  let from = 0
  let m: RegExpExecArray | null
  while ((m = stop.exec(text)) !== null) {
    const before = text.slice(from, m.index)
    const last = (before.split(/[\s(]/).pop() ?? '').toLowerCase()
    if (text[m.index] === '.' && (ABBREVIATIONS.has(last) || /^[a-z]$/.test(last))) continue
    const end = m.index + m[0].trimEnd().length
    out.push(text.slice(from, end).trim())
    from = m.index + m[0].length
  }
  const tail = text.slice(from).trim()
  if (tail) out.push(tail)
  return out
}

/** The form patterns run against: lower case, no dots inside abbreviations. */
export function matchable(sentence: string): string {
  return sentence
    .toLowerCase()
    .replace(/\b(rs|no|nos|mr|mrs|ms|dr|smt|shri|sri|approx)\./g, '$1')
    .replace(/\b(i\.e|e\.g|a\.m|p\.m)\./g, '$1')
}
