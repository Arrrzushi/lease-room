import { describe, expect, it } from 'vitest'
import { readText } from '../src/engine/engine'
import { arrange, solve, TALL, WIDE } from '../src/plan/layout'
import fair from '../src/shared/sample-fair.txt?raw'
import rough from '../src/shared/sample-rough.txt?raw'

/** A side room needs its name and two lines of text above the door. */
describe.each([
  ['wide', WIDE, 1.15],
  ['tall', TALL, 1.2],
] as const)('labels on the %s plan', (_, options, needed) => {
  it.each([
    ['rough', rough],
    ['fair', fair],
  ])('stay clear of the doors in the %s sample', (_name, text) => {
    const weights = Object.fromEntries(readText(text).reading.rooms.map((r) => [r.id, r.weight]))
    for (const { id, rect, door } of solve(arrange(weights, options), weights, options).rooms)
      if (door.side === 'right') expect(door.at - rect.y, id).toBeGreaterThan(needed)
  })
})
