// The dashboard's Notes panel: a to-do list of bullets and sub-bullets that
// can be checked off. Kept outside the repo (which is public) in
// C:\ProgramData\homestation\notes.json, next to hub-api's .env; NOTES_FILE
// overrides the path.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const FILE = () => process.env.NOTES_FILE || join(process.env.ProgramData || 'C:\\ProgramData', 'homestation', 'notes.json')

const MAX_ITEMS = 500
const MAX_TEXT = 500

export async function readNotes() {
  try {
    const data = JSON.parse(await readFile(FILE(), 'utf8'))
    return { items: Array.isArray(data.items) ? data.items : [] }
  } catch (err) {
    if (err.code === 'ENOENT') return { items: [] }
    throw err
  }
}

function clean(items) {
  if (!Array.isArray(items) || items.length > MAX_ITEMS) throw Object.assign(new Error('bad notes'), { status: 400 })
  return items.map((it, i) => {
    if (!it || typeof it.id !== 'string' || typeof it.text !== 'string') throw Object.assign(new Error('bad note'), { status: 400 })
    return {
      id: it.id.slice(0, 40),
      text: it.text.slice(0, MAX_TEXT),
      done: !!it.done,
      // Sub-bullets only one level deep, and never as the first line.
      indent: i > 0 && it.indent === 1 ? 1 : 0,
    }
  })
}

// Whole-list saves, one at a time, through a temp file + rename so a crash
// mid-write can't leave a half-written file.
let queue = Promise.resolve()
export function saveNotes(items) {
  const cleaned = clean(items)
  const run = queue.then(async () => {
    await mkdir(dirname(FILE()), { recursive: true })
    const tmp = `${FILE()}.tmp`
    await writeFile(tmp, JSON.stringify({ items: cleaned }, null, 2) + '\n', 'utf8')
    await rename(tmp, FILE())
    return { items: cleaned }
  })
  queue = run.catch(() => {})
  return run
}
