// Lights: four TP-Link Kasa bulbs, all KLAP, confirmed working 2026-09-22.
// Registry + control runner live in ../kasa.js (shared with scenes.js /
// animations.js, the bedroom fn-key automations). See that file for the
// bulb list, the LocalSystem-vs-at-logon reasoning, and DHCP-reservation
// caveats.

import { Router } from 'express'
import { KNOWN_BULBS, runControl } from '../kasa.js'

const router = Router()

router.get('/', async (_req, res) => {
  const results = await Promise.all(
    KNOWN_BULBS.map(async (bulb) => {
      try {
        const state = await runControl('get', bulb.host)
        return { ...bulb, reachable: true, ...state }
      } catch (err) {
        return { ...bulb, reachable: false, error: err.message }
      }
    }),
  )
  res.json({ lights: results })
})

router.post('/:id', async (req, res) => {
  const bulb = KNOWN_BULBS.find((b) => b.id === req.params.id)
  if (!bulb) return res.status(404).json({ error: 'unknown bulb id' })

  const { power, brightness, colorTempK, hue, saturation } = req.body ?? {}
  const changes = { power, brightness, colorTempK, hue, saturation }
  const hasAnyField = Object.values(changes).some((v) => v !== undefined)
  if (!hasAnyField) {
    return res.status(400).json({ error: 'provide at least one of power/brightness/colorTempK/hue/saturation' })
  }

  try {
    const state = await runControl('set', bulb.host, changes)
    res.json({ ...bulb, reachable: true, ...state })
  } catch (err) {
    res.status(502).json({ ...bulb, reachable: false, error: err.message })
  }
})

export default router
