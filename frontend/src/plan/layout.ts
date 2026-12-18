/**
 * Turns room weights into a floor plan.
 *
 * Rooms stand in a pinwheel round a central hall: the top row runs to the right hand column, the column runs
 * down to the bottom row, and so on round. That closes every corner with shared walls, gives each room an area
 * equal to its weight, and leaves every room with a wall on the hall for its door.
 *
 * arrange() searches for a good order once per agreement. solve() turns an order and the weights into geometry,
 * so after an edit the same order is solved again and the walls slide instead of shuffling.
 */

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export type Side = 'top' | 'right' | 'bottom' | 'left'

export interface Doorway {
  side: Side
  /** Start of the opening along the hall wall, and its width. */
  at: number
  width: number
  /** The fixed coordinate of the wall. */
  line: number
  /** True when the hinge is at the start of the opening. */
  hingeAtStart: boolean
}

export interface PlanRoom {
  id: string
  rect: Rect
  door: Doorway
}

export interface Plan {
  rooms: PlanRoom[]
  hall: Rect
  /** The short passage from the hall to the front door. */
  passage: Rect
  bounds: Rect
}

export interface Order {
  top: string[]
  right: string[]
  bottom: string[]
  left: string[]
  /** How many bottom rooms stand to the right of the front door. */
  entry: number
  /** Share of the plan given to the hall. */
  hallShare: number
}

export interface LayoutOptions {
  width: number
  height: number
  doorWidth: number
  passageWidth: number
  /** Hall sizes to try, as shares of the plan. */
  hallShares: number[]
  /** The narrowest a room may be and still hold its label. */
  minWidth: number
  minHeight: number
}

const SIDES: Side[] = ['top', 'right', 'bottom', 'left']

/** How far the outer wall steps out for a large room or in for a small one. Anything less than this looks like a slip. */
const STEP = 0.36

function stepsOf(ids: string[], weights: Record<string, number>): number[] {
  const mean = ids.reduce((t, id) => t + weights[id], 0) / ids.length
  return ids.map((id) => (ids.length === 1 ? 0 : weights[id] > mean * 1.14 ? STEP : weights[id] < mean * 0.84 ? -STEP : 0))
}

/** The depth that lets rooms of these areas, each stepped in or out, fill a run of wall exactly. */
function depthFor(areas: number[], steps: number[], length: number): number {
  // Newton's method. The sum falls steadily as the depth grows, so a few steps are plenty.
  let depth = Math.max(areas.reduce((a, b) => a + b, 0) / length, STEP * 1.5)
  for (let i = 0; i < 5; i++) {
    let sum = -length
    let slope = 0
    for (let k = 0; k < areas.length; k++) {
      const d = depth + steps[k]
      sum += areas[k] / d
      slope -= areas[k] / (d * d)
    }
    depth = Math.max(depth - sum / slope, STEP * 1.2)
  }
  return depth
}

export function solve(order: Order, weights: Record<string, number>, o: LayoutOptions): Plan {
  const { width: W, height: H } = o
  const sum = (ids: string[]) => ids.reduce((t, id) => t + weights[id], 0)
  const all = sum(SIDES.flatMap((s) => order[s]))
  const t = { top: H * 0.3, right: W * 0.25, bottom: H * 0.3, left: W * 0.25 }
  const steps = { top: stepsOf(order.top, weights), right: stepsOf(order.right, weights), bottom: stepsOf(order.bottom, weights), left: stepsOf(order.left, weights) }
  const runs = () => ({
    top: Math.max(W - t.right, W * 0.2),
    right: Math.max(H - t.bottom, H * 0.2),
    bottom: Math.max(W - t.left - o.passageWidth, W * 0.2),
    left: Math.max(H - t.top, H * 0.2),
  })
  let unit = 0
  for (let i = 0; i < 22; i++) {
    unit = (W * H * (1 - order.hallShare) - o.passageWidth * t.bottom) / all
    const length = runs()
    for (const s of SIDES) {
      const next = order[s].length ? depthFor(order[s].map((id) => weights[id] * unit), steps[s], length[s]) : 0
      t[s] += (next - t[s]) * 0.7
    }
  }
  // Make the runs add up exactly at these depths.
  const length = runs()

  const hall: Rect = { x: t.left, y: t.top, w: W - t.left - t.right, h: H - t.top - t.bottom }
  const rooms: PlanRoom[] = []
  let passage: Rect = { x: hall.x, y: hall.y + hall.h, w: o.passageWidth, h: t.bottom }

  for (const side of SIDES) {
    const ids = order[side]
    if (ids.length === 0) continue
    const raw = ids.map((id, i) => (weights[id] * unit) / (t[side] + steps[side][i]))
    const total = raw.reduce((a, b) => a + b, 0)
    let run = 0
    ids.forEach((id, i) => {
      if (side === 'bottom' && i === order.entry) {
        passage = { x: W - run - o.passageWidth, y: H - t.bottom, w: o.passageWidth, h: t.bottom }
        run += o.passageWidth
      }
      const along = (raw[i] / total) * length[side]
      const deep = (weights[id] * unit) / along
      let rect: Rect
      if (side === 'top') rect = { x: run, y: t.top - deep, w: along, h: deep }
      else if (side === 'right') rect = { x: W - t.right, y: run, w: deep, h: along }
      else if (side === 'bottom') rect = { x: W - run - along, y: H - t.bottom, w: along, h: deep }
      else rect = { x: t.left - deep, y: H - run - along, w: deep, h: along }
      run += along
      rooms.push({ id, rect, door: doorway(side, rect, hall, o) })
    })
    if (side === 'bottom' && order.entry >= ids.length) {
      passage = { x: W - run - o.passageWidth, y: H - t.bottom, w: o.passageWidth, h: t.bottom }
    }
  }

  const x0 = Math.min(...rooms.map((r) => r.rect.x))
  const y0 = Math.min(...rooms.map((r) => r.rect.y))
  const x1 = Math.max(...rooms.map((r) => r.rect.x + r.rect.w))
  const y1 = Math.max(...rooms.map((r) => r.rect.y + r.rect.h))
  passage.h = t.bottom
  return { rooms, hall, passage, bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } }
}

function overlap(side: Side, r: Rect, hall: Rect): [number, number] {
  return side === 'top' || side === 'bottom'
    ? [Math.max(r.x, hall.x), Math.min(r.x + r.w, hall.x + hall.w)]
    : [Math.max(r.y, hall.y), Math.min(r.y + r.h, hall.y + hall.h)]
}

/** Labels sit in the top left of a room, so doors stand away from that corner. */
function doorway(side: Side, r: Rect, hall: Rect, o: LayoutOptions): Doorway {
  const [from, to] = overlap(side, r, hall)
  const room = to - from
  const width = Math.min(o.doorWidth, Math.max(room - 0.1, o.doorWidth * 0.5))
  const margin = Math.max(0, Math.min(o.doorWidth * (side === 'left' || side === 'right' ? 0.18 : 0.42), (room - width) / 2))
  const atEnd = side !== 'top'
  return {
    side,
    at: atEnd ? to - margin - width : from + margin,
    width,
    line: side === 'top' ? hall.y : side === 'bottom' ? hall.y + hall.h : side === 'left' ? hall.x : hall.x + hall.w,
    hingeAtStart: !atEnd,
  }
}

/** Lower is better. */
export function faults(plan: Plan, o: LayoutOptions): number {
  let cost = 0
  for (const { id, rect: r, door } of plan.rooms) {
    const ratio = Math.max(r.w / r.h, r.h / r.w)
    cost += Math.max(0, ratio - 1.3) ** 2 * 3
    cost += Math.max(0, ratio - 1.9) * 8
    cost += Math.max(0, o.minWidth - r.w) * 40 + Math.max(0, o.minHeight - r.h) * 40
    const [a, b] = overlap(door.side, r, plan.hall)
    cost += Math.max(0, o.doorWidth * 1.5 - (b - a)) * 60
    // You hand over the deposit on the way in and the keys on the way out.
    if (id === 'deposit' || id === 'handover') {
      const dx = r.x + r.w / 2 - (plan.passage.x + plan.passage.w / 2)
      const dy = r.y + r.h / 2 - (plan.passage.y + plan.passage.h)
      cost += (Math.hypot(dx, dy) / Math.hypot(o.width, o.height)) * 0.8
    }
  }
  const { hall, passage } = plan
  const ratio = Math.max(hall.w / hall.h, hall.h / hall.w)
  cost += Math.max(0, ratio - 1.7) * 6
  cost += Math.max(0, o.doorWidth * 1.9 - Math.min(hall.w, hall.h)) * 30
  if (passage.x < hall.x - 1e-6 || passage.x + passage.w > hall.x + hall.w + 1e-6) cost += 100
  return cost
}

/** Beside the hall a label stands above the door, so those rooms need the height for both. */
function crowding(plan: Plan, o: LayoutOptions): number {
  return plan.rooms.reduce((t, { rect, door }) => (door.side === 'left' || door.side === 'right' ? t + Math.max(0, o.doorWidth * 1.45 - (door.at - rect.y)) * 14 : t), 0)
}

function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = Math.imul(s ^ (s >>> 15), 1 | s)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

const copy = (o: Order): Order => ({ top: [...o.top], right: [...o.right], bottom: [...o.bottom], left: [...o.left], entry: o.entry, hallShare: o.hallShare })

/** Finds an order with well-shaped rooms. The same weights always give the same plan. */
export function arrange(weights: Record<string, number>, o: LayoutOptions): Order {
  const ids = Object.keys(weights)
  const next = random(ids.reduce((t, id) => t + Math.round(weights[id] * 100), ids.length))
  const pick = (n: number) => Math.floor(next() * n)
  const wide = o.width > o.height
  const counts = wide ? [[3, 2, 2, 2], [2, 2, 3, 2]] : [[1, 4, 1, 3], [1, 3, 1, 4]]
  const starts = o.hallShares.flatMap((hallShare) => counts.map((sizes) => ({ hallShare, sizes })))

  let best: Order | null = null
  let bestCost = Infinity
  for (const { hallShare, sizes } of starts) {
    const bag = [...ids]
    for (let i = bag.length - 1; i > 0; i--) {
      const j = pick(i + 1)
      ;[bag[i], bag[j]] = [bag[j], bag[i]]
    }
    let current: Order = { top: [], right: [], bottom: [], left: [], entry: 1, hallShare }
    SIDES.forEach((s, i) => (current[s] = bag.splice(0, sizes[i])))
    for (const id of bag) current.top.push(id)
    // A larger hall is easier to fit doors to, so it has to earn its size.
    const judge = (order: Order) => {
      const plan = solve(order, weights, o)
      return faults(plan, o) + crowding(plan, o) + order.hallShare * 40
    }
    let cost = judge(current)
    for (let step = 0, heat = 4; step < 600; step++, heat *= 0.99) {
      const trial = copy(current)
      const a = SIDES[pick(4)]
      const b = SIDES[pick(4)]
      const i = pick(trial[a].length)
      if (next() < 0.12) trial.entry = pick(trial.bottom.length + 1)
      else if (next() < 0.25 && trial[a].length > 1) trial[b].splice(pick(trial[b].length + 1), 0, ...trial[a].splice(i, 1))
      else {
        const j = pick(trial[b].length)
        ;[trial[a][i], trial[b][j]] = [trial[b][j], trial[a][i]]
      }
      const trialCost = judge(trial)
      if (trialCost < cost || next() < Math.exp((cost - trialCost) / heat)) {
        current = trial
        cost = trialCost
      }
      if (cost < bestCost) {
        bestCost = cost
        best = copy(current)
      }
    }
  }
  return best as Order
}

/** In between two plans with the same order. Shared walls stay shared all the way. */
export function between(a: Plan, b: Plan, t: number): Plan {
  if (t <= 0) return a
  if (t >= 1) return b
  const n = (x: number, y: number) => x + (y - x) * t
  const rect = (x: Rect, y: Rect): Rect => ({ x: n(x.x, y.x), y: n(x.y, y.y), w: n(x.w, y.w), h: n(x.h, y.h) })
  return {
    hall: rect(a.hall, b.hall),
    passage: rect(a.passage, b.passage),
    bounds: rect(a.bounds, b.bounds),
    rooms: a.rooms.map((r, i) => {
      const to = b.rooms[i]
      return {
        id: r.id,
        rect: rect(r.rect, to.rect),
        door: { ...to.door, at: n(r.door.at, to.door.at), width: n(r.door.width, to.door.width), line: n(r.door.line, to.door.line) },
      }
    }),
  }
}

export interface Wall {
  x1: number
  y1: number
  x2: number
  y2: number
  outer: boolean
  /** Walls of a room the agreement never built. */
  dashed: boolean
  /** Ends that meet another wall, as opposed to a doorway. */
  join1: boolean
  join2: boolean
}

/** Every wall once, found by looking at which rooms lie on either side, with the doorways cut out. */
export function walls(plan: Plan, missing: ReadonlySet<string>): Wall[] {
  const cells: { id: string; rect: Rect }[] = [...plan.rooms, { id: 'hall', rect: plan.hall }, { id: 'hall', rect: plan.passage }]
  const cuts = (pick: (r: Rect) => [number, number]) => {
    const v = cells.flatMap((c) => pick(c.rect)).sort((a, b) => a - b)
    return v.filter((x, i) => i === 0 || x - v[i - 1] > 1e-4)
  }
  const xs = cuts((r) => [r.x, r.x + r.w])
  const ys = cuts((r) => [r.y, r.y + r.h])
  const at = (x: number, y: number) => cells.find(({ rect: r }) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h)?.id ?? null
  const grid = ys.slice(0, -1).map((y, j) => xs.slice(0, -1).map((x, i) => at((x + xs[i + 1]) / 2, (y + ys[j + 1]) / 2)))

  const out: Wall[] = []
  const classify = (a: string | null, b: string | null) => {
    if (a === b) return null
    const gone = (s: string | null) => s === null || missing.has(s)
    const dashed = gone(a) && gone(b)
    return { outer: a === null || b === null || missing.has(a) || missing.has(b), dashed }
  }
  type Edge = { from: number; to: number; outer: boolean; dashed: boolean }
  const scan = (lines: number[], steps: number[], sides: (l: number, s: number) => [string | null, string | null], openings: (l: number) => [number, number][], push: (line: number, e: Edge, j1: boolean, j2: boolean) => void) => {
    lines.forEach((line, l) => {
      let run: Edge | null = null
      const done: Edge[] = []
      for (let s = 0; s < steps.length - 1; s++) {
        const [a, b] = sides(l, s)
        const kind = classify(a, b)
        if (run && kind && run.outer === kind.outer && run.dashed === kind.dashed) run.to = steps[s + 1]
        else {
          if (run) done.push(run)
          run = kind ? { from: steps[s], to: steps[s + 1], ...kind } : null
        }
      }
      if (run) done.push(run)
      const holes = openings(line).sort((a, b) => a[0] - b[0])
      for (const e of done) {
        let from = e.from
        let joined = true
        for (const [a, b] of holes) {
          if (b <= from + 1e-4 || a >= e.to - 1e-4) continue
          if (a > from + 1e-4) push(line, { ...e, from, to: a }, joined, false)
          from = b
          joined = false
        }
        if (from < e.to - 1e-4) push(line, { ...e, from }, joined, true)
      }
    })
  }
  const opening = (horizontal: boolean) => (line: number) =>
    plan.rooms
      .filter(({ door }) => (door.side === 'top' || door.side === 'bottom') === horizontal && Math.abs(door.line - line) < 1e-3)
      .map(({ door }): [number, number] => [door.at, door.at + door.width])
  const front = plan.passage.y + plan.passage.h

  scan(ys, xs, (l, s) => [l > 0 ? grid[l - 1][s] : null, l < ys.length - 1 ? grid[l][s] : null], (line) => [...opening(true)(line), ...(Math.abs(line - front) < 1e-3 ? [[plan.passage.x + 0.04, plan.passage.x + plan.passage.w - 0.04] as [number, number]] : [])], (y, e, join1, join2) =>
    out.push({ x1: e.from, y1: y, x2: e.to, y2: y, outer: e.outer, dashed: e.dashed, join1, join2 }),
  )
  scan(xs, ys, (l, s) => [l > 0 ? grid[s][l - 1] : null, l < xs.length - 1 ? grid[s][l] : null], opening(false), (x, e, join1, join2) =>
    out.push({ x1: x, y1: e.from, x2: x, y2: e.to, outer: e.outer, dashed: e.dashed, join1, join2 }),
  )
  return out
}

export const WIDE: LayoutOptions = { width: 12, height: 8.8, doorWidth: 0.84, passageWidth: 1.15, hallShares: [0.21, 0.25, 0.29], minWidth: 2.1, minHeight: 1.8 }
export const TALL: LayoutOptions = { width: 8, height: 12.6, doorWidth: 0.86, passageWidth: 1.2, hallShares: [0.18, 0.21, 0.24], minWidth: 2.4, minHeight: 1.9 }
