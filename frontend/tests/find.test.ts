import { describe, expect, it } from 'vitest'
import { readText } from '../src/engine/engine'
import { findInAgreement, QUESTIONS } from '../src/engine/find'
import { linesOf } from '../src/lib/readFile'
import rough from '../src/shared/sample-rough.txt?raw'

const { clauses, reading } = readText(rough)
const ask = (q: string) => findInAgreement(q, clauses, reading)

describe('asking in the browser', () => {
  it.each([
    [QUESTIONS[0], 'house', '7'],
    [QUESTIONS[1], 'repairs', '6'],
    [QUESTIONS[2], 'lockin', '4'],
    [QUESTIONS[3], 'deposit', '3'],
    ['Can the landlord walk in without telling me?', 'entry', '8'],
  ])('%s', (q, room, clause) => {
    const found = ask(q)
    expect(found.room?.id).toBe(room)
    expect(found.quotes[0].clause.number).toBe(clause)
  })

  it('quotes only words that are in the agreement', () => {
    for (const q of QUESTIONS) for (const { clause, sentence } of ask(q).quotes) expect(clause.text).toContain(sentence)
  })

  it('names the empty room when the agreement is silent', () => {
    const found = ask('Is the electricity bill included?')
    expect(found.room?.id).toBe('bills')
    expect(found.room?.verdict).toBe('missing')
  })

  it('finds nothing when nothing matches', () => {
    expect(ask('zebra xylophone')).toEqual({ room: null, quotes: [] })
  })
})

describe('lines of a PDF page', () => {
  const at = (str: string, y: number, height = 10) => ({ str, transform: [1, 0, 0, 1, 0, y], height })
  it('joins pieces on one line and keeps gaps between paragraphs', () => {
    expect(linesOf([at('1. Re', 700), at('nt', 700), at('is due', 688), at('2. Notice', 650)])).toBe('1. Rent\nis due\n\n2. Notice')
  })
})
