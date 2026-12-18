export type TokenKind = 'money' | 'months' | 'days' | 'percent'

export interface Token {
  start: number
  end: number
  value: number
}

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, 'twenty-one': 21, 'twenty-four': 24, 'twenty four': 24, thirty: 30, 'thirty-six': 36, 'thirty six': 36, 'forty-five': 45, 'forty five': 45, 'forty-eight': 48, 'forty eight': 48, forty: 40, fifty: 50, sixty: 60, ninety: 90,
}
const WORD = Object.keys(WORDS)
  .sort((a, b) => b.length - a.length)
  .join('|')

const MONEY = /(?:\u20b9|\brs|\binr|\brupees)\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(lakhs?|lacs?|crores?|k)\b)?|\b(\d[\d,]*)\s*\/-|\b(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?)\b/g
const DURATION = new RegExp(
  `\\b(\\d{1,3}(?:\\.\\d)?|${WORD})\\s*(?:\\((?:\\d{1,3}|${WORD})\\)\\s*)?(?:full |clear |calendar |english |complete |working )?(months?|days?|weeks?|years?|hours?)\\b`,
  'g',
)
const PERCENT = /\b(\d{1,3}(?:\.\d+)?)\s*(?:%|per ?cent\b)/g

function scale(unit: string | undefined): number {
  if (!unit) return 1
  if (unit.startsWith('l')) return 100000
  if (unit.startsWith('c')) return 10000000
  return 1000
}

const digits = (s: string) => Number(s.replace(/,/g, ''))

export function round(value: number, places = 0): number {
  const f = 10 ** places
  return Math.floor(value * f + 0.5 + 1e-9) / f
}

/** Finds amounts, durations or percentages in text that has been through matchable(). */
export function tokens(text: string, kind: TokenKind): Token[] {
  const out: Token[] = []
  if (kind === 'money') {
    for (const m of text.matchAll(MONEY)) {
      const value = m[1] ? digits(m[1]) * scale(m[2]) : m[3] ? digits(m[3]) : digits(m[4]) * scale(m[5])
      out.push({ start: m.index, end: m.index + m[0].length, value: round(value) })
    }
    return out
  }
  if (kind === 'percent') {
    for (const m of text.matchAll(PERCENT)) out.push({ start: m.index, end: m.index + m[0].length, value: Number(m[1]) })
    return out
  }
  for (const m of text.matchAll(DURATION)) {
    const n = WORDS[m[1]] ?? Number(m[1])
    const unit = m[2][0] === 'm' ? 30 : m[2][0] === 'd' ? 1 : m[2][0] === 'w' ? 7 : m[2][0] === 'y' ? 360 : 1 / 24
    const value = kind === 'days' ? n * unit : (n * unit) / 30
    out.push({ start: m.index, end: m.index + m[0].length, value: round(value, 2) })
  }
  return out
}

/** 320000 becomes ₹3,20,000. */
export function rupees(value: number): string {
  const s = String(round(Math.abs(value)))
  const head = s.slice(0, -3)
  const grouped = head ? `${head.replace(/\B(?=(\d{2})+$)/g, ',')},${s.slice(-3)}` : s
  return `${value < 0 ? '-' : ''}\u20b9${grouped}`
}

const plain = (n: number) => String(round(n, 1))

export function duration(months: number, hindi = false): string {
  if (months < 1) return days(round(months * 30), hindi)
  if (hindi) return `${plain(months)} ${months === 1 ? 'महीना' : 'महीने'}`
  return `${plain(months)} ${months === 1 ? 'month' : 'months'}`
}

export function days(n: number, hindi = false): string {
  if (hindi) return `${plain(n)} दिन`
  return `${plain(n)} ${n === 1 ? 'day' : 'days'}`
}

export const percent = (n: number) => `${plain(n)}%`
