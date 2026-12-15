// Spawns audio_level.py (WASAPI loopback RMS meter, see that file) as a
// long-running child process and streams its one-float-per-line stdout to
// a callback. Used only by animations.js's fn+0 "audio reactive" scene.

import { spawn } from 'node:child_process'
import readline from 'node:readline'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PYTHON } from './kasa.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SCRIPT = path.join(__dirname, 'audio_level.py')

let child = null

/** Starts the audio-level process if not already running; calls `onLevel(0..1)` per line. */
export function startAudioLevelSource(onLevel) {
  if (child) return // already running
  child = spawn(PYTHON, [SCRIPT], { windowsHide: true })
  child.on('error', (err) => {
    console.error('[audio-level] failed to start audio_level.py:', err.message)
    child = null
  })
  child.on('close', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[audio-level] audio_level.py exited with code ${code}`)
    }
    child = null
  })
  child.stderr.on('data', (d) => {
    // audio_level.py logs which device it's listening to, and any read
    // hiccups, to stderr -- useful once, noisy if repeated, so just log it.
    console.error(`[audio-level] ${d.toString().trim()}`)
  })

  const rl = readline.createInterface({ input: child.stdout })
  rl.on('line', (line) => {
    const level = Number.parseFloat(line)
    if (Number.isFinite(level)) onLevel(Math.min(1, Math.max(0, level)))
  })
}

export function stopAudioLevelSource() {
  if (child) {
    child.kill()
    child = null
  }
}
