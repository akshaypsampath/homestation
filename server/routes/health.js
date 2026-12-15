import { Router } from 'express'

const router = Router()

// Unauthenticated on purpose — just confirms the process is up, for the
// kiosk start-up chain to poll before launching the browser (plan.md section 4).
router.get('/', (_req, res) => {
  res.json({ ok: true, uptimeSeconds: Math.round(process.uptime()) })
})

export default router
