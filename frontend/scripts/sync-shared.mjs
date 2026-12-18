// Copies the shared rules, samples and fixtures into the Python package.
// frontend/src/shared is the copy to edit. A test on each side fails if the two drift apart.
import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const from = fileURLToPath(new URL('../src/shared', import.meta.url))
const to = fileURLToPath(new URL('../../backend/room_engine/shared', import.meta.url))
cpSync(from, to, { recursive: true })
console.log(`Copied ${from} to ${to}`)
