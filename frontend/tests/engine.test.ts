import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { answers, fixtures, textOf, write } from '../scripts/make-expected'
import { applyFixes, buildRoom } from '../src/engine/edit'
import { leaveCost, moveInCost, readClauses, readText, rules } from '../src/engine/engine'
import { duration, rupees, tokens } from '../src/engine/numbers'
import { matchable, sentences, splitClauses } from '../src/engine/text'

const shared = new URL('../src/shared/', import.meta.url)
if (process.env.UPDATE_FIXTURES) write()

describe('reading numbers', () => {
  it('groups rupees the Indian way', () => {
    expect([rupees(500), rupees(32000), rupees(320000), rupees(12345678)]).toEqual(['₹500', '₹32,000', '₹3,20,000', '₹1,23,45,678'])
  })
  it('finds amounts however they are written', () => {
    const value = (s: string) => tokens(matchable(s), 'money').map((t) => t.value)
    expect(value('Rs. 32,000/- and INR 1,20,000')).toEqual([32000, 120000])
    expect(value('₹ 1.5 lakh, or 2 lakhs')).toEqual([150000, 200000])
    expect(value('flat 302 on 2 January 2027')).toEqual([])
  })
  it('reads durations in words, digits and both', () => {
    const value = (s: string) => tokens(matchable(s), 'months').map((t) => t.value)
    expect(value("eleven (11) months, 60 days' notice, 2 years")).toEqual([11, 2, 24])
    expect(duration(0.5)).toBe('15 days')
    expect(duration(1, true)).toBe('1 महीना')
  })
})

describe('splitting', () => {
  it('keeps "Rs. 5,000" in one sentence', () => {
    expect(sentences('Pay Rs. 5,000 by 5 p.m. on Monday. Then sign; The end.')).toEqual(['Pay Rs. 5,000 by 5 p.m. on Monday.', 'Then sign;', 'The end.'])
  })
  it('does not mistake a date or an amount for a clause number', () => {
    const c = splitClauses('1. Rent.\nPayable on\n5. Later\n2. Deposit of\n30,000 rupees.\n3. Notice is one month.')
    expect(c.map((x) => x.number)).toEqual(['1', '2', '3'])
  })
  it('separates the opening lines and the signatures', () => {
    const c = splitClauses(textOf(fixtures[0]))
    expect(c[0].kind).toBe('preamble')
    expect(c.at(-1)?.kind).toBe('signature')
    expect(c.filter((x) => x.kind === 'clause')).toHaveLength(10)
  })
})

describe.each(fixtures)('$name', (fixture) => {
  const { clauses, reading } = readText(textOf(fixture))

  it('matches what a person reads in it', () => {
    expect(reading.numbers).toMatchObject(fixture.truth.numbers)
    for (const key of fixture.truth.absent ?? []) expect(reading.numbers).not.toHaveProperty(key)
    const verdicts = Object.fromEntries(reading.rooms.map((r) => [r.id, r.verdict]))
    expect(verdicts).toMatchObject(fixture.truth.verdicts)
    expect(reading.looksLikeLease).toBe(fixture.truth.looksLikeLease ?? true)
  })

  it('points every finding at a sentence that exists', () => {
    for (const f of reading.rooms.flatMap((r) => r.findings)) {
      expect(f.evidence.length).toBeGreaterThan(0)
      for (const e of f.evidence) {
        const clause = clauses.find((c) => c.id === e.clause)
        expect(sentences(clause?.text ?? '')[e.sentence], f.id).toBeTruthy()
      }
      expect(JSON.stringify(f)).not.toMatch(/\{\w+\}|\[\[|undefined|NaN/)
    }
  })

  it('reads its own fairer wording as fair, and keeps the rent', () => {
    if (!reading.looksLikeLease) return
    let next = applyFixes(clauses, reading.rooms.flatMap((r) => r.findings), reading)
    for (const r of reading.rooms) if (r.verdict === 'missing' && r.id !== 'rent') next = buildRoom(next, r.id, reading)
    const again = readClauses(next)
    expect(again.rooms.filter((r) => r.verdict !== 'open' && r.id !== 'rent').map((r) => [r.id, r.verdict, r.findings.map((f) => f.id)])).toEqual([])
    expect(again.numbers.rent).toBe(reading.numbers.rent)
  })
})

describe('one fix at a time', () => {
  it('clears the finding it belongs to and opens no new problem', () => {
    for (const fixture of fixtures) {
      const { clauses, reading } = readText(textOf(fixture))
      for (const room of reading.rooms) {
        if (room.findings.length === 0) continue
        const after = readClauses(applyFixes(clauses, room.findings, reading))
        expect(after.rooms.find((r) => r.id === room.id)?.verdict, `${fixture.name}: ${room.id}`).toBe('open')
        for (const other of reading.rooms) {
          if (other.id === room.id || other.verdict !== 'open') continue
          expect(after.rooms.find((r) => r.id === other.id)?.verdict, `${fixture.name}: ${room.id} changed ${other.id}`).toBe('open')
        }
      }
    }
  })
})

describe('costs', () => {
  const rough = readText(textOf(fixtures[0])).reading.numbers
  const fair = readText(textOf(fixtures[1])).reading.numbers
  it('adds up the first day', () => {
    expect(moveInCost(rough).total).toBe(32000 + 320000)
    expect(moveInCost(fair).total).toBe(24000 + 48000 + 2200 + 1600)
  })
  it('charges the rest of the lock-in and the deposit in the rough sample', () => {
    expect(leaveCost(rough, 4, true)).toMatchObject({ total: 7 * 32000 + 320000, depositBack: 0, assumed: false })
    expect(leaveCost(rough, 11, true)).toMatchObject({ total: 32000 + 6000, depositBack: 320000 - 38000 })
  })
  it('charges one month in the fair sample, then nothing', () => {
    expect(leaveCost(fair, 2, true).total).toBe(24000)
    expect(leaveCost(fair, 3, true)).toMatchObject({ total: 0, depositBack: 48000 })
    expect(leaveCost(fair, 5, false).total).toBe(24000)
  })
})

describe('shared files', () => {
  it('expected.json is what this engine says today', () => {
    const saved = JSON.parse(readFileSync(new URL('expected.json', shared), 'utf8')) as unknown
    expect(JSON.parse(JSON.stringify(answers()))).toEqual(saved)
  })
  it('the copy in the Python package is identical', () => {
    const copy = new URL('../../backend/room_engine/shared/', import.meta.url)
    if (!existsSync(copy)) return
    for (const name of readdirSync(shared)) expect(readFileSync(new URL(name, copy), 'utf8') === readFileSync(new URL(name, shared), 'utf8'), name).toBe(true)
  })
  it('every rule cites sources that exist and never calls a term illegal', () => {
    const all = JSON.stringify(rules)
    expect(all).not.toMatch(/illegal|unlawful|\u2014/i)
    for (const r of rules.rules) for (const s of r.sources) expect(Object.keys(rules.sources)).toContain(s)
  })
  it('mentions the Model Tenancy Act only with its limit', () => {
    const texts = [...rules.rules.map((r) => r.practice), ...rules.subjects.map((s) => s.missing.practice)]
    for (const t of texts) if (t.includes('Model Tenancy Act')) expect(t).toMatch(/where a state has adopted it/)
  })
})
