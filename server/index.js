// hub-api: the homestation dashboard's local backend.
//
// Binds to 127.0.0.1 ONLY (see plan.md section 2/3) — nothing here should ever
// be reachable from the LAN. Jellyfin is the one service in this plan that's
// allowed to listen beyond localhost, and it manages its own binding.
//
// Serves the built dashboard (npm run build in the repo root -> ../dist) at
// /homestation/, and JSON routes under /api/*. Every /api/* route (other than
// /api/health) requires `Authorization: Bearer <HUB_API_TOKEN>`, because other
// local software can also reach 127.0.0.1.

import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import healthRouter from './routes/health.js'
import alarmsRouter from './routes/alarms.js'
import lightsRouter from './routes/lights.js'
import scenesRouter from './routes/scenes.js'
import googleAuthRouter from './routes/google-auth.js'
import windowRouter from './routes/window.js'
import deviceRouter from './routes/device.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const PORT = Number(process.env.PORT || 5174)
const DIST_DIR = path.resolve(__dirname, process.env.DIST_DIR || '../dist')
const TOKEN = process.env.HUB_API_TOKEN

if (!TOKEN || TOKEN === 'changeme') {
  console.warn(
    '[hub-api] HUB_API_TOKEN is not set (or still "changeme"). ' +
      'Every /api route except /api/health will refuse requests until a real ' +
      'token is set in .env. See server/.env-example.',
  )
}

const app = express()
app.use(express.json())

// Require the token on everything under /api except the health check.
app.use('/api', (req, res, next) => {
  if (req.path === '/health') return next()
  const auth = req.get('authorization') || ''
  const provided = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!TOKEN || TOKEN === 'changeme' || provided !== TOKEN) {
    return res.status(401).json({ error: 'unauthorized' })
  }
  next()
})

app.use('/api/health', healthRouter)
app.use('/api/alarms', alarmsRouter)
app.use('/api/lights', lightsRouter)
app.use('/api/scenes', scenesRouter)

// Google OAuth (refresh token lives here, not in the browser). Not under /api:
// it has its own same-origin/localhost guards -- see routes/google-auth.js.
app.use('/auth', googleAuthRouter)

// Minimize/close the kiosk window (localhost + same-origin only).
app.use('/window', windowRouter)

// TV power / volume / screen brightness buttons (same guards as /window).
app.use('/device', deviceRouter)

// The built dashboard. base: '/homestation/' in vite.config.ts.
app.use('/homestation', express.static(DIST_DIR))
app.get('/', (_req, res) => res.redirect('/homestation/'))

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[hub-api] listening on http://127.0.0.1:${PORT}`)
  console.log(`[hub-api] dashboard at http://127.0.0.1:${PORT}/homestation/`)
  console.log(`[hub-api] serving dist from ${DIST_DIR}`)
})
