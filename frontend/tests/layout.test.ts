import { describe, expect, it } from 'vitest'
import { fixtures, textOf } from '../scripts/make-expected'
import { readText } from '../src/engine/engine'
import { arrange, between, faults, solve, TALL, walls, WIDE, type LayoutOptions, type Plan } from '../src/plan/layout'

const [wide, tall] = [WIDE, TALL]
const weightsOf = (i: number) => Object.fromEntries(readText(textOf(fixtures[i])).reading.rooms.map((r) => [r.id, r.weight]))
const area = (r: { w: number; h: number }) => r.w * r.h

function check(plan: Plan, weights: Record<string, number>, o: LayoutOptions) {
  const total = plan.rooms.reduce((t, r) => t + area(r.rect), 0)
  const sum = Object.values(weights).reduce((a, b) => a + b, 0)
  for (const r of plan.rooms) {
    expect(area(r.rect) / total, r.id).toBeCloseTo(weights[r.id] / sum, 6)
    expect(Math.max(r.rect.w / r.rect.h, r.rect.h / r.rect.w), r.id).toBeLessThan(3)
    expect(r.door.width, r.id).toBeGreaterThan(o.doorWidth * 0.95)
  }
  const rects = [...plan.rooms.map((r) => r.rect), plan.hall, plan.passage]
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const [a, b] = [rects[i], rects[j]]
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      expect(w > 1e-3 && h > 1e-3, `${i} overlaps ${j}`).toBe(false)
    }
}

describe.each([['wide', wide], ['tall', tall]] as const)('%s plan', (_, o) => {
  it.each([0, 1, 2, 3, 4, 5, 6])('gives fixture %i rooms with the right areas, no overlaps and a door on the hall', (i) => {
    const weights = weightsOf(i)
    const plan = solve(arrange(weights, o), weights, o)
    check(plan, weights, o)
    expect(faults(plan, o)).toBeLessThan(40)
  })
})

it('gives the same plan every time', () => {
  expect(arrange(weightsOf(0), wide)).toEqual(arrange(weightsOf(0), wide))
})

it('keeps rooms touching while walls slide', () => {
  const a = weightsOf(0)
  const order = arrange(a, wide)
  const b = { ...a, deposit: 13, lockin: 10 }
  const from = solve(order, a, wide)
  const to = solve(order, b, wide)
  const mid = between(from, to, 0.5)
  const rects = [...mid.rooms.map((r) => r.rect), mid.hall, mid.passage]
  for (const r of mid.rooms) expect(rects.some((q) => q !== r.rect && Math.abs(q.x + q.w - r.rect.x) < 1e-6) || r.rect.x <= mid.hall.x).toBe(true)
})

it('draws a missing room with dashes where nothing else stands', () => {
  const w = weightsOf(0)
  const plan = solve(arrange(w, wide), w, wide)
  const list = walls(plan, new Set(['bills']))
  expect(list.some((x) => x.dashed)).toBe(true)
  expect(list.filter((x) => !x.dashed).length).toBeGreaterThan(15)
})
