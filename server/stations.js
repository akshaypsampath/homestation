// Radio + YouTube stations for the dashboard's radio panel. They live in
// ../src/config/radio-stations.json -- in the repo, as asked, and also bundled
// into the dashboard build as the fallback list when hub-api isn't there.
//
// A YouTube station keeps `position`: the play-from point set by the panel's
// save button.

import { spawn } from 'node:child_process'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const FILE = () => process.env.STATIONS_FILE || fileURLToPath(new URL('../src/config/radio-stations.json', import.meta.url))

export async function readStations() {
  return JSON.parse(await readFile(FILE(), 'utf8'))
}

// Writes go through a temp file + rename so a crash mid-write can't leave
// half a JSON file behind. Calls are chained so two saves can't interleave.
let queue = Promise.resolve()
function update(change) {
  const run = queue.then(async () => {
    const data = await readStations()
    const result = change(data)
    const tmp = `${FILE()}.tmp`
    await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
    await rename(tmp, FILE())
    return result
  })
  queue = run.catch(() => {})
  return run
}

/** Pulls the 11-character video id out of the usual YouTube URL shapes. */
export function youTubeId(input) {
  let url
  try {
    url = new URL(String(input).trim())
  } catch {
    return null
  }
  const host = url.hostname.replace(/^www\.|^m\.|^music\./, '')
  let id = null
  if (host === 'youtu.be') id = url.pathname.slice(1)
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/)?.[1] || null
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
}

async function youTubeTitle(videoId) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`,
      { signal: AbortSignal.timeout(5000) },
    )
    if (!res.ok) return null
    return (await res.json()).title || null
  } catch {
    return null
  }
}

// --- Mirror for RadioPlayer -----------------------------------------------------
// RadioPlayer (akshaypsampath.github.io/radioplayer) can't reach hub-api, so
// after a station is added or removed the list is copied to a gist, which
// RadioPlayer reads on every load. The gist's id is in
// ../src/config/stations-mirror.json (null = no mirror). Uses the GitHub CLI's
// own sign-in (gh, run as this Windows user); GH_EXE overrides its path.
const MIRROR_FILE = fileURLToPath(new URL('../src/config/stations-mirror.json', import.meta.url))
const GH = () => process.env.GH_EXE || 'C:\\Program Files\\GitHub CLI\\gh.exe'
let mirrorTimer = null

function mirrorSoon() {
  // A burst of changes becomes one update.
  clearTimeout(mirrorTimer)
  mirrorTimer = setTimeout(() => mirror().catch((err) => console.error('[stations] mirror failed:', err.message)), 1500)
}

async function mirror() {
  const { gist } = JSON.parse(await readFile(MIRROR_FILE, 'utf8'))
  if (!gist) return
  const content = await readFile(FILE(), 'utf8')
  const body = JSON.stringify({ files: { 'radio-stations.json': { content } } })
  await new Promise((resolve, reject) => {
    const child = spawn(GH(), ['api', '-X', 'PATCH', `gists/${gist}`, '--input', '-', '--silent'], { windowsHide: true })
    let err = ''
    child.stderr.on('data', (d) => (err += d))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `gh exited ${code}`))))
    child.stdin.end(body)
  })
  console.log('[stations] mirrored to gist for RadioPlayer')
}

/** Adds a YouTube station (or returns the existing one for the same video). */
export async function addYouTube(url) {
  const videoId = youTubeId(url)
  if (!videoId) throw Object.assign(new Error('not a YouTube video link'), { status: 400 })
  const title = (await youTubeTitle(videoId)) || 'YouTube video'
  return update((data) => {
    const id = `yt-${videoId}`
    const existing = data.stations.find((s) => s.id === id)
    if (existing) return existing
    const station = { id, type: 'youtube', name: title, videoId, url: `https://www.youtube.com/watch?v=${videoId}`, position: 0 }
    data.stations.push(station)
    return station
  }).then((station) => {
    mirrorSoon()
    return station
  })
}

export async function savePosition(id, seconds) {
  const position = Math.max(0, Math.floor(Number(seconds)))
  if (!Number.isFinite(position)) throw Object.assign(new Error('bad position'), { status: 400 })
  return update((data) => {
    const station = data.stations.find((s) => s.id === id && s.type === 'youtube')
    if (!station) throw Object.assign(new Error('unknown station'), { status: 404 })
    station.position = position
    return station
  })
}

/** Removes a YouTube station (radio streams can't be removed from the dashboard). */
export async function removeStation(id) {
  return update((data) => {
    const i = data.stations.findIndex((s) => s.id === id && s.type === 'youtube')
    if (i < 0) throw Object.assign(new Error('unknown station'), { status: 404 })
    const [removed] = data.stations.splice(i, 1)
    return removed
  }).then((removed) => {
    mirrorSoon()
    return removed
  })
}
