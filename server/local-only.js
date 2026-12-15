// Guards for routes that aren't behind HUB_API_TOKEN (the dashboard bundle is
// public, so it can't carry it): refuse Host headers that aren't this
// machine's own names, which is what a DNS rebinding attack would send.
//
// - thisMachineOnly: localhost only. For /window (moving the kiosk window
//   around is only meaningful at the kiosk itself).
// - localHostOnly: localhost, plus this PC's Tailscale name, so the
//   dashboard's buttons also work from your own devices on your tailnet via
//   `tailscale serve` (see server/README.md "Remote access over Tailscale").
//   Tailscale only lets your tailnet's devices reach that name; nothing is
//   exposed to the internet.
//
// The Tailscale name is read from `tailscale status --json` at startup.
// HUB_ALLOWED_HOSTS (comma-separated hostnames) adds more by hand;
// HUB_TAILSCALE=0 turns the automatic one off.

import { execFile } from 'node:child_process'

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])
const TAILNET_HOSTNAMES = new Set(
  (process.env.HUB_ALLOWED_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
)

const TAILSCALE = process.env.TAILSCALE_EXE || 'C:\\Program Files\\Tailscale\\tailscale.exe'

// hub-api starts at logon, possibly before Tailscale is connected, so keep
// asking every 30s until it reports this PC's name.
function learnTailscaleName() {
  execFile(TAILSCALE, ['status', '--json'], { windowsHide: true, timeout: 10000 }, (err, stdout) => {
    let name = ''
    if (!err) {
      try {
        name = JSON.parse(stdout)?.Self?.DNSName?.replace(/\.$/, '').toLowerCase() || ''
      } catch {
        // Unreadable status: try again later.
      }
    }
    if (name) {
      TAILNET_HOSTNAMES.add(name)
      console.log(`[hub-api] also accepting dashboard requests for ${name} (tailnet only)`)
    } else {
      setTimeout(learnTailscaleName, 30000).unref()
    }
  })
}

if (process.env.HUB_TAILSCALE !== '0') learnTailscaleName()

function hostnameOf(hostHeader) {
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase()
  } catch {
    return ''
  }
}

export function thisMachineOnly(req, res, next) {
  if (!LOCAL_HOSTNAMES.has(hostnameOf(req.get('host') || ''))) {
    return res.status(403).json({ error: 'forbidden_host' })
  }
  next()
}

export function localHostOnly(req, res, next) {
  const host = hostnameOf(req.get('host') || '')
  if (!LOCAL_HOSTNAMES.has(host) && !TAILNET_HOSTNAMES.has(host)) {
    return res.status(403).json({ error: 'forbidden_host' })
  }
  next()
}
