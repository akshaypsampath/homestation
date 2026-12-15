// Minimize / close for the kiosk window, used by the dashboard's top-right
// buttons (handy over Remote Desktop, where you can't switch away from a
// fullscreen kiosk). The work is in ../kiosk-window.ps1.
//
//   GET  /window/status    -> { available }  (dashboard hides buttons otherwise)
//   POST /window/minimize
//   POST /window/close
//
// Not under /api for the same reason as /auth: localhost-only, and the POSTs
// must come from this dashboard's own page.

import { Router } from 'express'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { thisMachineOnly } from '../local-only.js'

const router = Router()
router.use(thisMachineOnly)

const ACTIONS = new Set(['minimize', 'close'])
// Overridable so the route can be tested without touching the real kiosk.
const script = () => process.env.KIOSK_WINDOW_SCRIPT || fileURLToPath(new URL('../kiosk-window.ps1', import.meta.url))

router.get('/status', (_req, res) => {
  res.json({ available: process.platform === 'win32' })
})

router.post('/:action', (req, res) => {
  // Browsers always set this; anything but our own page is refused.
  if (req.get('sec-fetch-site') !== 'same-origin') return res.status(403).json({ error: 'forbidden_origin' })
  const { action } = req.params
  if (!ACTIONS.has(action)) return res.status(404).json({ error: 'unknown_action' })

  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script(), '-Action', action],
    { windowsHide: true, timeout: 20000 },
    (err, stdout, stderr) => {
      if (err) {
        console.error(`[window] ${action} failed:`, stderr.trim() || err.message)
        return res.status(500).json({ error: 'failed' })
      }
      console.log(`[window] ${action}: ${stdout.trim()}`)
      res.json({ ok: true })
    },
  )
})

export default router
