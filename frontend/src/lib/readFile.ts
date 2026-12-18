import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

/** A problem the reader can do something about. The message is shown as it is. */
export class CannotRead extends Error {}

const MAX_MB = 20

export const ACCEPT = '.pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain'

/** Turns a file into plain text, here in the browser. */
export async function readFile(file: File, progress: (note: string) => void): Promise<string> {
  const name = file.name.toLowerCase()
  if (file.size > MAX_MB * 1024 * 1024) throw new CannotRead(`This file is larger than ${MAX_MB} MB. An agreement is usually much smaller. Try exporting it again, or paste the text.`)
  if (file.size === 0) throw new CannotRead('This file is empty. Choose another one, or paste the text.')
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return readPdf(file, progress)
  if (name.endsWith('.docx')) return readDocx(file)
  if (name.endsWith('.doc')) throw new CannotRead('This is an old Word file (.doc). Open it, save it as .docx or PDF, and choose it again.')
  if (/\.(?:jpe?g|png|heic|webp|tiff?)$/.test(name) || file.type.startsWith('image/')) throw new CannotRead('This is a photo, and Room cannot read words inside a picture. Paste the text, or ask the owner for the typed file.')
  if (name.endsWith('.txt') || name.endsWith('.md') || file.type.startsWith('text/')) return file.text()
  throw new CannotRead('Room reads PDF, Word (.docx) and plain text files. This is something else.')
}

async function readPdf(file: File, progress: (note: string) => void): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  let doc
  try {
    doc = await task.promise
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException') throw new CannotRead('This PDF is locked with a password. Save a copy without the password and choose it again.')
    throw new CannotRead('This PDF will not open. It may be damaged. Try downloading it again, or paste the text.')
  }
  const pages: string[] = []
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      progress(`Reading page ${n} of ${doc.numPages}…`)
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      pages.push(linesOf(content.items.filter((i) => 'str' in i)))
    }
  } finally {
    await task.destroy()
  }
  const text = pages.join('\n').trim()
  if (text.replace(/\s/g, '').length < 40 * doc.numPages) {
    throw new CannotRead('This PDF is a scan, so there is no text in it to read, only pictures of pages. Paste the text, or ask the owner for the typed file.')
  }
  return text
}

interface Item {
  str: string
  transform: number[]
  height: number
}

/** Puts the pieces of a PDF page back into lines, with a blank line where the page has a gap. */
export function linesOf(items: Item[]): string {
  let out = ''
  let y: number | null = null
  let height = 10
  let right = ''
  for (const item of items) {
    if (!item.str) continue
    const at = item.transform[5]
    if (y !== null && Math.abs(at - y) > height * 0.5) {
      out += `${right}${y - at > height * 2.1 ? '\n\n' : '\n'}`
      right = item.str
    } else right += item.str
    y = at
    if (item.height > 0) height = item.height
  }
  return out + right
}

async function readDocx(file: File): Promise<string> {
  const mammoth = await import('mammoth')
  let text: string
  try {
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value
  } catch {
    throw new CannotRead('This Word file will not open. It may be damaged. Save it again, or paste the text.')
  }
  if (text.trim().length < 40) throw new CannotRead('There is almost no text in this Word file. If the pages are pictures, paste the text instead.')
  return text
}
