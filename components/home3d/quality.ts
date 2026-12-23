// How much the 3D scene draws: a starting point from the screen size, and
// steps down from there when the device can't keep up.

export interface StartQuality {
  /** Size of one square of the drawing in world units: smaller means more particles */
  cell: number
  /** Size of a settled particle, in world units */
  grain: number
  /** Resolution of the house drawing, in pixels per world unit */
  drawing: number
}

/** Width and height in CSS pixels */
export function startQuality(width: number, height: number): StartQuality {
  if (Math.min(width, height) < 600) return { cell: 0.05, grain: 0.062, drawing: 90 } // phones, ~40,000 particles
  if (width * height < 900_000) return { cell: 0.04, grain: 0.052, drawing: 170 } // tablets, small windows
  return { cell: 0.031, grain: 0.043, drawing: 170 } // ~100,000 particles
}

/** Most pixels to draw per frame: a 1440 × 900 screen at 2x just fits, a 4K one doesn't */
const MAX_PIXELS = 5_400_000

export function startPixelRatio(width: number, height: number, device: number): number {
  return Math.min(device, 2, Math.max(1, Math.sqrt(MAX_PIXELS / (width * height))))
}

export interface QualityLevel {
  /** Upper limit for the pixel ratio */
  maxRatio: number
  /** Share of the particles drawn */
  share: number
  /** Particle size, relative to the start: a little larger when there are fewer */
  grain: number
}

/** Sharpness goes first, then particles */
const LEVELS: QualityLevel[] = [
  { maxRatio: 2, share: 1, grain: 1 },
  { maxRatio: 1.5, share: 1, grain: 1 },
  { maxRatio: 1, share: 1, grain: 1 },
  { maxRatio: 1, share: 0.7, grain: 1.1 },
  { maxRatio: 1, share: 0.5, grain: 1.25 },
]

/** Slower than this (about 45 frames a second) is worth stepping down for */
const SLOW_MS = 22
/** Frames per verdict. The median is judged, so a single hitch doesn't count. */
const WINDOW = 24
/** Ignored after a change, which costs a slow frame of its own */
const SETTLE = 4
/** Scrolling at an acceptable speed for this long ends the watch */
const ENOUGH_MS = 4000

/**
 * Feed it the duration of every frame drawn while scrolling. Calls `apply` with
 * a lower level when frames stay slow, one step at a time.
 */
export function watchFrames(startRatio: number, apply: (level: QualityLevel) => void): (ms: number) => void {
  // Levels that would change nothing on this screen are left out
  const levels = LEVELS.filter((l, i) => i === 0 || l.share < 1 || l.maxRatio < startRatio)
  let level = 0, skip = SETTLE, fine = 0, first = 0, done = false
  let times: number[] = []
  return ms => {
    if (done || ms > 250) return // a pause, not a frame
    if (skip > 0) { skip--; return }
    if (times.push(ms) < WINDOW) return
    const median = [...times].sort((a, b) => a - b)[WINDOW >> 1]
    const total = times.reduce((a, b) => a + b, 0)
    times = []
    if (median <= SLOW_MS) {
      fine += total
      done = fine >= ENOUGH_MS
      return
    }
    fine = 0
    first ||= median
    if (level < levels.length - 1) {
      apply(levels[++level])
      skip = SETTLE
      return
    }
    // Drawing far less made no difference, so drawing isn't what holds it back:
    // an iPhone in Low Power Mode is fixed at 30 frames a second, for one.
    if (median > first * 0.9) apply(levels[0])
    done = true
  }
}
