// TV / volume / screen-brightness buttons in the dashboard header. Each one does
// exactly what the matching hotkey in Code\hotkeys\tv-hotkeys.ps1 does:
//
//   POST /device/tv/on           Browser Home  -> tv.ps1 on (wake + HDMI 3)
//   POST /device/tv/off          Fn+Esc        -> tv.ps1 off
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

import { localHostOnly } from '../local-only.js'
import { PYTHON } from '../kasa.js'
import scenesRouter from './scenes.js'
import { addYouTube, readStations, removeStation, savePosition } from '../stations.js'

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

export default router
