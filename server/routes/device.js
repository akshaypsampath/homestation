// TV / volume / screen-brightness buttons in the dashboard header. Each one does
// exactly what the matching hotkey in Code\hotkeys\tv-hotkeys.ps1 does:
//
//   POST /device/tv/on           Browser Home  -> tv.ps1 on (wake + HDMI 3)
//   POST /device/tv/off          Fn+Esc        -> tv.ps1 off
//   POST /device/tv/display-off  (dashboard)   -> Roku: * menu, Up, OK = "Turn display off"
//   POST /device/volume/up       Volume Up     -> Roku ECP VolumeUp
//   POST /device/volume/down     Volume Down   -> Roku ECP VolumeDown
//   POST /device/volume/mute     Mute          -> Roku ECP VolumeMute
//   GET  /device/brightness      -> { percent }
//   POST /device/brightness/up   Alt+]         -> software gamma +5%
//   POST /device/brightness/down Alt+[         -> software gamma -5%
//   GET  /device/status          -> { available }  (dashboard hides buttons otherwise)
//   GET  /device/stations        -> radio + YouTube stations (src/config/radio-stations.json)
//   POST /device/stations/youtube        { url }     -> adds a YouTube station
//   POST /device/stations/:id/position   { seconds } -> saves its play-from point
//   POST /device/stations/:id/remove     -> removes a YouTube station
//   GET  /device/notes                   -> the Notes panel's list
//   PUT  /device/notes      { items }    -> saves the whole list (C:\ProgramData\homestation\notes.json)
//   GET  /device/player/stream?role=...  -> live events (see "Radio remote" below)
//   POST /device/player/command          -> phone -> kiosk: play/pause, station, volume, ...
//   POST /device/player/state            -> kiosk -> phones: what it's playing (this PC only)
//   GET  /device/player/clock            -> { now }: this PC's clock, for phones syncing to the TV
//   POST /device/spotify         Music key     -> opens the Spotify app
//   /device/scenes/...           Alt+1..0, Alt+-, Alt+=, Alt+` -> the bedroom
//                                light scenes; the same router as /api/scenes
//                                (routes/scenes.js), mounted here without the
//                                token so the page can reach it
//
// Same guards as /window: localhost Host header, and POSTs only from this
// dashboard's own page. Not under /api because the page can't carry the token.

import { Router } from 'express'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { localHostOnly, thisMachineOnly } from '../local-only.js'
import { PYTHON } from '../kasa.js'
import scenesRouter from './scenes.js'
import { addYouTube, readStations, removeStation, savePosition } from '../stations.js'
import { readNotes, saveNotes } from '../notes.js'

const router = Router()
router.use(localHostOnly)

const TV_HOST = () => process.env.TV_HOST || '192.168.1.4:8060'
// tv.ps1 is shared with the hotkey listener; this calls it rather than copying
// its wake-and-retry logic.
const TV_SCRIPT = () => process.env.TV_SCRIPT || fileURLToPath(new URL('../../../hotkeys/tv.ps1', import.meta.url))
const GAMMA_SCRIPT = fileURLToPath(new URL('../screen_gamma.py', import.meta.url))
const BRIGHTNESS_STEP = 5

const VOLUME_KEYS = { up: 'VolumeUp', down: 'VolumeDown', mute: 'VolumeMute' }

function sameOriginOnly(req, res, next) {
  // Browsers always set this; anything but our own page is refused.
  if (req.get('sec-fetch-site') !== 'same-origin') return res.status(403).json({ error: 'forbidden_origin' })
  next()
}

function run(file, args, timeout) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr.trim() || err.message))
      else resolve(stdout.trim())
    })
  })
}

async function gamma(...args) {
  return JSON.parse(await run(PYTHON, [GAMMA_SCRIPT, ...args], 10000))
}

// Reads (GET /scenes/status) are fine from anywhere local; changes only from our page.
router.use('/scenes', (req, res, next) => (req.method === 'GET' ? next() : sameOriginOnly(req, res, next)), scenesRouter)

router.get('/stations', async (_req, res) => {
  try {
    res.json(await readStations())
  } catch (err) {
    console.error('[device] stations read failed:', err.message)
    res.status(500).json({ error: 'failed' })
  }
})

router.post('/stations/youtube', sameOriginOnly, async (req, res) => {
  try {
    res.json(await addYouTube(req.body?.url))
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/stations/:id/position', sameOriginOnly, async (req, res) => {
  try {
    res.json(await savePosition(req.params.id, req.body?.seconds))
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

router.post('/stations/:id/remove', sameOriginOnly, async (req, res) => {
  try {
    res.json(await removeStation(req.params.id))
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

// Same app the keyboard's Music key opens in tv-hotkeys.ps1.
router.post('/spotify', sameOriginOnly, async (_req, res) => {
  try {
    await run('explorer.exe', ['shell:AppsFolder\\SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'], 10000).catch((err) => {
      // explorer.exe exits 1 even when it launched the app fine.
      if (!/exit code 1|Command failed/.test(err.message)) throw err
    })
    res.json({ ok: true })
  } catch (err) {
    console.error('[device] spotify failed:', err.message)
    res.status(500).json({ error: 'failed' })
  }
})

router.get('/status', (_req, res) => {
  res.json({ available: process.platform === 'win32' })
})

// tv.ps1 on can take 10-30s while it waits for the TV to wake. Like the hotkey,
// ignore extra presses while one is still in flight.
const tvInFlight = new Set()

// Roku's network API has no command for "Turn display off" (picture off, sound
// on), so press what you would on the remote: open the * options menu, go Up
// one (the menu wraps round to "Turn display off" on HDMI 3; going Up rather
// than 5 Down is steadier, as the items above it can change), and select it. Any remote press turns the picture back
// on. If a Roku update reorders that menu, change DISPLAY_OFF_KEYS.
const DISPLAY_OFF_KEYS = ['Info', 'Up', 'Select']
const KEY_GAP_MS = 900
let displayOffBusy = false

router.post('/tv/display-off', sameOriginOnly, async (_req, res) => {
  if (displayOffBusy) return res.status(409).json({ error: 'busy' })
  displayOffBusy = true
  try {
    for (const [i, key] of DISPLAY_OFF_KEYS.entries()) {
      if (i) await new Promise((r) => setTimeout(r, KEY_GAP_MS))
      const tvRes = await fetch(`http://${TV_HOST()}/keypress/${key}`, { method: 'POST', signal: AbortSignal.timeout(3000) })
      if (!tvRes.ok) throw new Error(`TV answered ${tvRes.status} to ${key}`)
    }
    console.log('[device] tv display off: ok')
    res.json({ ok: true })
  } catch (err) {
    console.error('[device] tv display off failed:', err.message)
    res.status(502).json({ error: 'failed' })
  } finally {
    displayOffBusy = false
  }
})

router.post('/tv/:action', sameOriginOnly, async (req, res) => {
  const { action } = req.params
  if (action !== 'on' && action !== 'off') return res.status(404).json({ error: 'unknown_action' })
  if (tvInFlight.has(action)) return res.status(409).json({ error: 'busy' })
  tvInFlight.add(action)
  try {
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', TV_SCRIPT(), action], 60000)
    console.log(`[device] tv ${action}: ok`)
    res.json({ ok: true })
  } catch (err) {
    console.error(`[device] tv ${action} failed:`, err.message)
    res.status(502).json({ error: 'failed' })
  } finally {
    tvInFlight.delete(action)
  }
})

router.post('/volume/:action', sameOriginOnly, async (req, res) => {
  const key = VOLUME_KEYS[req.params.action]
  if (!key) return res.status(404).json({ error: 'unknown_action' })
  try {
    const tvRes = await fetch(`http://${TV_HOST()}/keypress/${key}`, { method: 'POST', signal: AbortSignal.timeout(3000) })
    if (!tvRes.ok) throw new Error(`TV answered ${tvRes.status}`)
    res.json({ ok: true })
  } catch (err) {
    console.error(`[device] volume ${req.params.action} failed:`, err.message)
    res.status(502).json({ error: 'failed' })
  }
})

router.get('/brightness', async (_req, res) => {
  try {
    res.json(await gamma('get'))
  } catch (err) {
    console.error('[device] brightness read failed:', err.message)
    res.status(500).json({ error: 'failed' })
  }
})

router.post('/brightness/:action', sameOriginOnly, async (req, res) => {
  const { action } = req.params
  if (action !== 'up' && action !== 'down') return res.status(404).json({ error: 'unknown_action' })
  try {
    res.json(await gamma('step', String(action === 'up' ? BRIGHTNESS_STEP : -BRIGHTNESS_STEP)))
  } catch (err) {
    console.error(`[device] brightness ${action} failed:`, err.message)
    res.status(500).json({ error: 'failed' })
  }
})

// --- Notes ---------------------------------------------------------------------

router.get('/notes', async (_req, res) => {
  try {
    res.json(await readNotes())
  } catch (err) {
    console.error('[device] notes read failed:', err.message)
    res.status(500).json({ error: 'failed' })
  }
})

router.put('/notes', sameOriginOnly, async (req, res) => {
  try {
    res.json(await saveNotes(req.body?.items))
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

// --- Radio remote --------------------------------------------------------------
// The kiosk page (opened on this PC) is the only thing that plays audio. A page
// opened from another device over Tailscale is a remote: its player buttons
// become commands relayed here to the kiosk, and the kiosk's playback state is
// relayed back so the remote shows what's on. Both directions use one
// server-sent-events stream per page.

const COMMANDS = new Set(['select', 'toggle', 'setVolume', 'seek', 'savePosition', 'reloadStations'])
const kiosks = new Set()
const remotes = new Set()
let lastState = null

function send(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}
function broadcastState() {
  const state = kiosks.size && lastState ? { connected: true, ...lastState } : { connected: false }
  for (const res of remotes) send(res, 'state', state)
}

router.get('/player/stream', (req, res) => {
  const role = req.query.role === 'kiosk' ? 'kiosk' : 'remote'
  // Only a page on this PC itself can be the player.
  if (role === 'kiosk') return thisMachineOnly(req, res, () => openStream(req, res, role))
  openStream(req, res, role)
})

function openStream(req, res, role) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
  res.flushHeaders()
  res.write('retry: 3000\n\n')
  const set = role === 'kiosk' ? kiosks : remotes
  set.add(res)
  if (role === 'remote') send(res, 'state', kiosks.size && lastState ? { connected: true, ...lastState } : { connected: false })
  const ping = setInterval(() => res.write(': ping\n\n'), 20000)
  req.on('close', () => {
    clearInterval(ping)
    set.delete(res)
    if (role === 'kiosk' && !kiosks.size) broadcastState()
  })
}

router.post('/player/command', sameOriginOnly, (req, res) => {
  const { type, id, value } = req.body || {}
  if (!COMMANDS.has(type)) return res.status(400).json({ error: 'unknown command' })
  if (id !== undefined && typeof id !== 'string') return res.status(400).json({ error: 'bad id' })
  if (value !== undefined && !Number.isFinite(value)) return res.status(400).json({ error: 'bad value' })
  if (!kiosks.size) return res.status(409).json({ error: 'tv_player_offline' })
  for (const k of kiosks) send(k, 'command', { type, id, value })
  res.json({ ok: true })
})

// This PC's clock, so a phone playing along can line its clock up with the TV's time stamps.
router.get('/player/clock', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ now: Date.now() })
})

router.post('/player/state', thisMachineOnly, sameOriginOnly, (req, res) => {
  const b = req.body || {}
  lastState = {
    currentId: String(b.currentId || ''),
    isPlaying: !!b.isPlaying,
    volume: Number(b.volume) || 0,
    time: Number(b.time) || 0,
    // The video's precise time, and when (this PC's clock, ms) it was read.
    exact: Number(b.exact) || Number(b.time) || 0,
    at: Number(b.at) || Date.now(),
    duration: Number(b.duration) || 0,
  }
  broadcastState()
  res.json({ ok: true })
})

export default router
