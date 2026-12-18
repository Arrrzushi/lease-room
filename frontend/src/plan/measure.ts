let context: CanvasRenderingContext2D | null | undefined
const cache = new Map<string, number>()

export function measure(text: string, font: string): number {
  const key = `${font}|${text}`
  const known = cache.get(key)
  if (known !== undefined) return known
  if (context === undefined) context = document.createElement('canvas').getContext('2d')
  let w = text.length * 8
  if (context) {
    context.font = font
    w = context.measureText(text).width
  }
  if (cache.size > 800) cache.clear()
  cache.set(key, w)
  return w
}

/** Widths measured with a fallback font are wrong once the real one arrives. */
export const forgetWidths = () => cache.clear()

/** Breaks text into lines no wider than max. */
export function wrap(text: string, max: number, font: string): string[] {
  const out: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && measure(next, font) > max) {
      out.push(line)
      line = word
    } else line = next
  }
  if (line) out.push(line)
  return out
}
