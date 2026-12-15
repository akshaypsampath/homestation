// Server-side Google auth for the dashboard (see ../../docs/server-auth-plan.md,
// adapted for hub-api on localhost).
//
// Why this exists: the browser-only token flow gets an access token that lasts
// about an hour and has no refresh token, and renewing it needs a popup that
// the kiosk browser blocks when nobody has clicked. Here hub-api runs the OAuth
// authorization-code flow once with access_type=offline, keeps the refresh
// token on disk (outside Dropbox and git), and hands the page a fresh access
// token on demand.
//
//   GET /auth/status    -> { configured, authorized }
//   GET /auth/start     -> one-time: redirects to Google's consent screen
//   GET /auth/callback  -> Google redirects back here; stores the refresh token
//   GET /auth/token     -> { access_token, expires_in } for the dashboard
//
// Deliberately NOT under /api: the dashboard bundle is also deployed publicly
// (GitHub Pages), so it can't carry HUB_API_TOKEN. /auth/token is instead
// limited to localhost hosts and same-origin browser requests, and sends no
// CORS headers, so other web pages can't read it.

import { Router } from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'

import { localHostOnly } from '../local-only.js'

const router = Router()

// Same scopes the browser flow asks for (src/components/LoginButton.tsx).
const SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
]

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
// Overridable so the flow can be exercised against a fake token endpoint.
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token'

const STATE_TTL_MS = 10 * 60 * 1000
// Hand out a cached access token only while it has at least this long left.
const MIN_TOKEN_LIFETIME_MS = 2 * 60 * 1000

// Read lazily so env set by dotenv / start-hub-api.ps1 is always seen.
function config() {
  const port = Number(process.env.PORT || 5174)
  return {
    clientId: process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    // Must match an "Authorized redirect URI" on the OAuth client.
    redirectUri: process.env.GOOGLE_REDIRECT_URI || `http://localhost:${port}/auth/callback`,
    tokenFile:
      process.env.GOOGLE_TOKEN_FILE ||
      path.join(process.env.ProgramData || 'C:\\ProgramData', 'homestation', 'google-refresh-token.json'),
  }
}

const isConfigured = (c) => Boolean(c.clientId && c.clientSecret)

class ReauthorizeError extends Error {}

// --- refresh token on disk ----------------------------------------------------

async function readStored() {
  try {
    return JSON.parse(await fs.readFile(config().tokenFile, 'utf8'))
  } catch {
    return null
  }
}

async function writeStored(data) {
  const { tokenFile } = config()
  await fs.mkdir(path.dirname(tokenFile), { recursive: true })
  await fs.writeFile(tokenFile, JSON.stringify(data), { mode: 0o600 })
  // mode is mostly ignored on Windows; drop inherited ACEs and leave only this
  // user. Best effort -- the file is still outside Dropbox and git either way.
  if (process.platform === 'win32' && process.env.USERNAME) {
    execFile('icacls', [tokenFile, '/inheritance:r', '/grant:r', `${process.env.USERNAME}:F`], (err) => {
      if (err) console.warn('[auth] could not restrict permissions on the token file:', err.message)
    })
  }
}

// --- talking to Google --------------------------------------------------------

async function postForm(url, fields) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  })
  const body = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, body }
}

let cached = null // { accessToken, expiresAt }
let inflight = null

async function refreshAccessToken() {
  const c = config()
  const stored = await readStored()
  if (!stored?.refresh_token) throw new ReauthorizeError('no refresh token stored')

  const { ok, status, body } = await postForm(TOKEN_URL, {
    client_id: c.clientId,
    client_secret: c.clientSecret,
    refresh_token: stored.refresh_token,
    grant_type: 'refresh_token',
  })
  if (!ok) {
    // invalid_grant = revoked, expired (Testing-mode consent screens expire
    // refresh tokens after 7 days), or password changed.
    if (body.error === 'invalid_grant') throw new ReauthorizeError('refresh token rejected')
    throw new Error(`token endpoint ${status}: ${body.error || 'unknown error'}`)
  }
  cached = { accessToken: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 }
  return cached
}

// Calendar, TODO and mic panels all ask at once; share one refresh.
function getAccessToken(force) {
  if (!force && cached && cached.expiresAt - Date.now() > MIN_TOKEN_LIFETIME_MS) return Promise.resolve(cached)
  if (!inflight) inflight = refreshAccessToken().finally(() => { inflight = null })
  return inflight
}

// --- guards -------------------------------------------------------------------

// Refuse non-localhost Host headers (DNS rebinding) on every /auth route.
router.use(localHostOnly)

// For routes that return secrets: a browser tags requests with Sec-Fetch-Site,
// so a request issued by another web page shows up as cross-site/same-site.
// Non-browser callers (curl, scripts) don't send it and are already local.
function sameOriginOnly(req, res, next) {
  const site = req.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') {
    return res.status(403).json({ error: 'forbidden_origin' })
  }
  next()
}

// --- routes -------------------------------------------------------------------

router.get('/status', sameOriginOnly, async (_req, res) => {
  const stored = await readStored()
  res.json({ configured: isConfigured(config()), authorized: Boolean(stored?.refresh_token) })
})

const pendingStates = new Map() // state -> expiry (ms)

router.get('/start', (_req, res) => {
  const c = config()
  if (!isConfigured(c)) {
    return res
      .status(503)
      .type('text/plain')
      .send('Google auth is not configured: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET for hub-api (see server/README.md).')
  }

  for (const [state, expires] of pendingStates) if (expires < Date.now()) pendingStates.delete(state)
  const state = crypto.randomBytes(16).toString('hex')
  pendingStates.set(state, Date.now() + STATE_TTL_MS)

  const url = new URL(AUTH_URL)
  url.search = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline', // -> refresh token
    prompt: 'consent', // Google only returns a refresh token alongside a consent screen
    state,
  }).toString()
  res.redirect(url.toString())
})

router.get('/callback', async (req, res) => {
  const c = config()
  const { code, state, error } = req.query
  const fail = (status, message) => res.status(status).type('text/plain').send(message)

  if (error) return fail(400, `Google returned an error: ${String(error).slice(0, 200)}`)

  const expires = pendingStates.get(String(state))
  pendingStates.delete(String(state))
  if (!expires || expires < Date.now()) return fail(400, 'Unknown or expired state. Start again at /auth/start.')
  if (!code) return fail(400, 'Missing authorization code.')

  try {
    const { ok, status, body } = await postForm(TOKEN_URL, {
      code: String(code),
      client_id: c.clientId,
      client_secret: c.clientSecret,
      redirect_uri: c.redirectUri,
      grant_type: 'authorization_code',
    })
    if (!ok) {
      console.error(`[auth] code exchange failed: ${status} ${body.error || ''} ${body.error_description || ''}`)
      return fail(502, `Google rejected the code exchange (${body.error || status}). Check the client secret and redirect URI.`)
    }
    if (!body.refresh_token) {
      return fail(
        400,
        'Google did not return a refresh token. Remove "homestation" at https://myaccount.google.com/permissions and start again at /auth/start.',
      )
    }
    await writeStored({ refresh_token: body.refresh_token, scope: body.scope, saved_at: new Date().toISOString() })
    cached = { accessToken: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 }
    console.log('[auth] Google authorized; refresh token stored.')
    res.redirect('/homestation/')
  } catch (err) {
    console.error('[auth] callback failed:', err.message)
    fail(500, 'Could not complete authorization; see hub-api.log.')
  }
})

router.get('/token', sameOriginOnly, async (req, res) => {
  res.set('Cache-Control', 'no-store')
  if (!isConfigured(config())) return res.status(503).json({ error: 'not_configured' })
  try {
    const t = await getAccessToken(req.query.force === '1')
    res.json({ access_token: t.accessToken, expires_in: Math.max(0, Math.floor((t.expiresAt - Date.now()) / 1000)) })
  } catch (err) {
    if (err instanceof ReauthorizeError) return res.status(401).json({ error: 'reauthorize' })
    console.error('[auth] token refresh failed:', err.message) // never log the tokens themselves
    res.status(502).json({ error: 'upstream_error' })
  }
})

export default router
