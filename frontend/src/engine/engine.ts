import rulesFile from '../shared/rules.json'
import { days, duration, percent, round, rupees, tokens, type TokenKind } from './numbers'
import { matchable, sentences, splitClauses } from './text'
import type { Clause, CostLine, Fact, Finding, LeaveCost, Place, Reading, Room, SubjectId, Verdict } from './types'

interface FactDef {
  id: string
  kind: TokenKind | 'flag'
  when: string[]
  not?: string[]
  near?: string
  pick?: 'after'
  subject?: string
  loose?: boolean
}

interface Condition {
  fact?: string
  op?: 'gt' | 'lte' | 'gtFact'
  value?: number
  fact2?: string
  has?: string
  not?: string
  lacks?: string
  found?: string
  unknown?: string
}

interface RuleDef {
  id: string
  subject: string
  verdict: string
  weight: number
  when: Condition[]
  short: string
  shortHi: string
  title: string
  titleHi: string
  reading: string
  readingHi: string
  practice: string
  practiceHi: string
  ask: string
  askHi: string
  sources: string[]
  fix: { mode: string; text: string }
}

export const rules = rulesFile
export type Subject = (typeof rulesFile.subjects)[number]

const factDefs = rulesFile.facts as FactDef[]
export const ruleDefs = rulesFile.rules as RuleDef[]

const compiled = new Map<string, RegExp>()
function pattern(source: string): RegExp {
  let r = compiled.get(source)
  if (!r) {
    let s = source
    for (const [name, value] of Object.entries(rulesFile.macros)) s = s.split(`<${name}>`).join(value)
    r = new RegExp(s, 'g')
    compiled.set(source, r)
  }
  return r
}
const test = (source: string, text: string) => text.search(pattern(source)) >= 0

interface Line extends Place {
  match: string
  subject: SubjectId | null
  inRoom: boolean
}

/* Facts */

function nearest(def: FactDef, text: string): number | null {
  if (def.kind === 'flag' || !def.near) return null
  const found = tokens(text, def.kind)
  let best: number | null = null
  let bestDistance = Infinity
  for (const m of text.matchAll(pattern(def.near))) {
    const end = m.index + m[0].length
    for (const t of found) {
      let d: number
      if (t.start >= end) d = t.start - end
      else if (def.pick === 'after') continue
      else d = Math.max(0, m.index - t.end) + 40
      if (d < bestDistance) {
        bestDistance = d
        best = t.value
      }
    }
  }
  return best
}

function readFacts(lines: Line[]): Record<string, Fact> {
  const facts: Record<string, Fact> = {}
  for (const def of factDefs) {
    for (const strict of def.loose ? [true, false] : [true]) {
      for (const line of lines) {
        if (def.subject && line.subject !== def.subject) continue
        if (!def.when.every((w) => test(w, line.match))) continue
        if (strict && def.not?.some((n) => test(n, line.match))) continue
        const value = def.kind === 'flag' ? 1 : nearest(def, line.match)
        if (value === null) continue
        facts[def.id] = { value, clause: line.clause, sentence: line.sentence }
        break
      }
      if (facts[def.id]) break
    }
  }
  return facts
}

/** Where a worked-out number comes from, so a finding can point at the sentence. */
const ORIGIN: Record<string, string[]> = {
  deposit: ['deposit', 'depositStated'],
  depositMonths: ['deposit', 'depositStated'],
  lateShare: ['latePerDay'],
  paintingCost: ['painting', 'paintingMonths'],
  paintingShare: ['painting', 'paintingMonths'],
}

function derive(facts: Record<string, Fact>): Record<string, number> {
  const n: Record<string, number> = {}
  for (const [id, f] of Object.entries(facts)) n[id] = f.value
  if (n.deposit === undefined && n.depositStated !== undefined && n.rent) n.deposit = n.depositStated * n.rent
  if (n.deposit !== undefined && n.rent) n.depositMonths = round(n.deposit / n.rent, 1)
  else if (n.depositStated !== undefined) n.depositMonths = n.depositStated
  if (n.painting !== undefined) n.paintingCost = n.painting
  else if (n.paintingMonths !== undefined && n.rent) n.paintingCost = round(n.paintingMonths * n.rent)
  if (n.rent) {
    n.twoMonthsRent = n.rent * 2
    if (n.paintingCost !== undefined) n.paintingShare = round(n.paintingCost / n.rent, 2)
    if (n.increase !== undefined) {
      n.rentAfterIncrease = round(n.rent * (1 + n.increase / 100))
      n.increaseYear = (n.rentAfterIncrease - n.rent) * 12
    }
    if (n.latePerDay !== undefined) n.lateShare = round((n.latePerDay * 30 * 100) / n.rent, 1)
  }
  if (n.latePerDay !== undefined) n.lateTenDays = n.latePerDay * 10
  return n
}

/* Words on screen */

const MONTHS = new Set(['depositMonths', 'term', 'lockin', 'lockinPenalty', 'noticeTenant', 'noticeOwner'])
const DAYS = new Set(['refundDays'])
const PERCENT = new Set(['increase'])

export interface Filler {
  numbers: Record<string, number>
  words: { owner: string; tenant: string }
}

/** Fills {placeholders}. A [[ part ]] is dropped when something in it is unknown. Returns null if a needed number is missing. */
export function fill(template: string, from: Filler, hindi = false): string | null {
  let missing = false
  const put = (s: string, onMissing: () => void) =>
    s.replace(/\{(\w+)\}/g, (_, key: string) => {
      if (key === 'Owner') return from.words.owner
      if (key === 'Tenant') return from.words.tenant
      const v = from.numbers[key]
      if (v === undefined) {
        onMissing()
        return ''
      }
      if (MONTHS.has(key)) return duration(v, hindi)
      if (DAYS.has(key)) return days(v, hindi)
      if (PERCENT.has(key)) return percent(v)
      return rupees(v)
    })
  const opened = template.replace(/\[\[(.*?)\]\]/g, (_, part: string) => {
    let gap = false
    const s = put(part, () => (gap = true))
    return gap ? '' : s
  })
  const out = put(opened, () => (missing = true))
  return missing ? null : out
}

/** Like fill(), but shows an ellipsis where a number is not known. */
function fillAnyway(template: string, from: Filler, hindi = false): string {
  return fill(template, from, hindi) ?? template.replace(/\[\[.*?\]\]/g, '').replace(/\{Owner\}/g, from.words.owner).replace(/\{Tenant\}/g, from.words.tenant).replace(/,? ?\{\w+\}/g, '').replace(/ {2,}/g, ' ')
}

function firstFilled(options: string[], from: Filler, hindi: boolean): string {
  for (const o of options) {
    const s = fill(o, from, hindi)
    if (s !== null) return s
  }
  return ''
}

/* Sorting sentences into rooms */

function score(subject: Subject, text: string): number {
  let total = 0
  for (const [source, weight] of subject.body as [string, number][]) if (test(source, text)) total += weight
  return total
}

const BARE = /^(?:\u20b9|rs\b|inr\b|rupees\b|\d)/

function sortIntoRooms(clauses: Clause[]): { lines: Line[]; primary: Map<string, SubjectId | null>; found: Set<SubjectId> } {
  const lines: Line[] = []
  const primary = new Map<string, SubjectId | null>()
  const found = new Set<SubjectId>()
  for (const clause of clauses) {
    const inRoom = clause.kind === 'clause'
    const all = matchable(clause.text)
    let best: SubjectId | null = null
    let bestScore = 1.99
    if (inRoom) {
      for (const s of rulesFile.subjects) {
        const total = (clause.heading && test(s.heading, clause.heading.toLowerCase()) ? 5 : 0) + score(s, all)
        if (total > bestScore) {
          bestScore = total
          best = s.id as SubjectId
        }
      }
      if (best) found.add(best)
    }
    primary.set(clause.id, best)
    sentences(clause.text).forEach((text, sentence) => {
      let match = matchable(text)
      // "Security deposit: Rs. 85,000" only makes sense together with its heading.
      if (sentence === 0 && clause.heading && BARE.test(match)) match = `${clause.heading.toLowerCase()}: ${match}`
      let subject: SubjectId | null = null
      if (inRoom) {
        let top = 0
        for (const s of rulesFile.subjects) {
          const own = score(s, match)
          const total = own + (s.id === best ? 1.5 : 0)
          if (total > top) {
            top = total
            subject = s.id as SubjectId
          }
        }
        if (subject && subject !== best && score(subjectOf(subject), match) >= 2) found.add(subject)
      }
      lines.push({ clause: clause.id, sentence, match, subject, inRoom })
    })
  }
  // A passing mention does not make a room. Such sentences stay with their clause.
  for (const l of lines) if (l.subject && !found.has(l.subject)) l.subject = primary.get(l.clause) ?? null
  return { lines, primary, found }
}

export function subjectOf(id: string): Subject {
  const s = rulesFile.subjects.find((x) => x.id === id)
  if (!s) throw new Error(`Unknown subject ${id}`)
  return s
}

/* Rules */

function origin(fact: string, facts: Record<string, Fact>): Place | null {
  for (const id of ORIGIN[fact] ?? [fact]) if (facts[id]) return { clause: facts[id].clause, sentence: facts[id].sentence }
  return null
}

function holds(c: Condition, numbers: Record<string, number>, facts: Record<string, Fact>, lines: Line[], found: boolean): Place[] | null {
  if (c.found) return found ? [] : null
  if (c.unknown) return numbers[c.unknown] === undefined ? [] : null
  if (c.has) {
    const has = c.has
    const hit = lines.find((l) => test(has, l.match) && !(c.not && test(c.not, l.match)))
    return hit ? [{ clause: hit.clause, sentence: hit.sentence }] : null
  }
  if (c.lacks) {
    const lacks = c.lacks
    return lines.some((l) => test(lacks, l.match)) ? null : []
  }
  const value = c.fact ? numbers[c.fact] : undefined
  if (c.fact === undefined || value === undefined) return null
  const places = [origin(c.fact, facts)]
  let ok = false
  if (c.op === 'gt') ok = value > (c.value ?? 0)
  else if (c.op === 'lte') ok = value <= (c.value ?? 0)
  else if (c.op === 'gtFact' && c.fact2) {
    const other = numbers[c.fact2]
    ok = other !== undefined && value > other
    places.push(origin(c.fact2, facts))
  }
  return ok ? places.filter((p): p is Place => p !== null) : null
}

function runRules(subject: SubjectId, lines: Line[], from: Filler, facts: Record<string, Fact>): Finding[] {
  const out: Finding[] = []
  for (const r of ruleDefs) {
    if (r.subject !== subject) continue
    const evidence: Place[] = []
    let ok = true
    for (const c of r.when) {
      const places = holds(c, from.numbers, facts, lines, true)
      if (!places) {
        ok = false
        break
      }
      for (const p of places) if (!evidence.some((e) => e.clause === p.clause && e.sentence === p.sentence)) evidence.push(p)
    }
    if (!ok) continue
    if (evidence.length === 0 && lines.length > 0) evidence.push({ clause: lines[0].clause, sentence: lines[0].sentence })
    out.push({
      id: r.id,
      verdict: r.verdict as 'ajar' | 'shut',
      weight: r.weight,
      evidence,
      short: fillAnyway(r.short, from),
      shortHi: fillAnyway(r.shortHi, from, true),
      title: fillAnyway(r.title, from),
      titleHi: fillAnyway(r.titleHi, from, true),
      reading: fillAnyway(r.reading, from),
      readingHi: fillAnyway(r.readingHi, from, true),
      practice: fillAnyway(r.practice, from),
      practiceHi: fillAnyway(r.practiceHi, from, true),
      ask: fillAnyway(r.ask, from),
      askHi: fillAnyway(r.askHi, from, true),
      sources: r.sources,
      fix: { mode: r.fix.mode as 'replace' | 'append', text: fillAnyway(r.fix.text, from) },
    })
  }
  const rank = (f: Finding) => (f.verdict === 'shut' ? 100 : 0) + f.weight
  return out.map((f, i) => ({ f, i })).sort((a, b) => rank(b.f) - rank(a.f) || a.i - b.i).map((x) => x.f)
}

function roomWeight(s: Subject, verdict: Verdict, numbers: Record<string, number>, findings: Finding[]): number {
  if (verdict === 'missing') return round(s.size.base * 0.75 + s.missing.weight, 2)
  const size = s.size as { base: number; fact?: string; per?: number; max?: number }
  let w = size.base
  if (size.fact && numbers[size.fact] !== undefined) w += Math.min(size.max ?? 0, numbers[size.fact] * (size.per ?? 0))
  for (const f of findings) w += f.weight
  return round(w, 2)
}

/* The reading */

function wordFor(list: string[], text: string, fallback: string): string {
  const found = list.find((w) => new RegExp(`\\b${w}\\b`).test(text)) ?? fallback
  return found.charAt(0).toUpperCase() + found.slice(1)
}

export function readClauses(clauses: Clause[]): Reading {
  const all = clauses.map((c) => `${c.heading} ${c.text}`).join(' ').toLowerCase()
  const words = { owner: wordFor(rulesFile.words.owner, all, 'owner'), tenant: wordFor(rulesFile.words.tenant, all, 'tenant') }
  const { lines, primary, found } = sortIntoRooms(clauses)
  const facts = readFacts(lines)
  const numbers = derive(facts)
  const from: Filler = { numbers, words }

  const rooms = rulesFile.subjects.map((s): Room => {
    const id = s.id as SubjectId
    const own = lines.filter((l) => l.subject === id)
    const base = { id, clauses: [...new Set(own.map((l) => l.clause))] }
    if (!found.has(id) || own.length === 0) {
      return {
        ...base,
        clauses: [],
        verdict: 'missing',
        weight: roomWeight(s, 'missing', numbers, []),
        short: s.missing.short,
        shortHi: s.missing.shortHi,
        reading: s.missing.reading,
        readingHi: s.missing.readingHi,
        main: null,
        findings: [],
      }
    }
    const findings = runRules(id, own, from, facts)
    const verdict: Verdict = findings.some((f) => f.verdict === 'shut') ? 'shut' : findings.length > 0 ? 'ajar' : 'open'
    const main = findings[0]?.evidence[0]?.clause ?? base.clauses.find((c) => primary.get(c) === id) ?? base.clauses[0]
    return {
      ...base,
      verdict,
      weight: roomWeight(s, verdict, numbers, findings),
      short: findings[0]?.short ?? firstFilled(s.short, from, false),
      shortHi: findings[0]?.shortHi ?? firstFilled(s.shortHi, from, true),
      reading: fillAnyway(s.open, from),
      readingHi: fillAnyway(s.openHi, from, true),
      main,
      findings,
    }
  })

  const used = new Set(rooms.flatMap((r) => r.clauses))
  return {
    words,
    facts,
    numbers,
    rooms,
    other: clauses.filter((c) => c.kind === 'clause' && !used.has(c.id)).map((c) => c.id),
    looksLikeLease: found.size >= 3 && /\brent|tenan|licen[cs]e|lease|lessor|landlord/.test(all),
  }
}

export function readText(text: string): { clauses: Clause[]; reading: Reading } {
  const clauses = splitClauses(text)
  return { clauses, reading: readClauses(clauses) }
}

/* Money */

export function moveInCost(n: Record<string, number>): { lines: CostLine[]; total: number } {
  const lines: CostLine[] = []
  const add = (id: string, amount: number | undefined) => {
    if (amount) lines.push({ id, amount })
  }
  add('firstRent', n.rent)
  add('deposit', n.deposit)
  add('maintenance', n.maintenance)
  add('moveInFee', n.moveInFee)
  add('agreementCost', n.agreementCost)
  add('brokerage', n.brokerage)
  return { lines, total: lines.reduce((t, l) => t + l.amount, 0) }
}

/** What leaving at the end of a month costs beyond the rent already paid. */
export function leaveCost(n: Record<string, number>, month: number, gaveNotice: boolean): LeaveCost {
  const lines: CostLine[] = []
  const rent = n.rent ?? 0
  const deposit = n.deposit ?? 0
  const left = Math.max(0, (n.lockin ?? 0) - month)
  let assumed = false
  let forfeited = false
  let covered = 0
  const add = (id: string, amount: number) => {
    const a = round(amount)
    if (a > 0) lines.push({ id, amount: a })
  }
  if (left > 0) {
    if (n.lockinPenalty) add('lockinPenalty', n.lockinPenalty * rent)
    else {
      if (n.lockinRest || !n.lockinForfeit) {
        add('lockinRest', left * rent)
        covered = left
        assumed = !n.lockinRest
      }
      if (n.lockinForfeit && deposit > 0) {
        add('lockinForfeit', deposit)
        forfeited = true
      }
    }
  }
  if (!gaveNotice) add('noticeRent', Math.max(0, (n.noticeTenant ?? 0) - covered) * rent)
  if (!forfeited) {
    add('painting', n.paintingCost ?? 0)
    add('cleaning', n.cleaning ?? 0)
  }
  const total = lines.reduce((t, l) => t + l.amount, 0)
  return { lines, total, depositBack: forfeited ? 0 : Math.max(0, deposit - total), assumed }
}
