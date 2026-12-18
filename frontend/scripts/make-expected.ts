// Writes what the TypeScript engine says about each fixture to expected.json.
// The Python tests compare their own answers with this file. Run: npm run fixtures
import { readFileSync, writeFileSync } from 'node:fs'
import { leaveCost, moveInCost, readText } from '../src/engine/engine'

export interface Fixture {
  name: string
  sample?: string
  text?: string
  truth: { numbers: Record<string, number>; verdicts: Record<string, string>; looksLikeLease?: boolean; absent?: string[] }
}

const shared = new URL('../src/shared/', import.meta.url)

export const fixtures = JSON.parse(readFileSync(new URL('fixtures.json', shared), 'utf8')) as Fixture[]
export const textOf = (f: Fixture) => (f.sample ? readFileSync(new URL(f.sample, shared), 'utf8') : (f.text ?? ''))

export function answers() {
  return fixtures.map((f) => {
    const { clauses, reading } = readText(textOf(f))
    const leave = [1, 4, 8, 11].flatMap((month) => [true, false].map((notice) => ({ month, notice, ...leaveCost(reading.numbers, month, notice) })))
    return { name: f.name, clauses, reading, moveIn: moveInCost(reading.numbers), leave }
  })
}

export const write = () => writeFileSync(new URL('expected.json', shared), `${JSON.stringify(answers(), null, 1)}\n`)
