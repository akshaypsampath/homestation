// Guard for routes that aren't behind HUB_API_TOKEN (the dashboard bundle is
// public, so it can't carry it): refuse non-localhost Host headers, which is
// what a DNS rebinding attack would send.

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])

function hostnameOf(hostHeader) {
  try {
    return new URL(`http://${hostHeader}`).hostname
  } catch {
    return ''
  }
}

export function localHostOnly(req, res, next) {
  if (!LOCAL_HOSTNAMES.has(hostnameOf(req.get('host') || ''))) {
    return res.status(403).json({ error: 'forbidden_host' })
  }
  next()
}
