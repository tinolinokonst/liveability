// The 3D homepage's scene: a flat house that breaks into particles, which then
// settle into one object per stop along a path. Ported from
// design/homepage-3d/scene-source.js; the shapes, shaders, camera and timing
// are the demo's.
//
// Browser only, and the only file that imports three: Home3DShell loads it with
// import() after first paint, so three stays in its own chunk.

import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DataTexture, FloatType,
  LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, Mesh, NearestFilter, NormalBlending,
  PerspectiveCamera, PlaneGeometry, Points, RedFormat, Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from 'three'
import { MID_QUERY, NARROW_QUERY, PORTRAIT_QUERY, SHORT_QUERY } from './layout'
import { startPixelRatio, startQuality, watchFrames, type StartQuality } from './quality'

export interface SceneOptions {
  /** US coverage: decides which sources the signpost may name */
  us: boolean
  /** prefers-reduced-motion: jump between stops, nothing moves by itself */
  reduced: boolean
  /** Box the camera frames (the small viewport). The canvas may be taller. */
  view: HTMLElement
  /** Receives the in-scene label elements */
  labels: HTMLElement
  /** The page around the scene. Once it has scrolled away the footer covers the canvas. */
  page: HTMLElement
  /** Stops a build that is still under way */
  signal: AbortSignal
  /** Scroll position in stops: 0 = first section, 9 = last */
  progress: () => number
  /** Called every frame with the (smoothed) position being shown */
  onFrame: (k: number) => void
  /** The WebGL context was lost; the scene has stopped and should be disposed */
  onLost: () => void
}

export interface SceneHandle { dispose: () => void }

type RGB = readonly number[]
type Vec = readonly [number, number, number]
type Emit = () => void
type Part = [weight: number, emit: Emit]
type SceneLabel = [text: string, x: number, y: number, z: number]

interface Stop {
  id: string
  /** Position along the path, 0–1 */
  u: number
  /** Where the object sits: +1 right, -1 left */
  side: number
  make?: Emit
  /** Share of the particles */
  w: number
  yaw: number
  h: number
  labels: SceneLabel[]
  /** Object origin and axes */
  O: Vector3
  X: Vector3
  Z: Vector3
  focus: Vector3
  cam: Vector3
}

/** Height of SiteHeader once scrolled, in pixels */
const HEADER = 61

/* ---------- small helpers ---------- */
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lin = (x: number, a: number, b: number) => clamp((x - a) / (b - a))
const ss = (x: number, a = 0, b = 1) => { const t = lin(x, a, b); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t

const ORANGE: RGB = [0.976, 0.451, 0.086], WHITE: RGB = [0.93, 0.93, 0.93], GREY: RGB = [0.46, 0.46, 0.46]
const GREEN: RGB = [0.133, 0.773, 0.369], AMBER: RGB = [0.961, 0.62, 0.043], RED: RGB = [0.937, 0.267, 0.267], DARK: RGB = [0.2, 0.2, 0.2]
const EMBER: RGB = [0.76, 0.25, 0.05], LIT: RGB = [0.99, 0.73, 0.45]

// Signpost boards, top to bottom. Every name is a source listed in
// components/Footer.tsx; the US agencies only while US coverage is on.
const BOARDS_CH = ['BAFU', 'swisstopo', 'FSO', 'MeteoSwiss', 'OpenStreetMap', 'transport.opendata.ch']
const BOARDS_US = ['BAFU', 'swisstopo', 'FSO', 'EPA', 'OpenStreetMap', 'FEMA']

/* ---------- building in slices ---------- */
/** Longest stretch of building before the browser gets a turn */
const SLICE_MS = 8

/** Lets the browser handle input and paint before carrying on */
const breathe = () => new Promise<void>(resolve => setTimeout(resolve))

/** Runs a generator to its end, a slice at a time, so building never blocks the page */
async function inSlices<T>(work: Generator<void, T>, signal: AbortSignal): Promise<T> {
  for (;;) {
    const end = performance.now() + SLICE_MS
    do {
      const step = work.next()
      if (step.done) return step.value
    } while (performance.now() < end)
    await breathe()
    signal.throwIfAborted()
  }
}
/** Particles between two looks at the clock */
const BATCH = 128

/* ---------- the flat house, drawn once and reused as the 3D front ---------- */
// Same drawing as FlatHouse.tsx: change both together
const HX = 4.2, HY = 7.4 // half width and height of the drawing, in world units

function context2d(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (!g) throw new Error('2D canvas unavailable')
  return { canvas, g }
}

function drawHouse(ppu: number) {
  const { canvas, g } = context2d(Math.round(HX * 2 * ppu), Math.round(HY * ppu))
  g.setTransform(ppu, 0, 0, -ppu, HX * ppu, HY * ppu)
  const poly = (col: string, pts: [number, number][]) => {
    g.fillStyle = col; g.beginPath()
    pts.forEach(([x, y], i) => { if (i) g.lineTo(x, y); else g.moveTo(x, y) })
    g.fill()
  }
  const box = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h) }
  const disc = (col: string, x: number, y: number, r: number) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
  box('#c2410c', 1.65, 4.6, 0.75, 2.2); box('#f97316', 1.55, 6.7, 0.95, 0.22)
  poly('#ededed', [[-3, 0], [3, 0], [3, 3.9], [0, 6.55], [-3, 3.9]])
  poly('#d6d6d6', [[-3, 0], [3, 0], [3, 0.35], [-3, 0.35]])
  // roof, seen edge on
  poly('#f97316', [[-3.75, 3.55], [0, 6.86], [3.75, 3.55], [3.75, 4.0], [0, 7.3], [-3.75, 4.0]])
  const win = (x: number, y: number) => {
    box('#c2410c', x - 0.88, y, 0.4, 1.15); box('#c2410c', x + 0.48, y, 0.4, 1.15)
    box('#262626', x - 0.46, y, 0.92, 1.15)
    box('#fdba74', x - 0.38, y + 0.08, 0.34, 0.99); box('#fdba74', x + 0.04, y + 0.08, 0.34, 0.99)
    box('#ededed', x - 0.4, y + 0.66, 0.8, 0.06)
    box('#bdbdbd', x - 0.56, y - 0.12, 1.12, 0.12)
  }
  win(-1.85, 0.95); win(1.85, 0.95); win(-1.45, 2.85); win(1.45, 2.85)
  disc('#262626', 0, 5.15, 0.44)
  disc('#fdba74', 0, 5.15, 0.35)
  box('#262626', -0.03, 4.75, 0.06, 0.8); box('#262626', -0.4, 5.12, 0.8, 0.06)
  box('#262626', -0.62, 0, 1.24, 2.15); box('#f97316', -0.52, 0, 1.04, 2.05)
  box('#c2410c', -0.36, 0.25, 0.72, 0.7); box('#fdba74', -0.36, 1.15, 0.72, 0.65)
  disc('#ededed', 0.38, 1.03, 0.06)
  return { canvas, img: g.getImageData(0, 0, canvas.width, canvas.height) }
}

/* ---------- world: the path, the stops and every particle's final place ---------- */
// A generator: every `yield` is a place where inSlices() may pause
function* buildWorld(us: boolean, { cell, drawing: ppu }: StartQuality) {
  // Seeded, so every visit gets the same scene
  let seed = 7
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  const rr = (a: number, b: number) => a + (b - a) * rnd()

  const pathPoints: Vec[] = [
    [0, 0, 6], [0, 0, 0], [0, 0, -9], [-3, 0, -22], [3.5, 0, -38], [-3.5, 0, -56], [3.5, 0, -74], [-3.5, 0, -92],
    [2.5, 0, -110], [0, 0, -126], [0, 0, -140],
  ]
  const curve = new CatmullRomCurve3(pathPoints.map(p => new Vector3(...p)), false, 'centripetal')
  curve.arcLengthDivisions = 600
  const up = new Vector3(0, 1, 0)
  const at = (u: number) => {
    const P = curve.getPointAt(clamp(u)), T = curve.getTangentAt(clamp(u)).setY(0).normalize()
    return { P, T, N: new Vector3().crossVectors(T, up) }
  }

  // Every shape is a function that writes one sample into S
  const S = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, c: WHITE, s: 1, pulse: -1 }
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGB, s = 1, pulse = -1) => {
    S.x = x; S.y = y; S.z = z; S.nx = nx; S.ny = ny; S.nz = nz; S.c = c; S.s = s; S.pulse = pulse
  }
  const pick = (parts: Part[]): Emit => {
    const tot = parts.reduce((a, p) => a + p[0], 0)
    return () => { let r = rnd() * tot; for (const p of parts) { if ((r -= p[0]) <= 0) return p[1]() } parts[0][1]() }
  }
  // a box: mostly faces, with crisp edges
  const box = (cx: number, cy: number, cz: number, w: number, h: number, d: number, c: RGB, ec: RGB = c): Emit => () => {
    if (rnd() < 0.34) {
      const L = w + h + d, r = rnd() * L, a = rnd() < 0.5 ? -1 : 1, b = rnd() < 0.5 ? -1 : 1, t = rr(-1, 1)
      if (r < w) return put(cx + t * w / 2, cy + a * h / 2, cz + b * d / 2, 0, a * 0.7, b * 0.7, ec, 1.1)
      if (r < w + h) return put(cx + a * w / 2, cy + t * h / 2, cz + b * d / 2, a * 0.7, 0, b * 0.7, ec, 1.1)
      return put(cx + a * w / 2, cy + b * h / 2, cz + t * d / 2, a * 0.7, b * 0.7, 0, ec, 1.1)
    }
    const A = [w * h, d * h, w * d], r = rnd() * (A[0] + A[1] + A[2]), k = rnd() < 0.5 ? -1 : 1, p = rr(-0.5, 0.5), q = rr(-0.5, 0.5)
    if (r < A[0]) return put(cx + p * w, cy + q * h, cz + k * d / 2, 0, 0, k, c)
    if (r < A[0] + A[1]) return put(cx + k * w / 2, cy + p * h, cz + q * d, k, 0, 0, c)
    put(cx + p * w, cy + k * h / 2, cz + q * d, 0, k, 0, c)
  }
  // a flat rectangle facing +z, for windows, doors, signs
  const face = (cx: number, cy: number, cz: number, w: number, h: number, c: RGB, s = 1.15): Emit =>
    () => put(cx + rr(-w, w) / 2, cy + rr(-h, h) / 2, cz, 0, 0, 1, c, s)
  const line = (a: Vec, b: Vec, c: RGB, s = 1, pulse = false): Emit =>
    () => { const t = rnd(); put(mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), 0, 0, 0, c, s, pulse ? t : -1) }
  const ball = (cx: number, cy: number, cz: number, r: number, c: RGB, s = 1): Emit => () => {
    const y = rr(-1, 1), a = rnd() * 6.283, q = Math.sqrt(1 - y * y), x = q * Math.cos(a), z = q * Math.sin(a)
    put(cx + x * r, cy + y * r, cz + z * r, x, y, z, c, s)
  }
  const tree = (x: number, z: number, h: number) => pick([[8, () => {
    const t = Math.sqrt(rnd()), tier = t * 3 % 1, a = rnd() * 6.283, r = (0.12 + 0.88 * t) * h * 0.27 * (0.72 + 0.28 * tier)
    put(x + r * Math.cos(a), h * (1 - t * 0.82), z + r * Math.sin(a), Math.cos(a), 0.35, Math.sin(a), GREEN, 0.95)
  }], [1, line([x, 0, z], [x, h * 0.2, z], GREY)]])
  const cyl = (x: number, y: number, z: number, r: number, h: number, c: RGB, rim: RGB): Emit => () => {
    const a = rnd() * 6.283, q = rnd(), C = Math.cos(a), Z = Math.sin(a)
    if (q < 0.3) { const R = r * Math.sqrt(rnd()); return put(x + R * C, y + h, z + R * Z, 0, 1, 0, c) }
    if (q < 0.65) return put(x + r * C, y + h, z + r * Z, C * 0.7, 0.7, Z * 0.7, rim, 1.1)
    put(x + r * C, y + rnd() * h, z + r * Z, C, 0, Z, c)
  }

  // 1 · air, sound, sun, trees
  const wind = [...Array(9)].map((_, i) => ({ y: 1.1 + i * 0.5, z: rr(-1.6, 1.6), a: rr(0.15, 0.42), f: rr(0.7, 1.2), p: rr(0, 6) }))
  const environment = pick([
    [20, ball(1.7, 5.1, -2.6, 1.35, AMBER, 1.15)],
    [8, () => { const k = Math.floor(rnd() * 14), a = k / 14 * 6.283, r = rr(1.75, k % 2 ? 2.1 : 2.45); put(1.7 + r * Math.cos(a), 5.1 + r * Math.sin(a), -2.6, 0, 0, 0, AMBER) }],
    [30, () => { const w = wind[Math.floor(rnd() * 9)], t = rnd(), x = -4.4 + 8.4 * t; put(x, w.y + Math.sin(x * w.f + w.p) * w.a, w.z + Math.cos(x * 0.6 + w.p) * 0.4, 0, 0, 0, WHITE, 0.95, (t + w.p) % 1) }],
    [16, tree(-2.3, 0.2, 3.3)], [12, tree(-0.7, -1, 2.5)], [15, tree(2.6, 0.6, 2.9)],
    // sound rings on the ground
    [12, () => { const k = Math.floor(rnd() * 5), a = rnd() * 6.283, r = 0.55 + k * 0.55; put(0.7 + r * Math.cos(a), 0.04, 1.9 + r * Math.sin(a), 0, 0, 0, ORANGE, 1, k / 5) }],
  ])

  // 2 · tram at a stop
  const tram = pick([
    [44, box(0, 1.75, 0, 7.6, 2.3, 1.9, WHITE)],
    [12, face(0, 0.95, 0.97, 7.5, 0.45, ORANGE)],
    ...[-3, -1.85, 0.6, 1.75, 2.9].map((x): Part => [6, face(x, 2.1, 0.98, 0.9, 0.95, LIT)]),
    [9, face(-0.62, 1.75, 0.98, 1.15, 1.75, DARK, 1.2)],
    [2, line([-0.62, 0.9, 1], [-0.62, 2.6, 1], WHITE)],
    ...[-2.6, -1.6, 1.6, 2.6].map((x): Part => [2, () => { const a = rnd() * 6.283; put(x + 0.32 * Math.cos(a), 0.36 + 0.32 * Math.sin(a), 0.9, 0, 0, 0, GREY) }]),
    [3, line([-0.2, 2.9, 0], [0.6, 3.7, 0], GREY)], [3, line([0.6, 3.7, 0], [-0.2, 4.4, 0], GREY)],
    [7, line([-7, 4.45, 0], [7, 4.45, 0], GREY, 0.9)],
    [8, line([-7, 0.03, 0.75], [7, 0.03, 0.75], ORANGE, 1, true)], [8, line([-7, 0.03, -0.75], [7, 0.03, -0.75], ORANGE, 1, true)],
    [4, line([-4.5, 0, 2], [-4.5, 3.3, 2], WHITE)], [7, box(-4.5, 3.4, 2, 1, 0.75, 0.1, ORANGE)],
  ])

  // 3 · a street: shop, school, clinic
  const street = pick([
    [22, box(-3, 1.35, 0, 2.7, 2.7, 2.4, WHITE)], [9, face(-3, 0.95, 1.22, 1.9, 1.3, LIT)],
    [11, () => { const t = rnd(), k = rnd(); put(-4.35 + 2.7 * t, 2.15 - k * 0.45, 1.22 + k * 0.75, 0, 0.7, 0.7, Math.floor(t * 7) % 2 ? WHITE : ORANGE, 1.15) }],
    [26, box(0.3, 1.6, -0.6, 3.1, 3.2, 2.4, WHITE)],
    ...[-0.7, 0.3, 1.3].flatMap(x => [1.35, 2.5].map((y): Part => [3, face(x, y, 0.62, 0.6, 0.7, LIT)])),
    [7, () => { const t = rr(-1, 1); put(0.3 + t * 1.75, 3.2 + rnd() * 1.1 * (1 - Math.abs(t)), 0.62, 0, 0, 1, ORANGE) }],
    [3, () => { const a = rnd() * 6.283; put(0.3 + 0.27 * Math.cos(a), 3.62 + 0.27 * Math.sin(a), 0.68, 0, 0, 0, WHITE) }],
    [5, face(0.3, 0.45, 0.63, 0.7, 0.9, DARK, 1.2)],
    [19, box(3.5, 1.2, 0.1, 2.3, 2.4, 2.2, WHITE)], [5, face(3.5, 1.5, 1.23, 0.32, 1.1, RED, 1.2)], [5, face(3.5, 1.5, 1.23, 1.1, 0.32, RED, 1.2)],
    [6, tree(-1.35, 1.9, 1.6)], [6, tree(2.05, 1.9, 1.7)],
  ])

  // 4 · mountain with contour lines, hazard slope and river
  const mh = (x: number, z: number) => {
    const g = (cx: number, cz: number, h: number, r: number) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r))
    const ridge = 0.28 * Math.sin(x * 2.1 + z * 1.3) * Math.exp(-(x * x + z * z) / 14)
    return g(0.3, -1, 5.2, 1.75) + g(-2.7, -0.7, 3.2, 1.45) + g(2.9, -0.4, 2.5, 1.35) + ridge * 1.2
  }
  const mountain = pick([
    [80, () => {
      let x: number, z: number, y: number, tries = 0
      do { x = rr(-5, 5); z = rr(-3.8, 3); y = mh(x, z) } while (++tries < 30 && (y < 0.12 || rnd() > 0.3 + y / 4))
      const e = 0.05, nx = (mh(x - e, z) - mh(x + e, z)) / (2 * e), nz = (mh(x, z - e) - mh(x, z + e)) / (2 * e)
      // snap most points to a contour, moving along the slope
      const g2 = nx * nx + nz * nz, L = 0.36
      if (rnd() < 0.8 && g2 > 0.05) { const d = Math.round(y / L) * L - y; x -= nx * d / g2; z -= nz * d / g2; y = mh(x, z) }
      const l = Math.hypot(nx, 1, nz), slide = Math.abs(x - 0.9 - (z + 1) * 0.42) / (0.42 + (z + 1) * 0.22)
      const c = z > -0.9 && y > 0.1 && slide < 1 ? (slide < 0.5 ? RED : AMBER) : y > 3.4 ? WHITE : [0.68, 0.68, 0.68]
      put(x, y, z, nx / l, 1 / l, nz / l, c, c === RED || c === AMBER ? 1.2 : 1)
    }],
    [15, () => { const t = rnd(), x = -5.2 + 10.4 * t; put(x, 0.04, 2.7 + Math.sin(x * 0.8) * 0.45 + rr(-0.28, 0.28), 0, 0, 0, [0.38, 0.65, 0.98], 1, (t * 2) % 1) }],
    [5, box(1.9, 0.3, 1.95, 0.6, 0.55, 0.6, WHITE, ORANGE)],
  ])

  // 5 · three stacks of coins
  const stack = (x: number, z: number, n: number): Emit => () => cyl(x, Math.floor(rnd() * n) * 0.34, z, 1.0, 0.27, WHITE, ORANGE)()
  const money = pick([[24, stack(-2.8, 0, 6)], [18, stack(0, 0.3, 4)], [40, stack(2.8, 0, 11)]])

  // 6 · signpost whose boards spell the sources
  const boards = (us ? BOARDS_US : BOARDS_CH).map((text, i) => ({ text, s: i % 2 ? -1 : 1, y: 6 - i * 0.88 }))
  const glyphs: { pts: [number, number][]; weight: number; size: number }[] = []
  for (const { text } of boards) {
    const w = 460, h = 72, { g } = context2d(w, h)
    const font = (px: number) => { g.font = `800 ${px}px ui-sans-serif, system-ui, -apple-system, Arial, sans-serif` }
    // a long name shrinks to fit its board, and gets more, finer grains to stay readable
    font(50)
    const fit = Math.min(1, 412 / g.measureText(text).width)
    font(50 * fit)
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(text, w / 2, 38)
    const d = g.getImageData(0, 0, w, h).data, pts: [number, number][] = []
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 130) pts.push([(x - w / 2) / 110, (h / 2 - y) / 110])
    glyphs.push({ pts, weight: 2 + pts.length / 90 / fit ** 3, size: 0.7 * fit ** 1.5 })
    yield
  }
  const signpost = pick([
    [6, box(0, 0.6, -0.2, 0.2, 1.2, 0.2, GREY)], [1, box(0, 6.6, -0.2, 0.2, 0.4, 0.2, GREY)],
    ...boards.flatMap(({ s, y }, i): Part[] => {
      const w = 3.9, h = 0.68, cx = s * 1.05, L = cx - w / 2, R = cx + w / 2, tip = s > 0 ? R + 0.42 : L - 0.42, e = s > 0 ? R : L, b = s > 0 ? L : R, z = 0.16
      return [
        [2.6, line([b, y + h / 2, z], [e, y + h / 2, z], ORANGE)], [2.6, line([b, y - h / 2, z], [e, y - h / 2, z], ORANGE)],
        [0.6, line([b, y - h / 2, z], [b, y + h / 2, z], ORANGE)], [0.6, line([e, y + h / 2, z], [tip, y, z], ORANGE)], [0.6, line([e, y - h / 2, z], [tip, y, z], ORANGE)],
        [glyphs[i].weight, () => { const { pts, size } = glyphs[i], p = pts[Math.floor(rnd() * pts.length)]; put(cx + p[0], y + p[1], z, 0, 0, 0, WHITE, size) }],
      ]
    }),
  ])

  // 7 · the same house, now with depth
  const makeHouse3D = (img: ImageData): Emit => {
    const px = (x: number, y: number): RGB | null => {
      const X = Math.floor((x + HX) / (2 * HX) * img.width), Y = Math.floor((1 - y / HY) * img.height), i = (Y * img.width + X) * 4
      return img.data[i + 3] > 128 ? [img.data[i] / 255, img.data[i + 1] / 255, img.data[i + 2] / 255] : null
    }
    const D = 3.1, slope = 3.31 / 3.75, nl = Math.hypot(slope, 1)
    const gable = (back: boolean): Emit => () => {
      let x: number, y: number, c: RGB | null, n = 0
      do { x = rr(-3, 3); y = rr(0, 6.5); c = y < 6.55 - Math.abs(x) * 0.883 ? px(x, y) : null } while (!c && ++n < 40)
      put(x, y, back ? -D : D, 0, 0, back ? -1 : 1, back ? WHITE : (c || WHITE), 1.1)
    }
    const roof = () => {
      const k = rnd() < 0.5 ? -1 : 1, edge = rnd() < 0.2
      let t = rnd(), z = rr(-D - 0.55, D + 0.55)
      if (edge) { if (rnd() < 0.5) z = (rnd() < 0.5 ? -1 : 1) * (D + 0.55); else t = rnd() < 0.5 ? 0 : 1 } else if (rnd() < 0.75) t = Math.round(t * 13) / 13
      put(k * 3.75 * t, 7.1 - 3.31 * t, z, k * slope / nl, 1 / nl, 0, edge ? [1, 0.62, 0.3] : ORANGE, 1.15)
    }
    // the front edge of the roof, straight from the drawing
    const rake = () => {
      let x: number, y: number, c: RGB | null, n = 0
      do { x = rr(-3.75, 3.75); y = 7.3 - Math.abs(x) * 0.88 - rnd() * 0.44; c = px(x, y) } while (!c && ++n < 20)
      put(x, y, D + 0.56, 0, 0, 1, ORANGE, 1.15)
    }
    const side = (k: number) => pick([
      [10, () => put(k * 3, rr(0, 3.9), rr(-D, D), k, 0, 0, WHITE, 1)],
      ...[-1.5, 1.5].flatMap(z => [0.95, 2.6].flatMap((y): Part[] => [
        [1.3, () => put(k * 3.02, y + rnd() * 1.1, z + rr(-0.45, 0.45), k, 0, 0, LIT, 1.2)],
        [1, () => put(k * 3.03, y + rnd() * 1.1, z + (rnd() < 0.5 ? -1 : 1) * rr(0.5, 0.85), k, 0, 0, EMBER, 1.2)],
      ])),
    ])
    return pick([[40, gable(false)], [5, gable(true)], [34, roof], [9, rake], [13, side(1)], [13, side(-1)], [4, box(1.9, 6.1, -0.9, 0.75, 1.8, 0.75, EMBER, ORANGE)],
      [5, tree(-5.2, 1.4, 3.6)], [5, tree(5.1, -0.8, 4.2)], [3, tree(4.7, 2.6, 2.2)]])
  }

  const { canvas: drawing, img } = drawHouse(ppu)
  yield

  /* ---------- stops along the path ---------- */
  // One entry per <section> of HomePage3D, in the same order
  const specs: (Pick<Stop, 'id' | 'u' | 'side'> & Partial<Pick<Stop, 'make' | 'w' | 'yaw' | 'h' | 'labels'>>)[] = [
    { id: 'start', u: 0.0, side: 1 },
    { id: 'crumble', u: 0.0, side: 1 },
    { id: 'path', u: 0.045, side: 1 },
    { id: 'air', u: 0.2, side: 1, make: environment, w: 1, yaw: -0.12, h: 3, labels: [['Sunlight', 1.7, 6.75, -2.6], ['Air quality', -3.4, 5.6, 0], ['Noise', 0.7, 0.35, 3.4], ['Green space', -2.3, 3.5, 0.2]] },
    { id: 'around', u: 0.325, side: -1, make: tram, w: 1, yaw: 0.42, h: 2.2, labels: [['Transit stop', -4.5, 3.95, 2], ['Live departures', 1.6, 3.1, 0.9]] },
    { id: 'daily', u: 0.455, side: 1, make: street, w: 1.1, yaw: -0.3, h: 2, labels: [['Groceries', -3, 2.95, 1], ['School', 0.3, 4.5, 0.6], ['Healthcare', 3.5, 2.65, 1]] },
    { id: 'risks', u: 0.585, side: -1, make: mountain, w: 1.25, yaw: 0.2, h: 2.4, labels: [['Landslide zone', 1.35, 2.7, 0.4], ['Flood zone', -3, 0.3, 2.6], ['Your address', 1.9, 0.75, 1.95]] },
    { id: 'money', u: 0.71, side: 1, make: money, w: 0.85, yaw: -0.2, h: 1.9, labels: [['Tax', -2.8, 2.25, 0], ['Health insurance', 0, 1.6, 0.3], ['Rent', 2.8, 3.95, 0]] },
    { id: 'sources', u: 0.83, side: -1, make: signpost, w: 1, yaw: 0.22, h: 3.5 },
    { id: 'home', u: 0.905, side: 1, make: makeHouse3D(img), w: 2.6, h: 3.3 },
  ]
  const stops = specs.map((spec, i): Stop => {
    const f = at(spec.u)
    const s: Stop = { w: 0, yaw: 0, h: 0, labels: [], ...spec, O: new Vector3(), X: new Vector3(1, 0, 0), Z: new Vector3(0, 0, 1), focus: new Vector3(), cam: new Vector3() }
    if (i < 3) {
      // the drawing, then the first look down the path
      s.focus = i < 2 ? new Vector3(0, 3.55, 0) : curve.getPointAt(0.17).setY(1.2)
      s.cam = [new Vector3(0, 3.55, 19), new Vector3(0, 3.4, 18), new Vector3(0.4, 4.6, 10)][i]
      return s
    }
    if (s.id === 'home') {
      s.O.set(0, 0, -141)
      s.cam.set(-7.2, 5.4, -141 + 18.5)
    } else {
      s.O = f.P.clone().addScaledVector(f.N, s.side * 6.4).addScaledVector(f.T, 2.2)
      const bx = f.N, bz = f.T.clone().negate()
      s.X = bx.clone().multiplyScalar(Math.cos(s.yaw)).addScaledVector(bz, -Math.sin(s.yaw))
      s.Z = bz.clone().multiplyScalar(Math.cos(s.yaw)).addScaledVector(bx, Math.sin(s.yaw))
      s.cam = f.P.clone().addScaledVector(f.T, -9.5).addScaledVector(f.N, -s.side * 0.4).setY(3.7)
    }
    s.focus = s.O.clone().setY(s.h)
    return s
  })
  const toWorld = (s: Stop, x: number, y: number, z: number) => s.O.clone().addScaledVector(s.X, x).addScaledVector(s.Z, z).setY(y)

  /* ---------- buffers ---------- */
  const cols = Math.round(2 * HX / cell), rows = Math.round(HY / cell)
  const thr = new Float32Array(cols * rows), cells: number[][] = []
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    if (!q) yield
    const x = (q + 0.5) / cols, y = (r + 0.5) / rows
    // breaks from the top right, in ragged clumps
    const n = Math.sin(x * 23 + Math.sin(y * 17) * 2) * Math.sin(y * 19 + Math.sin(x * 13) * 2)
    const t = clamp(0.08 + 0.36 * (1 - x) + 0.3 * (1 - y) + 0.1 * n + rr(-0.09, 0.09), 0.02, 0.9)
    thr[r * cols + q] = t
    const X = Math.min(img.width - 1, Math.floor(x * img.width)), Y = Math.min(img.height - 1, Math.floor((1 - y) * img.height)), i = (Y * img.width + X) * 4
    if (img.data[i + 3] > 128) cells.push([(x - 0.5) * 2 * HX, y * HY, t, img.data[i] / 255, img.data[i + 1] / 255, img.data[i + 2] / 255])
  }
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]] }
  const M = cells.length, n = M * 3 // three grains per cell of the drawing

  const A = (k: number) => new Float32Array(n * k)
  const position = A(3), aWorld = A(3), aNormal = A(3), aC0 = A(3), aC1 = A(3), aRand = A(4), aMeta = A(4)
  const placed = stops.filter(s => s.make), sumW = placed.reduce((a, s) => a + s.w, 0)
  const nPath = Math.floor(n * 0.17), nGround = Math.floor(n * 0.08), nObj = n - nPath - nGround
  const counts = placed.map(s => Math.floor(nObj * s.w / sumW))
  counts[counts.length - 1] = n - nPath - nGround - counts.slice(0, -1).reduce((a, b) => a + b, 0)
  // Particles are made stop by stop but stored in random order, so the first
  // part of the buffers is an even thinning of every stop (see watchFrames).
  // The signpost goes in front of that: with fewer particles its names can't be
  // read, so it is always drawn whole.
  yield
  const signAt = placed.findIndex(s => s.id === 'sources'), keep = counts[signAt]
  const signStart = nPath + nGround + counts.slice(0, signAt).reduce((a, b) => a + b, 0)
  const slots = new Uint32Array(n), mixed = new Uint32Array(n - keep)
  // Not rnd(): its sequence decides where everything goes
  let mixer = 11
  for (let i = 0; i < mixed.length; i++) {
    mixer = (mixer * 1664525 + 1013904223) >>> 0
    const j = Math.floor(mixer / 4294967296 * (i + 1))
    mixed[i] = mixed[j]; mixed[j] = i
  }
  for (let i = 0; i < n; i++) {
    const kept = i >= signStart && i < signStart + keep
    slots[i] = kept ? i - signStart : keep + mixed[i < signStart ? i : i - keep]
  }
  yield
  let idx = 0
  const write = (wx: number, wy: number, wz: number, nx: number, ny: number, nz: number, start: number) => {
    const [hx, hy, t, r, g, b] = cells[idx % M], i3 = slots[idx] * 3, i4 = slots[idx] * 4
    const j = idx < M ? 0 : cell
    position.set([hx + rr(-j, j) / 2, hy + rr(-j, j) / 2, 0], i3); aWorld.set([wx, wy, wz], i3); aNormal.set([nx, ny, nz], i3)
    aC0.set([r, g, b], i3); aC1.set(S.c, i3)
    aRand.set([rnd(), rnd(), rnd(), rnd()], i4); aMeta.set([t, start, S.s, S.pulse], i4); idx++
  }
  for (let i = 0; i < nPath; i++) {
    if (i % BATCH === 0) yield
    const u = Math.pow(rnd(), 0.96) * 0.975, f = at(u), q = rnd()
    const o = q < 0.56 ? (rnd() < 0.5 ? -1 : 1) * (1.05 + rr(-0.035, 0.035)) : rr(-1, 1)
    S.c = q < 0.56 ? ORANGE : EMBER; S.s = q < 0.56 ? 1.15 : 0.9; S.pulse = (u * 26) % 1
    write(f.P.x + f.N.x * o, 0.02, f.P.z + f.N.z * o, 0, 0, 0, u - 0.3)
  }
  for (let i = 0; i < nGround; i++) {
    if (i % BATCH === 0) yield
    const u = rnd(), f = at(u), o = (rnd() < 0.5 ? -1 : 1) * (1.5 + 15 * rnd() ** 1.4)
    S.c = GREY; S.s = 0.75; S.pulse = -1
    write(f.P.x + f.N.x * o, 0, f.P.z + f.N.z * o + rr(-1, 1), 0, 0, 0, u - 0.24)
  }
  for (const [k, s] of placed.entries()) {
    for (let i = 0; i < counts[k]; i++) {
      if (i % BATCH === 0) yield
      s.make?.()
      const w = toWorld(s, S.x, S.y, S.z)
      write(w.x, w.y, w.z, s.X.x * S.nx + s.Z.x * S.nz, S.ny, s.X.z * S.nx + s.Z.z * S.nz, s.u - 0.07)
    }
  }
  return { stops, toWorld, drawing, count: n, keep, thr, cols, rows, attributes: { position, aWorld, aNormal, aC0, aC1, aRand, aMeta } }
}

/* ---------- shaders (colours stay in sRGB, as in the CSS) ---------- */
const VERT = `
attribute vec3 aWorld, aNormal, aC0, aC1; attribute vec4 aRand, aMeta;
uniform float uCrumble, uMigrate, uFront, uTime, uScale, uCell, uPt, uDrift;
varying vec4 vCol; varying float vRound;
void main(){
  float thr=aMeta.x;
  float age=clamp((uCrumble-thr)/.55,0.,1.);
  vec3 d=normalize(aRand.xyz-.5+1e-4);
  // blown off the wall: up and to the right, some of it toward the camera
  float a2=age*age*(3.-2.*age);
  vec3 p=position;
  p+=a2*(vec3(5.5,2.2,2.5)*(.25+aRand.w)+d*vec3(6.,4.,5.));
  p+=age*.55*vec3(sin(p.y*1.3+aRand.x*6.+uTime*.35*uDrift),sin(p.x*1.1+aRand.y*6.+uTime*.3*uDrift),cos(p.y*.9+aRand.z*6.+uTime*.25*uDrift));
  // haze hanging over where the particle will settle
  vec3 h=aWorld+d*vec3(6.,3.2,6.)*(.35+aRand.w); h.y=abs(h.y)+.5+aRand.x*2.;
  h+=.4*vec3(sin(uTime*.3*uDrift+aRand.x*6.),sin(uTime*.26*uDrift+aRand.y*6.),cos(uTime*.22*uDrift+aRand.z*6.));
  float m=smoothstep(0.,1.,clamp(uMigrate*1.5-aRand.y*.5,0.,1.));
  p=mix(p,h,m);
  float f=clamp((uFront-aMeta.y-aRand.z*.035)/.055,0.,1.); f=f*f*(3.-2.*f);
  p=mix(p,aWorld,f);
  vec4 mv=viewMatrix*vec4(p,1.); float dist=-mv.z;
  vec3 V=normalize(cameraPosition-p);
  float hasN=step(.1,dot(aNormal,aNormal));
  float nv=dot(aNormal,V);
  float back=mix(1.,smoothstep(-.12,.12,nv),hasN*f);
  float lit=mix(1.,.6+.45*max(0.,dot(normalize(aNormal+1e-5),normalize(vec3(-.45,.75,.55)))),hasN*f);
  float pulse=aMeta.w<0.?0.:pow(1.-abs(fract(aMeta.w-uTime*.16*uDrift)*2.-1.),5.);
  vec3 c=mix(aC0,aC1,max(m*.55,f))*lit; c+=pulse*f*vec3(.45,.35,.25);
  float al=step(thr,uCrumble)*mix(1.,.34,max(a2*.35,m)*(1.-f))*mix(1.,mix(.92,.16,m),(1.-f)*m)*back;
  al=mix(al,back,f);
  al*=smoothstep(.8,3.2,dist)*(1.-smoothstep(34.,68.,dist));
  if(uCrumble<=thr) al=0.;
  vCol=vec4(c,al); vRound=max(age,f);
  float world=mix(uCell*1.05,uPt*aMeta.z*(.8+.4*aRand.x),max(smoothstep(0.,.5,age),f));
  gl_PointSize=al<.004?0.:clamp(world*uScale/dist,1.2,uScale*.012);
  gl_Position=al<.004?vec4(2.,2.,2.,1.):projectionMatrix*mv;
}`
const FRAG = `
varying vec4 vCol; varying float vRound;
void main(){ vec2 q=gl_PointCoord-.5; float r=length(q);
  float a=mix(1.,1.-smoothstep(.36,.5,r),step(.05,vRound));
  if(a*vCol.a<.01) discard; gl_FragColor=vec4(vCol.rgb,vCol.a*a); }`
const PLANE_VERT = 'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
const PLANE_FRAG = 'uniform sampler2D t,th; uniform float uCrumble; varying vec2 v; void main(){ if(texture2D(th,v).r<uCrumble) discard; vec4 c=texture2D(t,v); if(c.a<.01) discard; gl_FragColor=c; }'

/**
 * Builds the scene on `canvas`, draws the first frame and starts the loop.
 * Rejects if WebGL2 is unavailable or `signal` aborts, with everything already
 * cleaned up. Each slow step is a task of its own, so the page stays usable. The canvas can't be reused after dispose():
 * its context is released on purpose, so mounting again needs a new element.
 */
export async function createScene(canvas: HTMLCanvasElement, options: SceneOptions): Promise<SceneHandle> {
  const { us, reduced, view, labels: labelsEl, page, signal, progress, onFrame, onLost } = options
  const quality = startQuality(innerWidth, innerHeight)
  const nextTask = async () => { await breathe(); signal.throwIfAborted() }
  await nextTask() // three has only just been evaluated

  // Asked for here rather than by three, which logs an error when there is none.
  // three requires the same attributes it would have used itself.
  const gl = canvas.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: true, powerPreference: 'high-performance' })
  if (!gl) throw new Error('WebGL2 unavailable')

  // Everything dispose() has to undo, in the order it was set up
  const cleanup: (() => void)[] = [() => gl.getExtension('WEBGL_lose_context')?.loseContext()]
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    while (cleanup.length) cleanup.pop()?.()
  }
  const listen = (target: EventTarget, type: string, fn: EventListener) => {
    target.addEventListener(type, fn)
    cleanup.push(() => target.removeEventListener(type, fn))
  }

  try {
    const renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, powerPreference: 'high-performance' })
    cleanup.push(() => renderer.dispose())
    // Shader output and the clear colour are already sRGB (#0f0f0f): "linear"
    // output makes three pass both through untouched
    renderer.setClearColor(new Color().setRGB(15 / 255, 15 / 255, 15 / 255), 1)
    renderer.outputColorSpace = LinearSRGBColorSpace

    await nextTask()
    const { stops, toWorld, drawing, count, keep, thr, cols, rows, attributes } = await inSlices(buildWorld(us, quality), signal)
    await nextTask()
    const scene = new Scene(), cam = new PerspectiveCamera(34, 1, 0.3, 120), up = new Vector3(0, 1, 0)

    const tex = new CanvasTexture(drawing); tex.anisotropy = 4; tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter
    const thrTex = new DataTexture(thr, cols, rows, RedFormat, FloatType); thrTex.minFilter = thrTex.magFilter = NearestFilter; thrTex.needsUpdate = true
    cleanup.push(() => { tex.dispose(); thrTex.dispose() })

    const U = {
      uCrumble: { value: 0 }, uMigrate: { value: 0 }, uFront: { value: -1 }, uTime: { value: 0 }, uScale: { value: 1 },
      uCell: { value: quality.cell }, uPt: { value: quality.grain }, uDrift: { value: reduced ? 0 : 1 },
    }
    const geo = new BufferGeometry()
    for (const [name, arr] of Object.entries(attributes)) geo.setAttribute(name, new BufferAttribute(arr, name === 'aRand' || name === 'aMeta' ? 4 : 3))
    const ptsMat = new ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: NormalBlending })
    const pts = new Points(geo, ptsMat)
    pts.frustumCulled = false; scene.add(pts)
    const planeGeo = new PlaneGeometry(2 * HX, HY)
    const planeMat = new ShaderMaterial({
      uniforms: { t: { value: tex }, th: { value: thrTex }, uCrumble: U.uCrumble }, transparent: true, depthWrite: false,
      vertexShader: PLANE_VERT, fragmentShader: PLANE_FRAG,
    })
    const plane = new Mesh(planeGeo, planeMat)
    plane.position.y = HY / 2; plane.renderOrder = -1; scene.add(plane)
    cleanup.push(() => { geo.dispose(); ptsMat.dispose(); planeGeo.dispose(); planeMat.dispose() })

    const labels = stops.flatMap((s, i) => s.labels.map(([text, x, y, z]) => {
      const el = document.createElement('span'); el.textContent = text; labelsEl.append(el)
      cleanup.push(() => el.remove())
      return { el, i, p: toWorld(s, x, y, z), on: false, half: 0 }
    }))

    // W × H is what the camera frames; the canvas continues below it to canvasH,
    // so the strip a phone's collapsing URL bar uncovers is already drawn.
    let maxRatio = 2, W = 0, H = 0, canvasH = 0, portrait = false, narrow = false, short = false, dirty = true
    const touch = matchMedia('(pointer: coarse)')
    const setResolution = () => {
      renderer.setPixelRatio(Math.min(startPixelRatio(W, canvasH, devicePixelRatio), maxRatio)); renderer.setSize(W, canvasH, false)
      U.uScale.value = H * renderer.getPixelRatio() / (2 * Math.tan(cam.fov * Math.PI / 360))
    }
    const resize = () => {
      const w = view.clientWidth, h = view.clientHeight
      if (!w || !h) return
      // On touch devices a height-only change is the URL bar, not a new layout
      if (W && w === W && touch.matches) return
      W = w; H = h; canvasH = Math.max(h, canvas.parentElement?.clientHeight ?? h)
      portrait = matchMedia(PORTRAIT_QUERY).matches; narrow = matchMedia(NARROW_QUERY).matches; short = matchMedia(SHORT_QUERY).matches
      canvas.style.width = `${W}px`; canvas.style.height = `${canvasH}px`
      cam.aspect = W / H; cam.fov = portrait ? 56 : matchMedia(MID_QUERY).matches ? 42 : 36
      setResolution()
      for (const l of labels) l.half = l.el.offsetWidth / 2
      dirty = true
    }
    resize(); listen(window, 'resize', resize)

    const mouse = { x: 0, y: 0, sx: 0, sy: 0 }
    if (matchMedia('(pointer:fine)').matches && !reduced) {
      listen(window, 'pointermove', e => { const p = e as PointerEvent; mouse.x = p.clientX / W - 0.5; mouse.y = p.clientY / H - 0.5 })
    }

    // How far along the path the particles have settled at each stop
    const front = stops.map((s, i) => i < 2 ? -0.42 : i === 2 ? 0.0 : i === stops.length - 1 ? 1.05 : s.u + 0.045)
    const v = new Vector3(), foc = new Vector3(), pos = new Vector3()

    const frame = (k: number, time: number) => {
      const i = Math.min(Math.floor(k), stops.length - 2), e = ss(k - i, 0.14, 0.86), a = stops[i], b = stops[i + 1]
      U.uTime.value = time
      U.uCrumble.value = lin(k, 0.1, 1.45) * 1.5; U.uMigrate.value = lin(k, 1.25, 2.0)
      U.uFront.value = i === 1 ? mix(front[1], front[2], ss(k - i, 0.35, 1)) : mix(front[i], front[i + 1], e)
      plane.visible = U.uCrumble.value < 0.95
      pos.lerpVectors(a.cam, b.cam, e); foc.lerpVectors(a.focus, b.focus, e)
      if (portrait) pos.sub(foc).multiplyScalar(k < 2 ? 1.1 : 1.22).add(foc)
      // On its side a phone has little height left: step back and move down, out
      // from under the header. Not at the first stop, which matches the SVG.
      const below = short ? ss(k, 1.25, 2) : 0
      if (below) pos.sub(foc).multiplyScalar(1 + 0.12 * below).add(foc)
      const w = ss(k, 0.4, 1.4) // the drawing stays dead flat until it breaks
      const orbit = i === stops.length - 2 ? e * Math.sin(time * 0.18) * 0.16 * U.uDrift.value : 0
      if (orbit) { v.copy(pos).sub(foc).applyAxisAngle(up, orbit); pos.copy(foc).add(v) }
      mouse.sx += (mouse.x - mouse.sx) * 0.05; mouse.sy += (mouse.y - mouse.sy) * 0.05
      cam.position.copy(pos); cam.position.x += mouse.sx * 1.3 * w; cam.position.y -= mouse.sy * 0.7 * w
      cam.lookAt(foc)
      const side = mix(a.side, b.side, e)
      // These offsets, the fov and the first camera also place the static SVG
      // (.house in home3d.module.css): change them together
      cam.setViewOffset(W, H, portrait ? 0 : -side * W * (narrow ? 0.23 : 0.2), portrait ? H * 0.23 : -below * HEADER / 2, W, canvasH)
      cam.updateMatrixWorld()
      renderer.render(scene, cam)
      for (const l of labels) {
        const o = portrait ? 0 : 1 - ss(Math.abs(k - l.i), 0.16, 0.3)
        if (o <= 0) { if (l.on) { l.el.style.opacity = '0'; l.on = false } continue }
        v.copy(l.p).project(cam); l.on = true
        // kept whole at the screen edge, and clear of the header
        const x = clamp((v.x + 1) / 2 * W, l.half + 8, W - l.half - 8), y = Math.max((1 - v.y) / 2 * canvasH, HEADER + 34)
        l.el.style.opacity = String(o); l.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`
      }
    }

    // Compile the shaders off the main thread where the browser can, then upload
    // and draw the first frame as tasks of their own
    await renderer.compileAsync(scene, cam)
    await nextTask()
    renderer.initTexture(tex); renderer.initTexture(thrTex)
    await nextTask()
    if (gl.isContextLost()) throw new Error('WebGL context lost')

    const watch = watchFrames(renderer.getPixelRatio(), level => {
      maxRatio = level.maxRatio
      setResolution()
      geo.setDrawRange(0, keep + Math.round((count - keep) * level.share))
      U.uPt.value = quality.grain * level.grain
    })

    let ks = reduced ? Math.round(progress()) : progress(), last = performance.now(), raf = 0
    cleanup.push(() => cancelAnimationFrame(raf))
    const tick = (now: number) => {
      raf = 0
      const ms = Math.max(0, now - last), dt = Math.min(0.05, ms / 1000); last = now
      const k = progress()
      if (reduced) {
        // Nothing moves by itself, so draw only when the stop or the size changes
        const stop = Math.round(k)
        onFrame(k)
        if (stop !== ks || dirty) { ks = stop; frame(ks, 0) }
      } else {
        // Before drawing: a new resolution clears the canvas
        if (Math.abs(k - ks) > 0.002) watch(ms)
        ks += (k - ks) * (1 - Math.exp(-dt * 7))
        onFrame(ks); frame(ks, now / 1000)
      }
      dirty = false
      run()
    }
    // Nobody can see the canvas in a hidden tab or behind the footer
    let covered = false
    const run = () => { if (!raf && !disposed && !document.hidden && !covered) raf = requestAnimationFrame(tick) }
    const pauseOrResume = () => {
      cancelAnimationFrame(raf); raf = 0
      last = performance.now()
      run()
    }
    listen(document, 'visibilitychange', pauseOrResume)
    const observer = new IntersectionObserver(entries => {
      const now = !entries[entries.length - 1].isIntersecting
      if (now !== covered) { covered = now; pauseOrResume() }
    })
    observer.observe(page)
    cleanup.push(() => observer.disconnect())
    listen(canvas, 'webglcontextlost', () => { cancelAnimationFrame(raf); raf = 0; onLost() })

    onFrame(reduced ? progress() : ks); frame(ks, reduced ? 0 : last / 1000)
    run()
    return { dispose }
  } catch (err) {
    dispose()
    throw err
  }
}
