import type { ReactNode } from 'react'
import type { SubjectId } from '../engine/types'

/*
 * Furniture seen from above, all in one hand: white shapes, black line, rounded joins.
 * Each piece is drawn in its own box in plan units and stands with its back to the bottom edge.
 */

interface Piece {
  w: number
  h: number
  draw: ReactNode
}

const r = (x: number, y: number, w: number, h: number, rx = 0.06, key?: string) => <rect key={key} x={x} y={y} width={w} height={h} rx={rx} />
const c = (cx: number, cy: number, rad: number, key?: string | number) => <circle key={key} cx={cx} cy={cy} r={rad} />
const line = (d: string) => <path d={d} fill="none" />

const coin = (x: number, y: number, s = 0.17) => (
  <g key={`${x}-${y}`}>
    {c(x, y, s)}
    {c(x, y, s * 0.58)}
  </g>
)

export const FURNITURE: Record<SubjectId, Piece> = {
  // A trunk with two straps and a clasp, and the coins that go in it.
  deposit: {
    w: 2.3,
    h: 1.2,
    draw: (
      <>
        {r(0.7, 0.2, 1.6, 1, 0.1)}
        {line('M0.7 0.42H2.3')}
        {r(1, 0.2, 0.16, 1, 0)}
        {r(1.84, 0.2, 0.16, 1, 0)}
        {r(1.36, 0.06, 0.28, 0.24, 0.06)}
        {coin(0.22, 0.98, 0.2)}
        {coin(0.44, 0.66, 0.2)}
        {coin(0.17, 0.5, 0.17)}
      </>
    ),
  },
  // A table laid for four.
  rent: {
    w: 1.9,
    h: 1.9,
    draw: (
      <>
        {r(0.68, 0, 0.54, 0.42, 0.14)}
        {r(0.68, 1.48, 0.54, 0.42, 0.14)}
        {r(0, 0.68, 0.42, 0.54, 0.14)}
        {r(1.48, 0.68, 0.42, 0.54, 0.14)}
        {c(0.95, 0.95, 0.62)}
        {c(0.95, 0.64, 0.14)}
        {c(0.95, 1.26, 0.14)}
        {c(0.64, 0.95, 0.14)}
        {c(1.26, 0.95, 0.14)}
      </>
    ),
  },
  // A double bed with the cover turned down.
  lockin: {
    w: 1.95,
    h: 2.1,
    draw: (
      <>
        {r(0.2, 0, 1.55, 2.1, 0.08)}
        {r(0.32, 1.6, 0.58, 0.36, 0.12)}
        {r(1.05, 1.6, 0.58, 0.36, 0.12)}
        {line('M0.2 1.42H1.75M0.2 1.12H1.75')}
        {line('M0.2 0.5L0.78 0')}
        {r(-0.22, 1.66, 0.36, 0.44, 0.05)}
        {c(-0.04, 1.88, 0.1)}
      </>
    ),
  },
  // A writing desk, a chair and the letter.
  notice: {
    w: 1.9,
    h: 1.35,
    draw: (
      <>
        {r(0, 0.6, 1.9, 0.75, 0.04)}
        <path d="M0.6 0.46V0.3A0.35 0.3 0 0 1 1.3 0.3V0.46Z" />
        {r(0.62, 0.38, 0.66, 0.4, 0.1)}
        <g transform="rotate(-8 0.5 1)">
          {r(0.2, 0.86, 0.56, 0.36, 0.02)}
          {line('M0.2 0.86L0.48 1.06L0.76 0.86')}
        </g>
        {c(1.6, 1.1, 0.15)}
        {line('M1.6 0.95V0.78')}
      </>
    ),
  },
  // A bath with its tap, and a basin.
  repairs: {
    w: 2.25,
    h: 1.15,
    draw: (
      <>
        {r(0, 0.35, 1.55, 0.8, 0.08)}
        <rect x={0.12} y={0.46} width={1.31} height={0.58} rx={0.28} />
        {c(0.36, 0.75, 0.06)}
        {line('M1.34 0.75H1.16M1.34 0.6V0.9')}
        {r(1.72, 0.62, 0.53, 0.53, 0.06)}
        <ellipse cx={1.985} cy={0.84} rx={0.19} ry={0.15} />
        {line('M1.985 1.1V0.92')}
      </>
    ),
  },
  // A sofa, a rug and a low table.
  house: {
    w: 2.1,
    h: 1.5,
    draw: (
      <>
        <circle cx={1.05} cy={0.55} r={0.55} fill="none" strokeDasharray="0.1 0.08" />
        {c(1.05, 0.46, 0.28)}
        {r(0, 0.8, 2.1, 0.7, 0.12)}
        {r(0.2, 0.72, 0.57, 0.52, 0.08)}
        {r(0.77, 0.72, 0.57, 0.52, 0.08)}
        {r(1.34, 0.72, 0.57, 0.52, 0.08)}
      </>
    ),
  },
  // A key on the console by the door, and two pairs of shoes.
  entry: {
    w: 1.75,
    h: 1.2,
    draw: (
      <>
        {r(0, 0.62, 1.75, 0.58, 0.04)}
        {c(0.42, 0.91, 0.17)}
        {c(0.42, 0.91, 0.07)}
        <path d="M0.59 0.86H1.34V1.06H1.24V0.96H1.14V1.04H1.04V0.96H0.59Z" />
        {[0.3, 0.52, 0.98, 1.2].map((x) => (
          <rect key={x} x={x} y={0.08} width={0.17} height={0.42} rx={0.085} />
        ))}
      </>
    ),
  },
  // Four burners and a sink.
  bills: {
    w: 2.15,
    h: 0.78,
    draw: (
      <>
        {r(0, 0, 2.15, 0.78, 0.03)}
        {r(0.1, 0.1, 0.82, 0.58, 0.04)}
        {[0.31, 0.71].flatMap((x) => [0.25, 0.53].map((y) => c(x, y, 0.115, `${x}${y}`)))}
        {r(1.16, 0.14, 0.84, 0.5, 0.08)}
        {line('M1.58 0.72V0.44')}
        {c(1.58, 0.36, 0.05)}
      </>
    ),
  },
  // Moving boxes, taped shut.
  handover: {
    w: 1.95,
    h: 1.3,
    draw: (
      <>
        {r(0, 0.42, 0.95, 0.88, 0.02)}
        {line('M0 0.82H0.95M0 0.9H0.95')}
        <g transform="rotate(9 1.45 0.85)">
          {r(1.08, 0.5, 0.78, 0.78, 0.02)}
          {line('M1.43 0.5V1.28M1.51 0.5V1.28')}
        </g>
        <g transform="rotate(-12 0.95 0.3)">
          {r(0.68, 0.02, 0.56, 0.46, 0.02)}
          {line('M0.68 0.25H1.24')}
        </g>
      </>
    ),
  },
}
