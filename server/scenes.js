// Bedroom light scenes: the fn-key automations from plan.md's shortcut
// request. Each is a plain async function taking no arguments (per the
// user's requirement: usable from a keyboard shortcut, a Task Scheduler
// timer, or an API route -- not tied to any one of those). Every scene
// stops a running animation first, since a static scene fighting an
// animation loop would just flicker.
//
// Color temperature range on these bulbs is 2500-6500K (confirmed via
// device query). "Very warm" -> "cool" below walks that range.

import { setBedroom, setBedroomEach, getBedroom, BEDROOM_BULBS } from './kasa.js'
import { stopAnimation } from './animations.js'

const MIN_TEMP_K = 2500
const MAX_TEMP_K = 6500
const TRANSITION_MS = 800 // snappy but not an instant snap, for the numbered/off/temp-step scenes

function clampTemp(k) {
  return Math.min(MAX_TEMP_K, Math.max(MIN_TEMP_K, k))
}

/** fn+` : lights off. */
export async function bedroomOff() {
  stopAnimation()
  return setBedroom({ power: false, transitionMs: TRANSITION_MS })
}

/** fn+- : color temp down 100K (warmer) on both bedroom bulbs. */
export async function bedroomWarmer() {
  stopAnimation()
  return adjustColorTemp(-100)
}

/** fn+= : color temp up 100K (cooler) on both bedroom bulbs. */
export async function bedroomCooler() {
  stopAnimation()
  return adjustColorTemp(100)
}

async function adjustColorTemp(deltaK) {
  const current = await getBedroom()
  const changesById = {}
  for (const bulb of current) {
    const base = bulb.reachable && typeof bulb.colorTempK === 'number' ? bulb.colorTempK : 4000
    changesById[bulb.id] = {
      power: true,
      colorTempK: clampTemp(base + deltaK),
      transitionMs: TRANSITION_MS,
    }
  }
  return setBedroomEach(changesById)
}

const BRIGHTNESS_STEP = 10

/** Dashboard only (no hotkey): both bedroom bulbs 10% brighter; turns an off bulb on. */
export async function bedroomBrighter() {
  stopAnimation()
  return adjustBrightness(BRIGHTNESS_STEP)
}

/** Dashboard only (no hotkey): both bedroom bulbs 10% dimmer, down to 1%; leaves an off bulb off. */
export async function bedroomDimmer() {
  stopAnimation()
  return adjustBrightness(-BRIGHTNESS_STEP)
}

async function adjustBrightness(delta) {
  const current = await getBedroom()
  const changesById = {}
  for (const bulb of current) {
    if (!bulb.reachable) continue
    if (delta < 0 && !bulb.isOn) continue
    const base = bulb.isOn && typeof bulb.brightness === 'number' ? bulb.brightness : 0
    changesById[bulb.id] = {
      power: true,
      brightness: Math.min(100, Math.max(1, base + delta)),
      transitionMs: TRANSITION_MS,
    }
  }
  return setBedroomEach(changesById)
}

/** fn+1 : 15% brightness, very warm. */
export async function bedroomPreset1() {
  stopAnimation()
  return setBedroom({ power: true, brightness: 15, colorTempK: 2500, transitionMs: TRANSITION_MS })
}

/** fn+2 : 30% brightness, warm. */
export async function bedroomPreset2() {
  stopAnimation()
  return setBedroom({ power: true, brightness: 30, colorTempK: 2700, transitionMs: TRANSITION_MS })
}

/** fn+3 : 50% brightness, slightly warm. */
export async function bedroomPreset3() {
  stopAnimation()
  return setBedroom({ power: true, brightness: 50, colorTempK: 3200, transitionMs: TRANSITION_MS })
}

/** fn+4 : 75% brightness, neutral. */
export async function bedroomPreset4() {
  stopAnimation()
  return setBedroom({ power: true, brightness: 75, colorTempK: 4000, transitionMs: TRANSITION_MS })
}

/** fn+5 : 100% brightness, neutral/cool. */
export async function bedroomPreset5() {
  stopAnimation()
  return setBedroom({ power: true, brightness: 100, colorTempK: 5000, transitionMs: TRANSITION_MS })
}

/**
 * fn+6 : 35% brightness, "sexy bisexual blue and purple" -- each bedroom
 * bulb takes a different hue (blue / purple) rather than both showing the
 * same color, so the room reads as a two-tone mix rather than flat single-color.
 */
export async function bedroomPreset6() {
  stopAnimation()
  const [bulbA, bulbB] = BEDROOM_BULBS
  return setBedroomEach({
    [bulbA.id]: { power: true, brightness: 35, hue: 240, saturation: 100, transitionMs: TRANSITION_MS }, // blue
    [bulbB.id]: { power: true, brightness: 35, hue: 280, saturation: 90, transitionMs: TRANSITION_MS }, // purple
  })
}

// Sunset colour presets: dashboard-only buttons (no hotkey), both bulbs the same colour.
function bedroomColor(hue, saturation, brightness) {
  return async () => {
    stopAnimation()
    return setBedroom({ power: true, hue, saturation, brightness, transitionMs: TRANSITION_MS })
  }
}
export const bedroomDeepRed = bedroomColor(0, 100, 40)
export const bedroomAmber = bedroomColor(30, 100, 50)
export const bedroomPink = bedroomColor(335, 55, 45)
export const bedroomMagenta = bedroomColor(305, 90, 40)

export const SCENES = {
  off: bedroomOff,
  warmer: bedroomWarmer,
  cooler: bedroomCooler,
  brighter: bedroomBrighter,
  dimmer: bedroomDimmer,
  preset1: bedroomPreset1,
  preset2: bedroomPreset2,
  preset3: bedroomPreset3,
  preset4: bedroomPreset4,
  preset5: bedroomPreset5,
  preset6: bedroomPreset6,
  deepred: bedroomDeepRed,
  amber: bedroomAmber,
  pink: bedroomPink,
  magenta: bedroomMagenta,
}
