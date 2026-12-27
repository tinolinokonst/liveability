// Server-side lookups for the four federal hazard maps in lib/swissHazards.ts,
// all on geo.admin.ch:
//
//  - hail, seismic zones, subsoil classes: WMS GetFeatureInfo (text/plain).
//    These layers aren't in the REST identify service ("No GeoTable"); the
//    WMS answers them, and only in text/plain — its JSON comes back empty.
//  - windstorm and the spectral microzonation: REST identify, as for radon.
//  - overland flow: GetFeatureInfo says whether the point is in a mapped
//    area, but its features carry no attributes; the depth class exists only
//    as the map's colour. So the class is read from the rendered map at the
//    point and must match one of the legend's three colours exactly — anything
//    else is "no data", never the nearest colour.
//
// Cached for 30 days per ~10 m (runoff, subsoil) or ~100 m (the coarser
// maps). Failed lookups throw inside the cache, so they are never cached.

import { unstable_cache } from 'next/cache'
import { toLv95 } from './lv95'
import { decodePng } from './png'
import {
  EARTHQUAKE_SOURCE,
  formatCm,
  GEO_ADMIN_WMS,
  GUST_HEADLINE_YEARS,
  GUST_LAYER,
  GUST_RETURN_PERIODS,
  HAIL_HEADLINE_YEARS,
  HAIL_RETURN_PERIODS,
  HAIL_SOURCE,
  hailLayer,
  MICROZONATION_LAYER,
  NO_DATA,
  RUNOFF_CLASSES,
  RUNOFF_LAYER,
  RUNOFF_SOURCE,
  SEISMIC_ZONE_LAYER,
  SEISMIC_ZONES,
  SUBSOIL_LAYER,
  SWISS_HAZARDS_UNAVAILABLE,
  WINDSTORM_SOURCE,
  type EarthquakeResult,
  type GustReturnPeriod,
  type HailResult,
  type HailReturnPeriod,
  type RunoffDepth,
  type RunoffResult,
  type SeismicZone,
  type SubsoilClass,
  type SwissHazardsResult,
  type WindstormResult,
} from './swissHazards'

const IDENTIFY = 'https://api3.geo.admin.ch/rest/services/api/MapServer/identify'
const CACHE_SECONDS = 30 * 24 * 60 * 60
const TIMEOUT_MS = 8000

async function get(url: string): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res
  } finally {
    clearTimeout(timeout)
  }
}

/** A 10 m box around the point, queried at its centre pixel */
function wmsParams(layer: string, e: number, n: number, extra: Record<string, string>): URLSearchParams {
  return new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: '1.3.0',
    LAYERS: layer,
    STYLES: '',
    CRS: 'EPSG:2056',
    BBOX: `${e - 5},${n - 5},${e + 5},${n + 5}`,
    ...extra,
  })
}

/**
 * GetFeatureInfo in text/plain, parsed into one record per feature:
 *   Layer '…'\n  Feature 903435: \n    Key = 'Value'\n
 * An empty array means the point is outside the layer's features.
 */
export function parseFeatureInfo(text: string): Array<Record<string, string>> {
  if (!text.startsWith('GetFeatureInfo results:')) throw new Error('unexpected GetFeatureInfo response')
  const features: Array<Record<string, string>> = []
  for (const block of text.split(/\n\s*Feature [^:\n]+:\s*\n/).slice(1)) {
    const attrs: Record<string, string> = {}
    for (const m of block.matchAll(/^\s+([^=\n]+?) = '(.*)'$/gm)) attrs[m[1].trim()] = m[2]
    features.push(attrs)
  }
  return features
}

async function featureInfo(layer: string, e: number, n: number): Promise<Array<Record<string, string>>> {
  const params = wmsParams(layer, e, n, {
    REQUEST: 'GetFeatureInfo',
    QUERY_LAYERS: layer,
    WIDTH: '101',
    HEIGHT: '101',
    I: '50',
    J: '50',
    INFO_FORMAT: 'text/plain',
    FEATURE_COUNT: '1',
    lang: 'en',
  })
  return parseFeatureInfo(await (await get(`${GEO_ADMIN_WMS}?${params}`)).text())
}

async function identify(layer: string, e: number, n: number): Promise<Array<Record<string, unknown>>> {
  const params = new URLSearchParams({
    geometryType: 'esriGeometryPoint',
    geometry: `${e},${n}`,
    sr: '2056',
    tolerance: '0',
    mapExtent: `${e - 1000},${n - 1000},${e + 1000},${n + 1000}`,
    imageDisplay: '100,100,96',
    returnGeometry: 'false',
    layers: `all:${layer}`,
    lang: 'en',
  })
  const data = await (await get(`${IDENTIFY}?${params}`)).json() as { results?: Array<{ attributes?: Record<string, unknown> }> }
  if (!Array.isArray(data.results)) throw new Error('unexpected identify response')
  return data.results.map(r => r.attributes ?? {})
}

// ─── surface runoff ──────────────────────────────────────────────────────────

/** The legend class whose colour the pixel matches exactly, if any */
export function runoffDepthOf([r, g, b, a]: [number, number, number, number]): RunoffDepth | null {
  if (a < 255) return null
  for (const [depth, c] of Object.entries(RUNOFF_CLASSES) as Array<[RunoffDepth, (typeof RUNOFF_CLASSES)[RunoffDepth]]>) {
    if (c.rgb[0] === r && c.rgb[1] === g && c.rgb[2] === b) return depth
  }
  return null
}

async function lookupRunoff(e: number, n: number): Promise<RunoffResult> {
  const features = await featureInfo(RUNOFF_LAYER, e, n)
  if (!features.length) {
    return { status: 'none', depth: null, label: 'No runoff mapped at this address', source: RUNOFF_SOURCE }
  }
  // 5 × 5 px over 4 m: the centre pixel is the point. Edges of the mapped
  // areas are anti-aliased; then the most common exact legend colour in the
  // small square decides, and none at all means no data.
  const params = wmsParams(RUNOFF_LAYER, e, n, {
    REQUEST: 'GetMap',
    BBOX: `${e - 2},${n - 2},${e + 2},${n + 2}`,
    WIDTH: '5',
    HEIGHT: '5',
    FORMAT: 'image/png',
    TRANSPARENT: 'true',
  })
  const png = decodePng(Buffer.from(await (await get(`${GEO_ADMIN_WMS}?${params}`)).arrayBuffer()))
  let depth = runoffDepthOf(png.pixel(2, 2))
  if (!depth) {
    const counts = new Map<RunoffDepth, number>()
    for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
      const d = runoffDepthOf(png.pixel(x, y))
      if (d) counts.set(d, (counts.get(d) ?? 0) + 1)
    }
    depth = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  }
  if (!depth) return { status: 'unavailable', depth: null, label: NO_DATA, source: RUNOFF_SOURCE }
  return { status: 'ok', depth, label: RUNOFF_CLASSES[depth].label, source: RUNOFF_SOURCE }
}

// ─── hail ────────────────────────────────────────────────────────────────────

async function lookupHail(e: number, n: number): Promise<HailResult> {
  const values = await Promise.all(HAIL_RETURN_PERIODS.map(async years => {
    const [f] = await featureInfo(hailLayer(years), e, n)
    const raw = f ? Object.values(f)[0] : undefined
    const cm = raw === undefined ? NaN : Number(raw)
    return [years, Number.isFinite(cm) && cm > 0 ? cm : null] as const
  }))
  const sizes = Object.fromEntries(values) as Record<HailReturnPeriod, number | null>
  const headline = sizes[HAIL_HEADLINE_YEARS]
  if (headline === null) return { status: 'none', sizes, label: NO_DATA, source: HAIL_SOURCE }
  return { status: 'ok', sizes, label: `Hail up to ${formatCm(headline)}, once in ${HAIL_HEADLINE_YEARS} years`, source: HAIL_SOURCE }
}

// ─── earthquake ──────────────────────────────────────────────────────────────

const ZONES = new Set(Object.keys(SEISMIC_ZONES))

async function lookupZone(e: number, n: number): Promise<SeismicZone | null> {
  const [f] = await featureInfo(SEISMIC_ZONE_LAYER, e, n)
  const zone = f?.Seismic_zone_SIA_261
  return zone && ZONES.has(zone) ? (zone as SeismicZone) : null
}

async function lookupSubsoil(e: number, n: number): Promise<{ subsoil: SubsoilClass | null; standard: string | null }> {
  const [f] = await featureInfo(SUBSOIL_LAYER, e, n)
  const cls = f?.Ground_class_according_to_SIA_261
  return /^[A-F]$/.test(cls ?? '')
    ? { subsoil: cls as SubsoilClass, standard: f.Reference_standard ?? null }
    : { subsoil: null, standard: null }
}

/** "<a href="https://map.geo.bs.ch" …>=> Themen => …</a>" → links to the cantonal geoportals */
function microzonationLinks(html: string): Array<{ label: string; url: string }> {
  const links: Array<{ label: string; url: string }> = []
  for (const m of html.matchAll(/href="(https?:\/\/[^"]+)"[^>]*>([^<]*)</g)) {
    const host = new URL(m[1]).host
    links.push({ label: `Cantonal microzonation map (${host})`, url: m[1] })
  }
  return links
}

async function lookupMicrozonation(e: number, n: number): Promise<EarthquakeResult['microzonation']> {
  const [a] = await identify(MICROZONATION_LAYER, e, n)
  if (!a || typeof a.spectral_3 !== 'string') return null
  const links = typeof a.spectral_4 === 'string' ? microzonationLinks(a.spectral_4) : []
  return { region: a.spectral_3, links }
}

async function lookupEarthquake(e: number, n: number): Promise<EarthquakeResult> {
  // The zone is the card; subsoil and microzonation only add to it, so their
  // failures don't take the zone down with them
  const [zone, sub, micro] = await Promise.all([
    lookupZone(e, n),
    lookupSubsoil(e, n).catch(() => ({ subsoil: null, standard: null })),
    lookupMicrozonation(e, n).catch(() => null),
  ])
  if (!zone) {
    return { status: 'none', zone: null, subsoil: null, subsoilStandard: null, microzonation: null, label: NO_DATA, source: EARTHQUAKE_SOURCE }
  }
  return {
    status: 'ok',
    zone,
    subsoil: sub.subsoil,
    subsoilStandard: sub.standard,
    microzonation: micro,
    label: SEISMIC_ZONES[zone].label,
    source: EARTHQUAKE_SOURCE,
  }
}

// ─── windstorm ───────────────────────────────────────────────────────────────

/** "118 ± 20 km/h" → { kmh: 118, plusMinus: 20 } */
export function parseGust(raw: unknown): { kmh: number; plusMinus: number } | null {
  if (typeof raw !== 'string') return null
  const m = raw.match(/^\s*(\d+(?:\.\d+)?)\s*±\s*(\d+(?:\.\d+)?)\s*km\/h\s*$/)
  return m ? { kmh: Number(m[1]), plusMinus: Number(m[2]) } : null
}

async function lookupWindstorm(e: number, n: number): Promise<WindstormResult> {
  // The 300-year layer carries all four return periods
  const [a] = await identify(GUST_LAYER, e, n)
  const gusts = GUST_RETURN_PERIODS.flatMap(years => {
    const g = parseGust(a?.[`boenspitzen_kmh_${years}`])
    return g ? [{ years: years as GustReturnPeriod, ...g }] : []
  })
  const headline = gusts.find(g => g.years === GUST_HEADLINE_YEARS)
  if (!headline) return { status: 'none', gusts, label: NO_DATA, source: WINDSTORM_SOURCE }
  return {
    status: 'ok',
    gusts,
    label: `Gusts of about ${headline.kmh} km/h (± ${headline.plusMinus}), once in ${GUST_HEADLINE_YEARS} years`,
    source: WINDSTORM_SOURCE,
  }
}

// ─── cached entry points ─────────────────────────────────────────────────────

const round = (v: number, step: number) => Math.round(v / step) * step

const cachedRunoff = unstable_cache(lookupRunoff, ['ch-runoff-v1'], { revalidate: CACHE_SECONDS })
const cachedHail = unstable_cache(lookupHail, ['ch-hail-v1'], { revalidate: CACHE_SECONDS })
const cachedEarthquake = unstable_cache(lookupEarthquake, ['ch-earthquake-v1'], { revalidate: CACHE_SECONDS })
const cachedWindstorm = unstable_cache(lookupWindstorm, ['ch-windstorm-v1'], { revalidate: CACHE_SECONDS })

async function safely<T>(name: string, fallback: T, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (err) {
    console.log(`[natural-hazards] ${name} lookup failed:`, err instanceof Error ? err.message : err)
    return fallback
  }
}

// Subsoil classes are mapped at a fine scale, so the earthquake lookup runs per ~10 m like runoff
const LOOKUPS: { [K in keyof SwissHazardsResult]: (e: number, n: number) => Promise<SwissHazardsResult[K]> } = {
  runoff: (e, n) => cachedRunoff(round(e, 10), round(n, 10)),
  hail: (e, n) => cachedHail(round(e, 100), round(n, 100)),
  earthquake: (e, n) => cachedEarthquake(round(e, 10), round(n, 10)),
  windstorm: (e, n) => cachedWindstorm(round(e, 100), round(n, 100)),
}

export function isSwissHazardKey(key: string): key is keyof SwissHazardsResult {
  return Object.hasOwn(LOOKUPS, key)
}

/** One of the four; a failed map is 'unavailable', never an exception */
export function getSwissHazard<K extends keyof SwissHazardsResult>(key: K, lat: number, lng: number): Promise<SwissHazardsResult[K]> {
  const { e, n } = toLv95(lat, lng)
  return safely<SwissHazardsResult[K]>(key, SWISS_HAZARDS_UNAVAILABLE[key], () => LOOKUPS[key](e, n))
}

/** All four, each degrading on its own: one failed map never hides the others */
export async function getSwissHazards(lat: number, lng: number): Promise<SwissHazardsResult> {
  const [runoff, hail, earthquake, windstorm] = await Promise.all([
    getSwissHazard('runoff', lat, lng),
    getSwissHazard('hail', lat, lng),
    getSwissHazard('earthquake', lat, lng),
    getSwissHazard('windstorm', lat, lng),
  ])
  return { runoff, hail, earthquake, windstorm }
}
