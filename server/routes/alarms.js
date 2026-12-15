// Alarms: Task Scheduler is the source of truth for *when* (plan.md section 4/5) —
// this route is the dashboard's window onto that, not a replacement for it.
//
// STUB: currently in-memory only. Still to do before this is real:
//   - Wrap `Register-ScheduledTask` / `Get-ScheduledTask` / `Unregister-ScheduledTask`
//     (PowerShell via child_process, or node-windows) so alarms survive a hub-api
//     restart and actually fire, "Run only when user is logged on".
//   - A player script the scheduled task invokes: plays a local file or one of
//     RadioPlayer's stream URLs, at an explicit volume, on an explicit audio
//     device (plan.md section 4: don't rely on whatever Windows currently has
//     selected, since the TV won't always be on/the active input).
//   - Validate `time`/`days` server-side; this is a locally-reachable API that
//     can schedule code to run in your session, so keep inputs to fixed,
//     parameterized fields only — never a free-form command.

import { Router } from 'express'
import crypto from 'node:crypto'

const router = Router()

/** @type {Map<string, {id: string, label: string, time: string, days: string[], sound: string, volume: number, enabled: boolean}>} */
const alarms = new Map()

router.get('/', (_req, res) => {
  res.json({ alarms: [...alarms.values()], note: 'stub: in-memory only, not yet wired to Task Scheduler' })
})

router.post('/', (req, res) => {
  const { label, time, days, sound, volume, enabled } = req.body ?? {}

  if (typeof time !== 'string' || !/^\d{2}:\d{2}$/.test(time)) {
    return res.status(400).json({ error: 'time must be "HH:MM"' })
  }
  const validDays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
  if (!Array.isArray(days) || days.length === 0 || !days.every((d) => validDays.includes(d))) {
    return res.status(400).json({ error: `days must be a non-empty array of ${validDays.join('/')}` })
  }
  if (typeof sound !== 'string' || sound.length === 0) {
    return res.status(400).json({ error: 'sound is required (a file name or a known stream key)' })
  }
  const vol = typeof volume === 'number' ? Math.min(1, Math.max(0, volume)) : 0.5

  const id = crypto.randomUUID()
  const alarm = { id, label: label || 'Alarm', time, days, sound, volume: vol, enabled: enabled !== false }
  alarms.set(id, alarm)

  // TODO: Register-ScheduledTask here. Until then, this alarm exists in the
  // dashboard's list but will not actually fire.
  res.status(201).json({ alarm, warning: 'not yet registered with Task Scheduler' })
})

router.patch('/:id', (req, res) => {
  const existing = alarms.get(req.params.id)
  if (!existing) return res.status(404).json({ error: 'not found' })
  const updated = { ...existing, ...req.body, id: existing.id }
  alarms.set(existing.id, updated)
  // TODO: update the underlying scheduled task.
  res.json({ alarm: updated })
})

router.delete('/:id', (req, res) => {
  const existed = alarms.delete(req.params.id)
  if (!existed) return res.status(404).json({ error: 'not found' })
  // TODO: Unregister-ScheduledTask.
  res.status(204).end()
})

// Fires the sound immediately, for the acceptance test in plan.md section 5:
// TV on, TV off/other input, RDP connected, after a reboot.
router.post('/:id/test', (req, res) => {
  const alarm = alarms.get(req.params.id)
  if (!alarm) return res.status(404).json({ error: 'not found' })
  // TODO: invoke the player script.
  res.status(501).json({ error: 'not implemented: player script not yet wired' })
})

export default router
