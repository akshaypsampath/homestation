// Bedroom light scenes + animations, exposed over HTTP so the same
// functions (scenes.js / animations.js) are reachable from a keyboard
// shortcut (tv-hotkeys.ps1), a Task Scheduler timer, or a phone -- per the
// original request, these were built as plain functions first and this
// router is just one more caller of them, not where the logic lives.

import { Router } from 'express'
import { SCENES } from '../scenes.js'
import { ANIMATIONS, stopAnimation, getCurrentAnimation } from '../animations.js'
import { getBedroom } from '../kasa.js'

const router = Router()

router.get('/status', async (_req, res) => {
  const lights = await getBedroom()
  res.json({ animation: getCurrentAnimation(), lights })
})

router.post('/scene/:name', async (req, res) => {
  const fn = SCENES[req.params.name]
  if (!fn) return res.status(404).json({ error: `unknown scene: ${req.params.name}` })
  try {
    const result = await fn()
    res.json({ scene: req.params.name, result })
  } catch (err) {
    res.status(502).json({ scene: req.params.name, error: err.message })
  }
})

router.post('/animation/stop', (_req, res) => {
  stopAnimation()
  res.json({ animation: null })
})

router.post('/animation/:name', (req, res) => {
  const fn = ANIMATIONS[req.params.name]
  if (!fn) return res.status(404).json({ error: `unknown animation: ${req.params.name}` })
  try {
    fn() // animations are fire-and-forget: they start a loop, not a single awaited action
    res.json({ animation: req.params.name })
  } catch (err) {
    res.status(502).json({ animation: req.params.name, error: err.message })
  }
})

export default router
