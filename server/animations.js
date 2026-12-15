// Bedroom "vibey" animations (fn+7 / fn+8 / fn+9 / fn+0). Each is a slow
// drift, not a strobe: every tick picks a new target color/brightness and
// tells the bulb to *fade there itself* over roughly the tick interval
// (the bulb's own `transition` support -- see kasa_control.py), so this is
// one network call per bulb per tick, not rapid stepping from here. That
// matters given how often individual KLAP calls have failed in testing.
//
// Only one animation runs at a time; starting one stops whatever was
// running. A scene (scenes.js) also stops the running animation, since a
// static scene fighting a loop would just flicker.

import { setBedroomEach, BEDROOM_BULBS } from './kasa.js'
import { startAudioLevelSource, stopAudioLevelSource } from './audio-level.js'

let currentName = null
let timer = null
let inFlight = false

export function getCurrentAnimation() {
  return currentName
}

export function stopAnimation() {
  if (timer) clearInterval(timer)
  timer = null
  currentName = null
  stopAudioLevelSource()
}

/** Starts `tick` running every `intervalMs`, firing once immediately. Skips a tick if the previous one is still in flight. */
function run(name, intervalMs, tick) {
  stopAnimation()
  currentName = name
  const safeTick = async () => {
    if (inFlight) return
    inFlight = true
    try {
      await tick()
    } catch {
      // A skipped/failed keyframe just means the bulb holds its last state
      // until the next tick -- not worth surfacing as an error here.
    } finally {
      inFlight = false
    }
  }
  safeTick()
  timer = setInterval(safeTick, intervalMs)
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

/** Triangle wave 0..1..0 over period `periodMs`, offset by `phaseOffset` (0-1 fraction of a period). */
function triangle(periodMs, phaseOffset = 0) {
  const t = ((Date.now() / periodMs + phaseOffset) % 1 + 1) % 1
  return t < 0.5 ? t * 2 : 2 - t * 2
}

const TICK_MS = 7000
const TRANSITION_MS = 6500 // a little less than TICK_MS so the fade finishes before the next keyframe

/** fn+7 : bisexual-vibey slow hue drift across magenta/purple/blue, the two bulbs offset. */
export function startBisexualVibe() {
  const HUE_LOW = 220 // blue
  const HUE_HIGH = 328 // magenta/pink
  run('bi', TICK_MS, async () => {
    const [bulbA, bulbB] = BEDROOM_BULBS
    const period = 24000
    const hueA = lerp(HUE_LOW, HUE_HIGH, triangle(period, 0))
    const hueB = lerp(HUE_LOW, HUE_HIGH, triangle(period, 0.35))
    await setBedroomEach({
      [bulbA.id]: { power: true, hue: Math.round(hueA), saturation: 95, brightness: 45, transitionMs: TRANSITION_MS },
      [bulbB.id]: { power: true, hue: Math.round(hueB), saturation: 95, brightness: 45, transitionMs: TRANSITION_MS },
    })
  })
}

/** fn+8 : like water -- slow drift through cyan/blue, gentle brightness swell. */
export function startWater() {
  const HUE_LOW = 178 // teal/cyan
  const HUE_HIGH = 212 // blue
  run('water', TICK_MS, async () => {
    const [bulbA, bulbB] = BEDROOM_BULBS
    const huePeriod = 20000
    const brightPeriod = 14000
    const hueA = lerp(HUE_LOW, HUE_HIGH, triangle(huePeriod, 0))
    const hueB = lerp(HUE_LOW, HUE_HIGH, triangle(huePeriod, 0.5))
    const brightA = lerp(30, 60, triangle(brightPeriod, 0))
    const brightB = lerp(30, 60, triangle(brightPeriod, 0.25))
    await setBedroomEach({
      [bulbA.id]: {
        power: true,
        hue: Math.round(hueA),
        saturation: 70,
        brightness: Math.round(brightA),
        transitionMs: TRANSITION_MS,
      },
      [bulbB.id]: {
        power: true,
        hue: Math.round(hueB),
        saturation: 70,
        brightness: Math.round(brightB),
        transitionMs: TRANSITION_MS,
      },
    })
  })
}

/** fn+9 : warm light, brightness slowly breathing back and forth. Both bulbs in sync. */
export function startWarmBreathing() {
  const WARM_K = 2700
  run('breathing', TICK_MS, async () => {
    const period = 20000
    const brightness = Math.round(lerp(15, 85, triangle(period, 0)))
    const changes = { power: true, colorTempK: WARM_K, brightness, transitionMs: TRANSITION_MS }
    const [bulbA, bulbB] = BEDROOM_BULBS
    await setBedroomEach({ [bulbA.id]: changes, [bulbB.id]: changes })
  })
}

/**
 * fn+0 : brightness follows this PC's system audio level (WASAPI loopback,
 * see audio-level.js / audio_level.py). Warm-ish base color; volume maps to
 * brightness, smoothed so it drifts rather than flickers per-sample.
 */
export function startAudioReactive() {
  const WARM_K = 3000
  let smoothedLevel = 0.3 // 0..1, exponential moving average

  const onLevel = (level) => {
    smoothedLevel = smoothedLevel * 0.8 + level * 0.2
  }
  startAudioLevelSource(onLevel)

  run('audio', TICK_MS, async () => {
    const brightness = Math.round(Math.min(100, Math.max(8, smoothedLevel * 100)))
    const changes = { power: true, colorTempK: WARM_K, brightness, transitionMs: TRANSITION_MS }
    const [bulbA, bulbB] = BEDROOM_BULBS
    await setBedroomEach({ [bulbA.id]: changes, [bulbB.id]: changes })
  })
}

export const ANIMATIONS = {
  bi: startBisexualVibe,
  water: startWater,
  breathing: startWarmBreathing,
  audio: startAudioReactive,
}
