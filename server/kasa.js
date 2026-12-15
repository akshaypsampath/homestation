// Shared Kasa bulb registry + control runner. Used by routes/lights.js and
// by scenes.js / animations.js (bedroom automations). Pulled out of
// lights.js on 2026-09-22 so scenes/animations don't have to import a route
// module to get at bulb control.
//
//   192.168.1.194  Dining table lamp   KL125
//   192.168.1.221  Bedroom wall bubble KL125   <- bedroom
//   192.168.1.192  Living room lamp    KL110
//   192.168.1.193  Above bed light     KL125   <- bedroom
//
// DHCP reservations for all four are still on plan.md's checklist -- if an
// IP changes these hard-coded hosts go stale.
//
// IMPORTANT: KASA_USERNAME / KASA_PASSWORD are persistent Windows *user*
// environment variables (set via `setx`, never written to a file -- the
// user's explicit call). kasa_control.py reads them from its own process
// environment, which is why hub-api runs as a per-user "At log on" Task
// Scheduler entry (HomestationHubApi) rather than a LocalSystem service --
// see plan.md and README.md for the full reasoning.

import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const PYTHON = 'C:\\Users\\Akshay\\AppData\\Local\\Programs\\Python\\Python312\\python.exe'
export const SCRIPT = path.join(__dirname, 'kasa_control.py')

export const KNOWN_BULBS = [
  { id: 'bulb-194', host: '192.168.1.194', label: 'Dining table lamp' },
  { id: 'bulb-221', host: '192.168.1.221', label: 'Bedroom wall bubble' },
  { id: 'bulb-192', host: '192.168.1.192', label: 'Living room lamp' },
  { id: 'bulb-193', host: '192.168.1.193', label: 'Above bed light' },
]

// The only two bulbs the fn-key scenes/animations are allowed to touch.
export const BEDROOM_BULBS = KNOWN_BULBS.filter((b) => b.id === 'bulb-221' || b.id === 'bulb-193')

/** Runs kasa_control.py, returns parsed JSON, retries twice on failure. */
export function runControl(action, host, changes) {
  const args = [SCRIPT, action, host]
  if (changes !== undefined) args.push(JSON.stringify(changes))

  const attempt = () =>
    new Promise((resolve, reject) => {
      const child = spawn(PYTHON, args, { windowsHide: true })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d) => (stdout += d))
      child.stderr.on('data', (d) => (stderr += d))
      child.on('error', reject)
      child.on('close', (code) => {
        if (code !== 0) return reject(new Error(stderr.trim() || `exit code ${code}`))
        try {
          resolve(JSON.parse(stdout.trim()))
        } catch (e) {
          reject(new Error(`could not parse kasa_control.py output: ${stdout.trim()}`))
        }
      })
    })

  // Two retries, not one: live testing (2026-09-22) showed individual KLAP
  // calls failing back-to-back fairly often, occasionally even after a
  // single retry, especially under concurrent requests to multiple bulbs.
  return attempt()
    .catch(() => attempt())
    .catch(() => attempt())
}

const BULB_STAGGER_MS = 350 // gap between bulbs, see note below

/**
 * Applies `changes` to every bedroom bulb, one at a time with a short gap,
 * rather than fully concurrent. Fully-simultaneous KLAP auth to two
 * different bulbs on the same TP-Link account failed noticeably more often
 * than sequential calls during testing (2026-09-22) -- looks like some kind
 * of auth collision, possibly rate-limiting on TP-Link's cloud side. Costs
 * roughly an extra second per scene change (~2-4s total instead of ~1-2s),
 * which is a fine trade for actually working reliably.
 */
export async function setBedroom(changes) {
  return runStaggered(BEDROOM_BULBS.map((bulb) => () => runControl('set', bulb.host, changes)))
}

/** Applies a *different* set of changes to each bedroom bulb (by id), staggered. */
export async function setBedroomEach(changesById) {
  return runStaggered(
    BEDROOM_BULBS.map((bulb) => {
      const changes = changesById[bulb.id]
      return changes ? () => runControl('set', bulb.host, changes) : null
    }),
  )
}

async function runStaggered(tasks) {
  const results = []
  for (let i = 0; i < BEDROOM_BULBS.length; i++) {
    const bulb = BEDROOM_BULBS[i]
    const task = tasks[i]
    if (i > 0) await new Promise((r) => setTimeout(r, BULB_STAGGER_MS))
    if (!task) {
      results.push({ id: bulb.id, ok: true, skipped: true })
      continue
    }
    try {
      const state = await task()
      results.push({ id: bulb.id, ok: true, state })
    } catch (err) {
      results.push({ id: bulb.id, ok: false, error: err.message })
    }
  }
  return results
}

export async function getBedroom() {
  return Promise.all(
    BEDROOM_BULBS.map(async (bulb) => {
      try {
        const state = await runControl('get', bulb.host)
        return { ...bulb, reachable: true, ...state }
      } catch (err) {
        return { ...bulb, reachable: false, error: err.message }
      }
    }),
  )
}
