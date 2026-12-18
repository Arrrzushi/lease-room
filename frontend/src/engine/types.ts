export type SubjectId =
  | 'deposit'
  | 'rent'
  | 'lockin'
  | 'notice'
  | 'repairs'
  | 'house'
  | 'entry'
  | 'bills'
  | 'handover'

/** open: fair. ajar: worth asking about. shut: one-sided. missing: the agreement says nothing. */
export type Verdict = 'open' | 'ajar' | 'shut' | 'missing'

export interface Clause {
  id: string
  /** The number printed in the agreement, or an empty string. */
  number: string
  heading: string
  text: string
  kind: 'clause' | 'preamble' | 'signature'
}

export interface Place {
  clause: string
  sentence: number
}

export interface Fact extends Place {
  value: number
}

export interface Finding {
  id: string
  verdict: 'ajar' | 'shut'
  weight: number
  evidence: Place[]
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
  fix: { mode: 'replace' | 'append'; text: string }
}

export interface Room {
  id: SubjectId
  verdict: Verdict
  weight: number
  short: string
  shortHi: string
  reading: string
  readingHi: string
  /** Clauses with at least one sentence about this subject, in reading order. */
  clauses: string[]
  main: string | null
  findings: Finding[]
}

export interface Reading {
  words: { owner: string; tenant: string }
  facts: Record<string, Fact>
  numbers: Record<string, number>
  rooms: Room[]
  /** Clauses that belong to no room. */
  other: string[]
  looksLikeLease: boolean
}

export interface CostLine {
  id: string
  amount: number
}

export interface LeaveCost {
  lines: CostLine[]
  total: number
  depositBack: number
  /** True when the agreement has a lock-in but does not say what leaving early costs. */
  assumed: boolean
}
